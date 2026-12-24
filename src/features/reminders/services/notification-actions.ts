import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import { supabase } from '../../../services/supabase';
import {
  ACTION_DONE,
  ACTION_SNOOZE,
  ACTION_WATER_250,
  ACTION_WATER_500,
  LOG_DEEP_LINK,
  WATER_DEEP_LINK,
  QUICK_DONE_MINUTES,
  resultNotificationId,
} from '../constants';
import { getReminderChannelId } from './notification-channel';
import { scheduleSnooze } from './reminder-scheduler';
import { waterRepo } from '../../water-log/waterRepo';
import { requestWidgetRefresh } from '../../widget/widget-sync';

type NotificationData = Record<string, unknown>;

/**
 * Dữ liệu `data` của thông báo. Trong task nền Android, thư viện có thể gửi dạng chuỗi JSON (`dataString`)
 * thay vì object, nên đọc cả 2 kiểu.
 */
function readData(content: Notifications.NotificationContent): NotificationData {
  const raw = content as Notifications.NotificationContent & { dataString?: string };
  if (raw.data && typeof raw.data === 'object') return raw.data as NotificationData;
  if (typeof raw.dataString === 'string') {
    try {
      return JSON.parse(raw.dataString) as NotificationData;
    } catch {
      return {};
    }
  }
  return {};
}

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
 * request_id XÁC ĐỊNH: cùng tài khoản + cùng ID + cùng thời điểm giao thông báo → cùng UUID.
 * Bấm "Hoàn thành" 2 lần hoặc thử lại sau mất mạng sẽ đụng ràng buộc activities_user_request_uniq (23505)
 * thay vì tạo bản ghi trùng (tình huống 6 & 7).
 */
async function deterministicRequestId(userId: string, notificationId: string, deliveredAt: number) {
  const hex = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${userId}|${notificationId}|${deliveredAt}`,
  );
  // Định dạng 32 ký tự hex đầu thành UUID (đặt version 5 + variant RFC 4122).
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Hiện ngay 1 thông báo thường (không nút) để báo kết quả khi đang chạy ngầm. */
async function showResult(notificationId: string, title: string, body: string, openLog = false, water = false) {
  const channelId = getReminderChannelId();
  await Notifications.scheduleNotificationAsync({
    identifier: resultNotificationId(notificationId),
    content: {
      title,
      body,
      data: openLog ? { kind: 'open-log', url: water ? WATER_DEEP_LINK : LOG_DEEP_LINK } : water ? { kind: 'info', waterSaved: true } : { kind: 'info' },
    },
    // Không có thời điểm → hiện ngay; channelId để Android dùng đúng kênh nhắc.
    trigger: channelId ? { channelId } : null,
  });
}

async function handleWaterDone(notificationId: string, ownerId: string, deliveredAt: number, amountMl: number) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session || session.user.id !== ownerId) {
    await Notifications.dismissNotificationAsync(notificationId);
    return true;
  }
  // Cùng một lượt thông báo chỉ tạo một dòng, kể cả khi người dùng chọn hai mức ml.
  const requestId = await deterministicRequestId(ownerId, notificationId, deliveredAt);
  try {
    await waterRepo.create({ amountMl, occurredAt: new Date(deliveredAt) }, requestId, 'notification');
  } catch {
    await showResult(notificationId, 'Chưa xác nhận được nước uống', 'Kiểm tra nhật ký hoặc thử lại trên thông báo gốc.', true, true);
    return false;
  }
  await Notifications.dismissNotificationAsync(notificationId);
  await showResult(notificationId, `Đã ghi nhận ${amountMl} ml nước`, 'Xem tiến độ tại Trang chủ.', false, true);
  // Task nền có thể bị dừng ngay khi hàm trả về: chờ widget cập nhật xong.
  await requestWidgetRefresh();
  return true;
}

/** Trả về true nếu đã xử lý xong (thành công hoặc bản ghi đã tồn tại). */
async function handleDone(notificationId: string, ownerId: string, deliveredAt: number) {
  const { data: { session } } = await supabase.auth.getSession();

  // Đã đăng xuất hoặc đổi tài khoản → bỏ qua thông báo cũ.
  if (!session || session.user.id !== ownerId) {
    await Notifications.dismissNotificationAsync(notificationId);
    return true;
  }

  const requestId = await deterministicRequestId(session.user.id, notificationId, deliveredAt);
  const { error } = await supabase.from('activities').insert({
    duration_minutes: QUICK_DONE_MINUTES,
    occurred_at: new Date().toISOString(),
    request_id: requestId,
    note: 'Ghi nhanh từ thông báo',
    activity_type: 'stretch',
    source: 'notification',
  });

  // Gỡ thông báo khỏi khay để người dùng không bấm lại.
  await Notifications.dismissNotificationAsync(notificationId);

  if (!error || error.code === '23505') {
    // 23505 = đã ghi trước đó với cùng request_id → coi như thành công, KHÔNG cộng thêm.
    await showResult(notificationId, 'Đã ghi nhận +5 phút vận động 🎉', 'Tiếp tục giữ chuỗi nhé!');
    // Task nền có thể bị dừng ngay khi hàm trả về: chờ widget cập nhật xong.
    await requestWidgetRefresh();
    return true;
  }
  // Mất mạng / lỗi khác: KHÔNG báo thành công sai (tình huống 2).
  await showResult(notificationId, 'Chưa lưu được hoạt động', 'Chạm để mở app và thử lại.', true);
  return false;
}

async function handleSnooze(notificationId: string, scheduleId: string, ownerId: string, data: NotificationData) {
  const { data: { session } } = await supabase.auth.getSession();
  // Chỉ gỡ thông báo đang hiện. KHÔNG dùng cancelScheduledNotificationAsync(id) vì sẽ xóa luôn lịch lặp hằng tuần!
  await Notifications.dismissNotificationAsync(notificationId);
  if (!session || session.user.id !== ownerId) return true;
  await scheduleSnooze(scheduleId, ownerId, {
    reminder_type: data.reminderType === 'water' ? 'water' : 'activity',
    quiet_start_time: typeof data.quietStart === 'string' ? data.quietStart : null,
    quiet_end_time: typeof data.quietEnd === 'string' ? data.quietEnd : null,
  });
  // Hoãn không ghi nhật ký vận động (theo INTEGRATION.md).
  return true;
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

  if (actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) {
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

  const handledKey = `${notificationId}|${notification.date}|${waterAmount !== null ? 'water-done' : actionIdentifier}`;
  if (await wasHandled(handledKey)) return null;

  const done =
    waterAmount !== null ? await handleWaterDone(notificationId, String(data.userId), notification.date, waterAmount) : actionIdentifier === ACTION_DONE
      ? await handleDone(notificationId, String(data.userId), notification.date)
      : await handleSnooze(notificationId, String(data.scheduleId), String(data.userId), data);

  if (done) await markHandled(handledKey);
  return null;
}
