import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import { supabase } from '../../../services/supabase';
import {
  ACTION_DONE,
  ACTION_SNOOZE,
  ACTION_WATER_250,
  ACTION_WATER_500,
  HOME_DEEP_LINK,
  LOG_DEEP_LINK,
  WATER_DEEP_LINK,
} from '../constants';
import { addPendingRecord, removePendingRecord, sendPendingRecord, type PendingRecord } from './pending-records';
import { occurrenceOf, readData } from './reminder-repeats';
import { scheduleSnooze, stopRepeats } from './reminder-scheduler';
import { requestWidgetRefresh } from '../../widget/widget-sync';

type NotificationData = Record<string, unknown>;

/* ------------------------------------------------------------------------------------------------
 * Chống xử lý lặp.
 * Trên Android, 1 lần bấm nút có thể được giao tới cả task nền (index.js) lẫn listener; nếu app đã tắt,
 * thư viện còn giữ lại response và giao lại khi mở app lần sau. Lưu dấu "đã xử lý" trong AsyncStorage
 * để lần giao lại không hoãn thêm lần nữa hay báo "đã ghi" sai thời điểm.
 * ---------------------------------------------------------------------------------------------- */
const HANDLED_KEY = 'breakflow:handled-notification-actions';
const HANDLED_TTL_MS = 2 * 24 * 60 * 60 * 1000;

async function readHandled(): Promise<Record<string, number>> {
  try {
    const raw = await AsyncStorage.getItem(HANDLED_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

async function wasHandled(key: string) {
  return key in (await readHandled());
}

async function markHandled(key: string) {
  const now = Date.now();
  const handled = await readHandled();
  for (const [k, at] of Object.entries(handled)) if (now - at > HANDLED_TTL_MS) delete handled[k];
  handled[key] = now;
  try {
    await AsyncStorage.setItem(HANDLED_KEY, JSON.stringify(handled));
  } catch {
    // Không lưu được dấu thì vẫn an toàn: Hoàn thành có request_id chống trùng, Hoãn dùng ID cố định.
  }
}

/**
 * request_id XÁC ĐỊNH: cùng tài khoản + cùng mốc nhắc → cùng UUID (thông báo gốc và các lần nhắc lại dùng chung).
 * Bấm "Hoàn thành" 2 lần hoặc thử lại sau mất mạng sẽ đụng ràng buộc activities_user_request_uniq (23505)
 * thay vì tạo bản ghi trùng (tình huống 6 & 7).
 */
async function deterministicRequestId(userId: string, turn: string) {
  const hex = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${userId}|${turn}`,
  );
  // Định dạng 32 ký tự hex đầu thành UUID (đặt version 5 + variant RFC 4122).
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Nút Hoàn thành / 250 ml / 500 ml: ghi xuống máy trước rồi mới gửi (xem pending-records.ts).
 * Đánh dấu "đã xử lý" ngay khi đã ghi xuống máy, vì từ lúc đó bản ghi không thể mất.
 */
async function handleRecord(
  notificationId: string, ownerId: string, turn: string, occurredAt: number, amountMl: number | null, handledKey: string,
) {
  const requestId = await deterministicRequestId(ownerId, turn);
  const record: PendingRecord = { requestId, userId: ownerId, notificationId, occurredAt, amountMl };
  await addPendingRecord(record);
  await markHandled(handledKey);

  const { data: { session }, error } = await supabase.auth.getSession();
  if (!error && session?.user.id !== ownerId) {
    // Đã đăng xuất hoặc đổi tài khoản → bỏ qua thông báo cũ.
    await removePendingRecord(requestId);
    await Notifications.dismissNotificationAsync(notificationId);
    return;
  }
  // Gửi trước, dọn thông báo sau: iOS cho rất ít thời gian chạy nền.
  const sending = sendPendingRecord(record);
  await Notifications.dismissNotificationAsync(notificationId);
  // [Widget] Lưu được thì cập nhật widget; chờ xong vì task nền có thể bị dừng ngay khi hàm trả về.
  if (await sending) await requestWidgetRefresh();
}

async function handleSnooze(notificationId: string, scheduleId: string, ownerId: string, data: NotificationData) {
  const { data: { session } } = await supabase.auth.getSession();
  // Chỉ gỡ thông báo đang hiện. KHÔNG dùng cancelScheduledNotificationAsync(id) vì sẽ xóa luôn lịch lặp hằng tuần!
  await Notifications.dismissNotificationAsync(notificationId);
  if (!session || session.user.id !== ownerId) return;
  await scheduleSnooze(scheduleId, ownerId, {
    reminder_type: data.reminderType === 'water' ? 'water' : 'activity',
    quiet_start_time: typeof data.quietStart === 'string' ? data.quietStart : null,
    quiet_end_time: typeof data.quietEnd === 'string' ? data.quietEnd : null,
  });
  // Hoãn không ghi nhật ký vận động (theo INTEGRATION.md).
}

/**
 * Xử lý chung cho task nền (index.js) và listener khi app đang chạy.
 * - Bấm nút Hoàn thành / Hoãn → xử lý ngầm, trả về null.
 * - Chạm vào thân thông báo → trả về URL cần mở.
 */
export async function handleNotificationResponse(
  response: Notifications.NotificationResponse,
): Promise<string | null> {
  const { actionIdentifier, notification } = response;
  const notificationId = notification?.request?.identifier;
  if (!notificationId) return null;
  const data = readData(notification.request.content);

  const scheduleId = String(data.scheduleId);
  const occurrence = occurrenceOf(data, notification.date);
  // Lượt nhắc: thông báo gốc và các lần nhắc lại của cùng một mốc có chung giá trị này.
  const turn = occurrence !== null ? `${scheduleId}|${occurrence}` : `${notificationId}|${notification.date}`;

  if (actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) {
    if (data.kind === 'reminder') await stopRepeats(scheduleId, occurrence, notificationId);
    if (data.kind === 'focus') return HOME_DEEP_LINK;
    if (data.kind === 'reminder' || data.kind === 'open-log') {
      return data.reminderType === 'water' ? WATER_DEEP_LINK : typeof data.url === 'string' ? data.url : LOG_DEEP_LINK;
    }
    return null;
  }

  if (data.kind !== 'reminder') return null;
  const waterAmount = actionIdentifier === ACTION_WATER_250 ? 250 : actionIdentifier === ACTION_WATER_500 ? 500 : null;
  if (actionIdentifier !== ACTION_DONE && actionIdentifier !== ACTION_SNOOZE && waterAmount === null) return null;
  if (actionIdentifier === ACTION_DONE && data.reminderType === 'water') return WATER_DEEP_LINK;
  if (waterAmount !== null && data.reminderType !== 'water') return null;

  const handledKey = `${turn}|${waterAmount !== null ? 'water-done' : actionIdentifier}`;
  if (await wasHandled(handledKey)) return null;

  if (actionIdentifier === ACTION_SNOOZE) {
    await stopRepeats(scheduleId, occurrence, notificationId);
    await handleSnooze(notificationId, scheduleId, String(data.userId), data);
    await markHandled(handledKey);
    return null;
  }
  // Đã phản hồi → dừng nhắc lại, chạy song song để không làm chậm việc lưu.
  await Promise.all([
    handleRecord(notificationId, String(data.userId), turn, waterAmount !== null ? occurrence ?? notification.date : Date.now(), waterAmount, handledKey),
    stopRepeats(scheduleId, occurrence, notificationId),
  ]);
  return null;
}
