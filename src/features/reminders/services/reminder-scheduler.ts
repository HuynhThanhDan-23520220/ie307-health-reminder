import * as Notifications from 'expo-notifications';
import { newRequestId } from '../../../utils/requestId';
import {
  REMINDER_CATEGORY_ID,
  WATER_REMINDER_CATEGORY_ID,
  WATER_DEEP_LINK,
  SNOOZE_MINUTES,
  TEST_REMINDER_SECONDS,
  reminderNotificationId,
  snoozeNotificationId,
} from '../constants';
import { getReminderSound, reminderChannelOptions } from './notification-channel';
import { nextOccurrence, refreshRepeatsNow, stopRepeatsNow } from './reminder-repeats';
import type { ReminderSchedule } from './reminder-api';
import { assertWeeklyCapacity, dailyReminderOccurrences, resolveReminderDay, type ReminderOptions, MAX_WEEKLY_REMINDERS } from '../reminder-schema';
import { isQuietAt, nextAllowedTime, type QuietHour } from '../../profile/quietHours';
import { readCachedProfilePreferences } from '../../profile/profile.service';

export { nextOccurrence };

const { SchedulableTriggerInputTypes } = Notifications;

/**
 * Đổi isoDay (1 = Thứ Hai ... 7 = Chủ nhật) sang `weekday` của expo-notifications (1 = Chủ nhật ... 7 = Thứ Bảy).
 * Thứ Hai (1) → 2, Thứ Bảy (6) → 7, Chủ nhật (7) → 1.
 */
export function toExpoWeekday(isoDay: number) {
  return (isoDay % 7) + 1;
}

/** Nội dung thông báo có 2 nút (qua categoryIdentifier). Dùng chung cho lịch tuần, lịch hoãn và nhắc thử. */
export function buildReminderContent(
  schedule: Pick<ReminderSchedule, 'id' | 'user_id'> & Partial<ReminderOptions>,
  /** `minute`: phút trong ngày của lịch tuần; `occurrence`: thời điểm (ms) của thông báo 1 lần. */
  when: { minute: number; isoDay?: number } | { occurrence: number },
): Notifications.NotificationContentInput {
  const water = schedule.reminder_type === 'water';
  return {
    title: water ? 'Đến giờ uống nước! 💧' : 'Đến giờ giải lao rồi! 🧘',
    body: water ? 'Đừng quên uống nước nhé.' : 'Đứng dậy vươn vai hoặc đi bộ vài phút nhé.',
    data: { kind: 'reminder', scheduleId: schedule.id, userId: schedule.user_id,
      reminderType: water ? 'water' : 'activity',
      ...when, ...(water ? { url: WATER_DEEP_LINK } : {}) },
    categoryIdentifier: water ? WATER_REMINDER_CATEGORY_ID : REMINDER_CATEGORY_ID,
    sound: getReminderSound(),
  };
}

/* ------------------------------------------------------------------------------------------------
 * Hàng đợi: đồng bộ tự động, bật/tắt/sửa lịch và đăng xuất có thể xảy ra gần như cùng lúc.
 * Cho chạy lần lượt để việc này không ghi đè kết quả của việc kia.
 * ---------------------------------------------------------------------------------------------- */
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const result = queue.then(job, job);
  queue = result.catch(() => undefined);
  return result;
}

/** Tăng mỗi khi lịch trên máy bị thay đổi bởi thao tác của người dùng → danh sách tải trước đó đã cũ. */
let localRevision = 0;
/** Tăng khi đăng xuất → lần đồng bộ đang chạy dở phải dừng, không đặt lại lịch của tài khoản cũ. */
let logoutEpoch = 0;
// Thay đổi giờ yên lặng khiến kết quả đồng bộ đã tải trước đó không còn hợp lệ.
export function invalidateReminderSync() { localRevision += 1; }
export const getSyncMarker = () => ({ revision: localRevision, epoch: logoutEpoch });
export type SyncMarker = ReturnType<typeof getSyncMarker>;

/** Nhắc lại là phần bổ sung: lỗi ở đây không được làm hỏng việc đặt lịch chính. */
async function refreshRepeats() {
  try {
    await refreshRepeatsNow();
  } catch (error) {
    console.warn('Chưa đặt được lần nhắc lại:', error instanceof Error ? error.message : String(error));
  }
}

/** Người dùng đã bấm vào thông báo → dừng nhắc lại mốc đó, rồi đặt sẵn cho các mốc kế tiếp. */
export function stopRepeats(scheduleId: string, occurrence: number | null, tappedId: string) {
  return enqueue(async () => {
    try {
      await stopRepeatsNow(scheduleId, occurrence, tappedId);
    } catch (error) {
      console.warn('Chưa dừng được nhắc lại:', error instanceof Error ? error.message : String(error));
    }
    await refreshRepeats();
  });
}

/** Hủy mọi thông báo (đã đặt + đang hiển thị) thuộc 1 schedule. */
export function cancelSchedule(scheduleId: string) {
  localRevision += 1;
  return enqueue(async () => {
    await cancelScheduleNow(scheduleId);
    await refreshRepeats();
  });
}

async function cancelScheduleNow(scheduleId: string) {
  const ids = [1, 2, 3, 4, 5, 6, 7].map((d) => reminderNotificationId(scheduleId, d));
  ids.push(snoozeNotificationId(scheduleId));
  const [scheduled, presented] = await Promise.all([Notifications.getAllScheduledNotificationsAsync(), Notifications.getPresentedNotificationsAsync()]);
  const owned = (id: string) => id.startsWith(`rem:${scheduleId}:`) || id.startsWith(`nag:${scheduleId}:`);
  const allIds = new Set([...ids, ...scheduled.map(n => n.identifier).filter(owned), ...presented.map(n => n.request.identifier).filter(owned)]);
  await Promise.all([...allIds].map((id) => Notifications.cancelScheduledNotificationAsync(id)));
  await Promise.all([...allIds].map((id) => Notifications.dismissNotificationAsync(id)));
}

/**
 * Mỗi ngày đã chọn và mỗi mốc hợp lệ tạo 1 trigger WEEKLY (hệ điều hành tự lặp).
 * Luôn HỦY LỊCH CŨ TRƯỚC (tình huống kiểm thử số 3: đổi lịch nhắc).
 */
export function applySchedule(schedule: ReminderSchedule) {
  localRevision += 1;
  return enqueue(async () => {
    await applyScheduleNow(schedule, (await readCachedProfilePreferences(schedule.user_id)).quiet_hours);
    await refreshRepeats();
  });
}

/** Lịch nước theo khoảng quá dày để đặt cả tuần → đặt dần từng đợt (applyWaterIntervalWindow). */
const isRollingWater = (s: ReminderSchedule) => s.reminder_type === 'water' && s.schedule_type === 'interval';

/** Danh sách thông báo WEEKLY cần có trên máy cho 1 lịch đang bật. */
type WeeklyRequest = Notifications.NotificationRequestInput & { identifier: string };
function weeklyRequests(schedule: ReminderSchedule, quietHours: readonly QuietHour[]): WeeklyRequest[] {
  if (!schedule.enabled || isRollingWater(schedule)) return [];
  const occurrences = dailyReminderOccurrences(schedule.local_time, schedule, quietHours);
  return schedule.days_of_week.flatMap(startDay => occurrences.map(({ minute, dayOffset }): WeeklyRequest => {
    const isoDay = resolveReminderDay(startDay, dayOffset);
    return {
      // ID và trigger dùng ngày thực tế (mốc sau nửa đêm thuộc ngày kế tiếp).
      identifier: reminderNotificationId(schedule.id, isoDay) + (schedule.schedule_type === 'interval' ? `:${minute}` : ''),
      content: buildReminderContent(schedule, { minute, isoDay }),
      trigger: {
        type: SchedulableTriggerInputTypes.WEEKLY,
        weekday: toExpoWeekday(isoDay),
        hour: Math.floor(minute / 60),
        minute: minute % 60,
        ...reminderChannelOptions(),
      },
    };
  }));
}

async function applyScheduleNow(schedule: ReminderSchedule, quietHours: readonly QuietHour[]) {
  assertWeeklyCapacity([schedule], quietHours);
  await cancelScheduleNow(schedule.id);
  if (!schedule.enabled) return;
  if (isRollingWater(schedule)) {
    await applyWaterIntervalWindow(schedule, quietHours);
    return;
  }
  const requests = weeklyRequests(schedule, quietHours);
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  if (pending.filter(n => n.identifier.startsWith('rem:')).length + requests.length > MAX_WEEKLY_REMINDERS) throw new Error('Vượt giới hạn mốc nhắc đang chờ trên máy.');
  try {
    for (const request of requests) await Notifications.scheduleNotificationAsync(request);
  } catch (error) {
    await cancelScheduleNow(schedule.id);
    throw error;
  }
}

/**
 * Giữ các lần nhắc nước tiếp theo trong giới hạn hàng đợi local notification của thiết bị.
 * `sharedBy`: số lịch nước còn phải đặt, để lịch đầu không chiếm hết chỗ của lịch sau.
 */
async function applyWaterIntervalWindow(schedule: ReminderSchedule, quietHours: readonly QuietHour[], sharedBy = 1) {
  const occurrences = dailyReminderOccurrences(schedule.local_time, schedule, quietHours);
  if (!occurrences.length) return;
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  const queued = pending.filter(notification => notification.identifier.startsWith('rem:')).length;
  const capacity = Math.ceil(Math.max(0, MAX_WEEKLY_REMINDERS - queued) / sharedBy);
  if (capacity === 0) throw new Error('Hết chỗ cho lịch thông báo đang chờ. Hãy giảm lịch nhắc khác rồi thử lại.');

  const now = new Date(Date.now());
  const upcoming: Date[] = [];
  // Bắt đầu từ hôm qua để không bỏ sót phần sau nửa đêm của lịch hôm qua.
  for (let startOffset = -1; startOffset < 14 && upcoming.length < capacity; startOffset++) {
    const date = new Date(now);
    date.setDate(date.getDate() + startOffset);
    const isoDay = date.getDay() === 0 ? 7 : date.getDay();
    if (!schedule.days_of_week.includes(isoDay)) continue;
    for (const { minute, dayOffset } of occurrences) {
      const occurrence = new Date(date);
      occurrence.setDate(occurrence.getDate() + dayOffset);
      occurrence.setHours(Math.floor(minute / 60), minute % 60, 0, 0);
      if (occurrence.getTime() > now.getTime()) upcoming.push(occurrence);
      if (upcoming.length >= capacity) break;
    }
  }
  if (!upcoming.length) throw new Error('Không tìm thấy thời điểm nhắc tiếp theo trong lịch đã chọn.');
  await Promise.all(upcoming.map(occurrence => Notifications.scheduleNotificationAsync({
    identifier: `rem:${schedule.id}:at:${occurrence.getTime()}`,
    content: buildReminderContent(schedule, { occurrence: occurrence.getTime() }),
    trigger: { type: SchedulableTriggerInputTypes.DATE, date: occurrence, ...reminderChannelOptions() },
  })));
}

/** Lời nhắc thử không có trong database nên đồng bộ phải bỏ qua. */
const isTestReminder = (identifier: string) => /^(rem|snooze):test-/.test(identifier);

/**
 * Đưa lịch trên máy về đúng danh sách `schedules` lấy từ server.
 * CHỈ hủy lời nhắc hằng tuần không còn trong danh sách và lượt hoãn của lịch đã xóa/tắt.
 * Giữ nguyên: lượt hoãn còn hiệu lực, nhắc thử, thông báo đang hiện và thông báo của chức năng khác.
 *
 * `marker` lấy TRƯỚC khi tải danh sách. Trả về:
 * - 'done': đã đồng bộ;
 * - 'stale': người dùng vừa sửa lịch trong lúc tải → danh sách đã cũ, cần tải lại;
 * - 'logged-out': đã đăng xuất → bỏ, không đặt gì.
 */
export function syncAllSchedules(schedules: ReminderSchedule[], marker: SyncMarker = getSyncMarker(), profileQuietHours?: readonly QuietHour[]) {
  return enqueue(async (): Promise<'done' | 'stale' | 'logged-out'> => {
    if (marker.epoch !== logoutEpoch) return 'logged-out';
    if (marker.revision !== localRevision) return 'stale';
    const quietHours = profileQuietHours ?? (schedules.length
      ? (await readCachedProfilePreferences(schedules[0].user_id)).quiet_hours : []);
    if (marker.epoch !== logoutEpoch) return 'logged-out';
    if (marker.revision !== localRevision) return 'stale';
    assertWeeklyCapacity(schedules, quietHours);
    const wanted = schedules.flatMap(schedule => weeklyRequests(schedule, quietHours));
    const wantedIds = new Set(wanted.map((r) => r.identifier));
    for (const s of schedules) if (s.enabled) wantedIds.add(snoozeNotificationId(s.id));

    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const outdated = scheduled.map((n) => n.identifier).filter((id) =>
      (id.startsWith('rem:') || id.startsWith('snooze:')) && !isTestReminder(id) && !wantedIds.has(id));
    await Promise.all(outdated.map((id) => Notifications.cancelScheduledNotificationAsync(id)));

    // Lượt hoãn chờ có thể đã được đặt trước khi thay đổi giờ yên lặng.
    for (const notification of scheduled) {
      if (!notification.identifier.startsWith('snooze:') || isTestReminder(notification.identifier) || !wantedIds.has(notification.identifier)) continue;
      const data = notification.content?.data;
      if (typeof data?.occurrence !== 'number' || !isQuietAt(new Date(data.occurrence), quietHours)) continue;
      const target = nextAllowedTime(new Date(Math.max(data.occurrence, Date.now())), quietHours);
      await Notifications.cancelScheduledNotificationAsync(notification.identifier);
      if (marker.epoch !== logoutEpoch) return 'logged-out';
      const schedule = schedules.find(s => snoozeNotificationId(s.id) === notification.identifier);
      if (target && schedule) await Notifications.scheduleNotificationAsync({
        identifier: notification.identifier,
        content: buildReminderContent(schedule, { occurrence: target.getTime() }),
        trigger: { type: SchedulableTriggerInputTypes.DATE, date: target.getTime(), ...reminderChannelOptions() },
      });
    }
    for (const request of wanted) {
      if (marker.epoch !== logoutEpoch) return 'logged-out';
      await Notifications.scheduleNotificationAsync(request);
    }
    const rolling = schedules.filter((s) => s.enabled && isRollingWater(s));
    for (const [index, schedule] of rolling.entries()) {
      if (marker.epoch !== logoutEpoch) return 'logged-out';
      await applyWaterIntervalWindow(schedule, quietHours, rolling.length - index);
    }
    await refreshRepeats();
    return 'done';
  });
}

/** Hủy sạch mọi lời nhắc trên máy (tình huống số 4: đăng xuất / đổi tài khoản). */
export function cancelAllReminders() {
  logoutEpoch += 1;
  return enqueue(async () => {
    await Notifications.cancelAllScheduledNotificationsAsync();
    await Notifications.dismissAllNotificationsAsync();
  });
}

/**
 * Hoãn: đặt 1 thông báo KHÔNG lặp theo snooze_minutes đã cache từ profile (trigger DATE).
 * Dùng ID cố định theo schedule → bấm Hoãn 2 lần chỉ thay thế, không nhân đôi (tình huống 7).
 */
export function scheduleSnooze(scheduleId: string, userId: string, options: Partial<ReminderOptions> = {}) {
  return enqueue(async () => {
    await scheduleSnoozeNow(scheduleId, userId, options);
    await refreshRepeats();
  });
}

async function scheduleSnoozeNow(scheduleId: string, userId: string, options: Partial<ReminderOptions>) {
  const preferences = await readCachedProfilePreferences(userId);
  const desired = new Date(Date.now() + (preferences.snooze_minutes ?? SNOOZE_MINUTES) * 60 * 1000);
  const target = scheduleId.startsWith('test-') ? desired : nextAllowedTime(desired, preferences.quiet_hours);
  if (!target) {
    await Notifications.cancelScheduledNotificationAsync(snoozeNotificationId(scheduleId));
    return;
  }
  await Notifications.scheduleNotificationAsync({
    identifier: snoozeNotificationId(scheduleId),
    content: buildReminderContent({ id: scheduleId, user_id: userId, ...options }, { occurrence: target.getTime() }),
    trigger: {
      type: SchedulableTriggerInputTypes.DATE,
      date: target.getTime(),
      ...reminderChannelOptions(),
    },
  });
}

/** Nút "Nhắc thử sau 10 giây" để demo nhanh, không cần đợi đến giờ thật. */
export function scheduleTestReminder(userId: string) {
  return enqueue(async () => {
    await scheduleTestReminderNow(userId);
    await refreshRepeats();
  });
}

async function scheduleTestReminderNow(userId: string) {
  // Mỗi lượt nhắc thử là một thông báo riêng, kể cả khi thử nhiều lần trong ngày.
  const testId = `test-${newRequestId()}`;
  await Notifications.scheduleNotificationAsync({
    identifier: reminderNotificationId(testId, 0),
    content: buildReminderContent({ id: testId, user_id: userId }, { occurrence: Date.now() + TEST_REMINDER_SECONDS * 1000 }),
    trigger: {
      type: SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: TEST_REMINDER_SECONDS,
      ...reminderChannelOptions(),
    },
  });
}
