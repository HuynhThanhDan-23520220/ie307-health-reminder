import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { supabase } from '../../../services/supabase';
import { waterRepo } from '../../water-log/waterRepo';
import { QUICK_DONE_MINUTES, resultNotificationId } from '../constants';
import { getResultChannelId } from './notification-channel';

/* ------------------------------------------------------------------------------------------------
 * [TV4] HỘP CHỜ GỬI cho nút Hoàn thành / 250 ml / 500 ml trên thông báo.
 *
 * Bấm nút khi app đang ở nền: iOS chỉ cho app chạy trong chốc lát rồi đóng băng, yêu cầu gửi lên Supabase
 * có thể bị cắt giữa chừng. Vì vậy GHI XUỐNG MÁY TRƯỚC, rồi mới gửi. Gửi chưa được thì giữ lại và tự gửi
 * tiếp khi mở app. request_id cố định nên gửi nhiều lần vẫn chỉ có 1 bản ghi (UNIQUE user_id + request_id).
 * ---------------------------------------------------------------------------------------------- */

const STORAGE_KEY = 'littlesteps:pending-notification-records';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type PendingRecord = {
  requestId: string;
  userId: string;
  notificationId: string;
  /** Thời điểm người dùng thực hiện, giữ nguyên dù gửi trễ. */
  occurredAt: number;
  /** null = 5 phút vận động; có giá trị = lượng nước. */
  amountMl: number | null;
};

// Đọc-sửa-ghi phải lần lượt để 2 lần bấm gần nhau không ghi đè nhau.
let storageQueue: Promise<unknown> = Promise.resolve();
function updateStorage(change: (records: PendingRecord[]) => PendingRecord[]): Promise<PendingRecord[]> {
  const job = async () => {
    const current = await readPendingRecords();
    const next = change(current);
    if (next !== current) await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return next;
  };
  const result = storageQueue.then(job, job);
  storageQueue = result.catch(() => undefined);
  return result;
}

export async function readPendingRecords(): Promise<PendingRecord[]> {
  try {
    const value: unknown = JSON.parse((await AsyncStorage.getItem(STORAGE_KEY)) ?? '[]');
    return Array.isArray(value) ? (value as PendingRecord[]) : [];
  } catch {
    return [];
  }
}

export const addPendingRecord = (record: PendingRecord) =>
  updateStorage((records) => (records.some((r) => r.requestId === record.requestId) ? records : [...records, record]));

export const removePendingRecord = (requestId: string) =>
  updateStorage((records) => (records.some((r) => r.requestId === requestId) ? records.filter((r) => r.requestId !== requestId) : records));

/** Hiện ngay 1 thông báo thường (không nút). Cùng thông báo gốc thì cùng ID → bản mới thay bản cũ. */
async function showResult(notificationId: string, title: string, body: string, data: Record<string, unknown>) {
  const channelId = getResultChannelId();
  await Notifications.scheduleNotificationAsync({
    identifier: resultNotificationId(notificationId),
    content: { title, body, data },
    // Không có thời điểm → hiện ngay; channelId để Android dùng đúng kênh.
    trigger: channelId ? { channelId } : null,
  });
}

async function save(record: PendingRecord) {
  if (record.amountMl !== null) {
    await waterRepo.create({ amountMl: record.amountMl, occurredAt: new Date(record.occurredAt) }, record.requestId, 'notification');
    return;
  }
  const { error } = await supabase.from('activities').insert({
    duration_minutes: QUICK_DONE_MINUTES,
    occurred_at: new Date(record.occurredAt).toISOString(),
    request_id: record.requestId,
    note: 'Ghi nhanh từ thông báo',
    activity_type: 'stretch',
    source: 'notification',
  });
  // 23505 = đã ghi trước đó với cùng request_id → coi như thành công, KHÔNG cộng thêm.
  if (error && error.code !== '23505') throw error;
}

function describe(error: unknown) {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  return [code, message ?? String(error)].filter(Boolean).join(' ');
}

/** Gửi 1 bản ghi. Trả về true nếu Supabase đã xác nhận. */
export async function sendPendingRecord(record: PendingRecord): Promise<boolean> {
  const water = record.amountMl !== null;
  try {
    await save(record);
  } catch (error) {
    console.warn('Chưa lưu được từ thông báo:', describe(error));
    // Lần gửi khác có thể đã thành công trong lúc này → không báo lỗi đè lên kết quả đúng.
    if ((await readPendingRecords()).some((r) => r.requestId === record.requestId)) {
      await showResult(record.notificationId, 'Đã ghi tạm trên máy', 'App sẽ tự lưu khi bạn mở app và có mạng.', { kind: 'pending' });
    }
    return false;
  }
  await removePendingRecord(record.requestId);
  if (water) await showResult(record.notificationId, `Đã ghi nhận ${record.amountMl} ml nước`, 'Xem tiến độ tại Trang chủ.', { kind: 'info', waterSaved: true });
  else await showResult(record.notificationId, 'Đã ghi nhận +5 phút vận động 🎉', 'Tiếp tục giữ chuỗi nhé!', { kind: 'info' });
  return true;
}

let flushing: Promise<void> | null = null;

/** Gửi các bản ghi còn chờ của tài khoản đang đăng nhập. Gọi khi vào app và khi quay lại app. */
export function flushPendingRecords(retryDelays: number[] = [3_000, 10_000]): Promise<void> {
  flushing ??= flush(retryDelays).finally(() => { flushing = null; });
  return flushing;
}

async function flush(retryDelays: number[]) {
  for (const delay of [0, ...retryDelays]) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    const records = await readPendingRecords();
    if (records.length === 0) return;
    if (records.some((r) => Date.now() - r.occurredAt > MAX_AGE_MS)) {
      await updateStorage((all) => all.filter((r) => Date.now() - r.occurredAt <= MAX_AGE_MS));
    }
    const { data } = await supabase.auth.getSession();
    // Bản ghi của tài khoản khác được giữ lại, chờ đúng người đăng nhập.
    const mine = (await readPendingRecords()).filter((r) => r.userId === data.session?.user.id);
    let ok = true;
    for (const record of mine) ok = (await sendPendingRecord(record)) && ok;
    if (ok && data.session) return;
  }
}
