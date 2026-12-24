import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { getReminderSound, reminderChannelOptions } from '../reminders/services/notification-channel';
import type { Session } from './focusTimer';

/* ------------------------------------------------------------------------------------------------
 * [TV4] Thông báo của phiên tập trung: hết giờ tập trung và hết giờ nghỉ.
 *
 * Đồng hồ trên Trang chủ chỉ chạy khi app đang mở. Khi app ở nền hoặc bị tắt, JavaScript dừng, nên phải
 * giao sẵn thời điểm cho hệ điều hành ngay lúc bắt đầu tập trung/nghỉ, và hủy khi người dùng đổi trạng thái.
 * Mỗi lúc chỉ có tối đa 1 thông báo chờ (tập trung HOẶC nghỉ), báo 1 lần, không nhắc lại.
 * ---------------------------------------------------------------------------------------------- */

const MINUTE = 60_000;
const workId = (userId: string) => `focus:work:${userId}`;
const restId = (userId: string) => `focus:rest:${userId}`;

export type FocusAlert = { identifier: string; at: number; title: string; body: string };

/** Thông báo cần có cho trạng thái hiện tại; null nếu đã qua giờ hoặc không có gì để báo. */
export function focusAlertFor(userId: string, session: Session | null, now = Date.now()): FocusAlert | null {
  let alert: FocusAlert | null = null;
  if (session?.kind === 'work') {
    alert = {
      identifier: workId(userId),
      at: session.start + session.focusMinutes * MINUTE,
      title: `Đã tập trung ${session.focusMinutes} phút 👏`,
      body: `Đứng dậy nghỉ ${session.breakMinutes} phút nhé. Chạm để mở app và bắt đầu nghỉ.`,
    };
  } else if (session?.kind === 'rest') {
    alert = {
      identifier: restId(userId),
      at: session.end,
      title: 'Hết giờ nghỉ rồi 🌱',
      body: 'Mở app và xác nhận lượt nghỉ để tiếp tục tập trung.',
    };
  }
  return alert && alert.at > now ? alert : null;
}

// Đổi trạng thái liên tiếp thì xử lý lần lượt, trạng thái sau cùng luôn thắng.
let queue: Promise<void> = Promise.resolve();

/** Làm cho thông báo trên máy khớp với trạng thái phiên. Gọi mỗi khi phiên đổi và khi khôi phục phiên. */
export function syncFocusNotification(userId: string, session: Session | null): Promise<void> {
  if (Platform.OS === 'web') return Promise.resolve();
  queue = queue.then(() => applyFocusNotification(userId, session)).catch((error: unknown) => {
    // Lỗi thông báo không được làm hỏng đồng hồ hay việc lưu phiên.
    console.warn('Chưa đặt được thông báo phiên tập trung:', error instanceof Error ? error.message : String(error));
  });
  return queue;
}

async function applyFocusNotification(userId: string, session: Session | null) {
  const alert = focusAlertFor(userId, session);
  for (const [identifier, kind] of [[workId(userId), 'work'], [restId(userId), 'rest']] as const) {
    if (identifier !== alert?.identifier) await Notifications.cancelScheduledNotificationAsync(identifier);
    // Người dùng đã sang trạng thái khác → thông báo cũ trong khay không còn ý nghĩa.
    if (session?.kind !== kind) await Notifications.dismissNotificationAsync(identifier);
  }
  if (!alert) return;
  await Notifications.scheduleNotificationAsync({
    identifier: alert.identifier,
    content: { title: alert.title, body: alert.body, data: { kind: 'focus' }, sound: getReminderSound() },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: alert.at, ...reminderChannelOptions() },
  });
}
