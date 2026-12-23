import * as Notifications from 'expo-notifications';
import { newRequestId } from '../../../utils/requestId';
import {
  REMINDER_CATEGORY_ID,
  REMINDER_CHANNEL_ID,
  SNOOZE_MINUTES,
  TEST_REMINDER_SECONDS,
  reminderNotificationId,
  snoozeNotificationId,
} from '../constants';
import type { ReminderSchedule } from './reminder-api';

const { SchedulableTriggerInputTypes } = Notifications;

/**
 * Tính mốc thời gian (ms) gần nhất trong tương lai rơi vào `isoDay` lúc `localTime`.
 * isoDay: 1 = Thứ Hai ... 7 = Chủ nhật (giống cột days_of_week).
 * Dùng để hiển thị "lần nhắc kế tiếp"; việc lặp hằng tuần do trigger WEEKLY của hệ điều hành lo.
 */
export function nextOccurrence(localTime: string, isoDay: number, now = new Date()): number {
  const [h, m, s = '0'] = localTime.split(':');
  const target = new Date(now);
  target.setHours(Number(h), Number(m), Math.floor(Number(s)), 0);

  const todayIso = now.getDay() === 0 ? 7 : now.getDay(); // JS: 0 = Chủ nhật
  let addDays = (isoDay - todayIso + 7) % 7;
  if (addDays === 0 && target.getTime() <= now.getTime()) addDays = 7; // giờ hôm nay đã qua
  target.setDate(target.getDate() + addDays);
  return target.getTime();
}

/**
 * Đổi isoDay (1 = Thứ Hai ... 7 = Chủ nhật) sang `weekday` của expo-notifications (1 = Chủ nhật ... 7 = Thứ Bảy).
 * Thứ Hai (1) → 2, Thứ Bảy (6) → 7, Chủ nhật (7) → 1.
 */
export function toExpoWeekday(isoDay: number) {
  return (isoDay % 7) + 1;
}

/** Nội dung thông báo có 2 nút (qua categoryIdentifier). Dùng chung cho lịch tuần, lịch hoãn và nhắc thử. */
export function buildReminderContent(
  schedule: Pick<ReminderSchedule, 'id' | 'user_id'>,
): Notifications.NotificationContentInput {
  return {
    title: 'Đến giờ giải lao rồi! 🧘',
    body: 'Đứng dậy vươn vai hoặc đi bộ vài phút nhé.',
    data: { kind: 'reminder', scheduleId: schedule.id, userId: schedule.user_id },
    categoryIdentifier: REMINDER_CATEGORY_ID,
    sound: 'default',
  };
}

/** Hủy mọi thông báo (đã đặt + đang hiển thị) thuộc 1 schedule. */
export async function cancelSchedule(scheduleId: string) {
  const ids = [1, 2, 3, 4, 5, 6, 7].map((d) => reminderNotificationId(scheduleId, d));
  ids.push(snoozeNotificationId(scheduleId));
  await Promise.all(ids.map((id) => Notifications.cancelScheduledNotificationAsync(id)));
  await Promise.all(ids.map((id) => Notifications.dismissNotificationAsync(id)));
}

/**
 * Đặt lịch cho 1 schedule: mỗi ngày trong tuần = 1 trigger WEEKLY (hệ điều hành tự lặp).
 * Luôn HỦY LỊCH CŨ TRƯỚC (tình huống kiểm thử số 3: đổi lịch nhắc).
 */
export async function applySchedule(schedule: ReminderSchedule) {
  await cancelSchedule(schedule.id);
  if (!schedule.enabled) return;

  const [hour, minute] = schedule.local_time.split(':').map(Number);
  // Đặt các ngày SONG SONG thay vì lần lượt → bấm Bật/Sửa phản hồi nhanh hơn.
  await Promise.all(
    schedule.days_of_week.map((isoDay) =>
      Notifications.scheduleNotificationAsync({
        // Đặt lại với cùng identifier sẽ THAY THẾ lịch cũ, không tạo bản trùng.
        identifier: reminderNotificationId(schedule.id, isoDay),
        content: buildReminderContent(schedule),
        trigger: {
          type: SchedulableTriggerInputTypes.WEEKLY,
          weekday: toExpoWeekday(isoDay),
          hour,
          minute,
          channelId: REMINDER_CHANNEL_ID,
        },
      }),
    ),
  );
}

/** Đồng bộ lại toàn bộ: dùng sau khi đăng nhập / mở app / tải danh sách từ server. */
export async function syncAllSchedules(schedules: ReminderSchedule[]) {
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const s of schedules) await applySchedule(s);
}

/** Hủy sạch mọi lời nhắc trên máy (tình huống số 4: đăng xuất / đổi tài khoản). */
export async function cancelAllReminders() {
  await Notifications.cancelAllScheduledNotificationsAsync();
  await Notifications.dismissAllNotificationsAsync();
}

/**
 * Hoãn: đặt 1 thông báo KHÔNG lặp sau +5 phút (trigger DATE).
 * Dùng ID cố định theo schedule → bấm Hoãn 2 lần chỉ thay thế, không nhân đôi (tình huống 7).
 */
export async function scheduleSnooze(scheduleId: string, userId: string) {
  await Notifications.scheduleNotificationAsync({
    identifier: snoozeNotificationId(scheduleId),
    content: buildReminderContent({ id: scheduleId, user_id: userId }),
    trigger: {
      type: SchedulableTriggerInputTypes.DATE,
      date: Date.now() + SNOOZE_MINUTES * 60 * 1000,
      channelId: REMINDER_CHANNEL_ID,
    },
  });
}

/** Nút "Nhắc thử sau 10 giây" để demo nhanh, không cần đợi đến giờ thật. */
export async function scheduleTestReminder(userId: string) {
  // Mỗi lượt nhắc thử là một thông báo riêng, kể cả khi thử nhiều lần trong ngày.
  const testId = `test-${newRequestId()}`;
  await Notifications.scheduleNotificationAsync({
    identifier: reminderNotificationId(testId, 0),
    content: buildReminderContent({ id: testId, user_id: userId }),
    trigger: {
      type: SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: TEST_REMINDER_SECONDS,
      channelId: REMINDER_CHANNEL_ID,
    },
  });
}
