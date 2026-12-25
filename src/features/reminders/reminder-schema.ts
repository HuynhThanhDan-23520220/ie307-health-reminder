import { isQuietMinute, type QuietHour } from '../profile/quietHours';

export type ReminderOptions = {
  reminder_type: 'activity' | 'water';
  schedule_type: 'fixed' | 'interval';
  end_time: string | null;
  interval_minutes: number | null;
};

export const DEFAULT_OPTIONS: ReminderOptions = {
  reminder_type: 'activity', schedule_type: 'fixed', end_time: null,
  interval_minutes: null,
};

// Giữ 8 vị trí dự phòng cho nhắc hoãn/nhắc thử. Giới hạn bảo thủ cho bản đồ án.
export const MAX_WEEKLY_REMINDERS = 56;
export const minuteOfDay = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const validTime = (time: string) => /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?$/.test(time);

export function validateSchedule(time: string, days: number[], options: ReminderOptions): string | null {
  if (!validTime(time)) return 'Giờ phải có dạng HH:mm, ví dụ 09:30.';
  if (!days.length || days.some(d => !Number.isInteger(d) || d < 1 || d > 7) || new Set(days).size !== days.length) return 'Chọn ít nhất 1 ngày hợp lệ.';
  if (!['activity', 'water'].includes(options.reminder_type) || !['fixed', 'interval'].includes(options.schedule_type)) return 'Loại lịch không hợp lệ.';
  if (options.schedule_type === 'interval') {
    if (!options.end_time || !validTime(options.end_time) || minuteOfDay(options.end_time) === minuteOfDay(time)) return 'Giờ kết thúc phải hợp lệ và khác giờ bắt đầu.';
    const interval = options.interval_minutes;
    if (interval === null || !Number.isInteger(interval) || interval < 1 || interval > 1440) return 'Khoảng lặp phải từ 1 đến 1440 phút.';
  } else if (options.end_time !== null || options.interval_minutes !== null) return 'Lịch cố định không có giờ kết thúc hoặc khoảng lặp.';
  return null;
}

/** Ngày đã chọn là ngày bắt đầu. Mỗi khoảng giờ dài dưới 24 giờ. */
export type ReminderOccurrence = { minute: number; dayOffset: 0 | 1 };

export function resolveReminderDay(isoDay: number, dayOffset: number): number {
  return ((isoDay - 1 + dayOffset) % 7) + 1;
}

export function dailyReminderOccurrences(time: string, options: Partial<ReminderOptions> = {}, quietHours: readonly QuietHour[] = []): ReminderOccurrence[] {
  const config = { ...DEFAULT_OPTIONS, ...options };
  const error = validateSchedule(time, [1], config);
  if (error) throw new Error(error);
  const start = minuteOfDay(time);
  let end = config.schedule_type === 'interval' ? minuteOfDay(config.end_time!) : start;
  if (end < start) end += 1440;
  const step = config.schedule_type === 'interval' ? config.interval_minutes! : 1;
  const result: ReminderOccurrence[] = [];
  for (let m = start; m <= end; m += step) {
    const minute = m % 1440;
    const dayOffset = m >= 1440 ? 1 : 0;
    // Giờ yên lặng dùng giờ trong ngày, kể cả mốc thuộc ngày hôm sau.
    if (!isQuietMinute(minute, quietHours)) result.push({ minute, dayOffset });
  }
  return result;
}

/**
 * Lịch có bị giờ yên lặng chặn hết không? Trả về câu báo lỗi, hoặc null nếu vẫn còn mốc được nhắc.
 * Không chặn từ lúc lưu thì người dùng sẽ có một lịch "Đang bật" mà không bao giờ nhắc.
 */
export function quietConflict(time: string, options: Partial<ReminderOptions>, quietHours: readonly QuietHour[]): string | null {
  if (dailyReminderOccurrences(time, options, quietHours).length > 0) return null;
  if (options.schedule_type === 'interval') {
    return 'Mọi mốc nhắc của lịch này đều nằm trong giờ yên lặng. Hãy đổi khung giờ, hoặc sửa giờ yên lặng ở trang Tài khoản.';
  }
  const hour = quietHours.find(item => isQuietMinute(minuteOfDay(time), [item]));
  const label = hour ? ` "${hour.name}" (${hour.start_time}–${hour.end_time})` : '';
  return `${time.slice(0, 5)} nằm trong giờ yên lặng${label} nên sẽ không nhắc. Hãy chọn giờ khác, hoặc sửa giờ yên lặng ở trang Tài khoản.`;
}

/** Danh sách phút trong ngày, theo thứ tự của một lượt lịch. */
export function dailyReminderMinutes(time: string, options: Partial<ReminderOptions> = {}, quietHours: readonly QuietHour[] = []): number[] {
  return dailyReminderOccurrences(time, options, quietHours).map(item => item.minute);
}

export function weeklyCount(schedule: { local_time: string; days_of_week: number[]; enabled?: boolean } & Partial<ReminderOptions>, quietHours: readonly QuietHour[] = []) {
  // Nhắc nước theo khoảng dùng hàng đợi rolling, không cố đặt toàn bộ tuần cùng lúc.
  if (schedule.reminder_type === 'water' && schedule.schedule_type === 'interval') return 0;
  return schedule.enabled === false ? 0 : dailyReminderOccurrences(schedule.local_time, schedule, quietHours).length * schedule.days_of_week.length;
}

export function assertWeeklyCapacity(schedules: Parameters<typeof weeklyCount>[0][], quietHours: readonly QuietHour[] = []) {
  if (schedules.reduce((sum, s) => sum + weeklyCount(s, quietHours), 0) > MAX_WEEKLY_REMINDERS) {
    throw new Error(`Tối đa ${MAX_WEEKLY_REMINDERS} mốc nhắc/tuần. Hãy giảm số ngày hoặc tăng khoảng lặp.`);
  }
}
