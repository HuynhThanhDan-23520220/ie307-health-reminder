export type ReminderOptions = {
  reminder_type: 'activity' | 'water';
  schedule_type: 'fixed' | 'interval';
  end_time: string | null;
  interval_minutes: number | null;
  quiet_start_time: string | null;
  quiet_end_time: string | null;
};

export const DEFAULT_OPTIONS: ReminderOptions = {
  reminder_type: 'activity', schedule_type: 'fixed', end_time: null,
  interval_minutes: null, quiet_start_time: null, quiet_end_time: null,
};

// Giữ 8 vị trí dự phòng cho nhắc hoãn/nhắc thử. Giới hạn bảo thủ cho bản đồ án.
export const MAX_WEEKLY_REMINDERS = 56;
export const minuteOfDay = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const validTime = (time: string) => /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?$/.test(time);

export function isQuiet(minute: number, start?: string | null, end?: string | null) {
  return !!start && !!end && minute >= minuteOfDay(start) && minute < minuteOfDay(end);
}

export function validateSchedule(time: string, days: number[], options: ReminderOptions): string | null {
  if (!validTime(time)) return 'Giờ phải có dạng HH:mm, ví dụ 09:30.';
  if (!days.length || days.some(d => !Number.isInteger(d) || d < 1 || d > 7) || new Set(days).size !== days.length) return 'Chọn ít nhất 1 ngày hợp lệ.';
  if (!['activity', 'water'].includes(options.reminder_type) || !['fixed', 'interval'].includes(options.schedule_type)) return 'Loại lịch không hợp lệ.';
  if (options.schedule_type === 'interval') {
    if (!options.end_time || !validTime(options.end_time) || minuteOfDay(options.end_time) <= minuteOfDay(time)) return 'Giờ kết thúc phải sau giờ bắt đầu.';
    const interval = options.interval_minutes;
    if (interval === null || !Number.isInteger(interval) || interval < 1 || interval > 1440) return 'Khoảng lặp phải từ 1 đến 1440 phút.';
  } else if (options.end_time !== null || options.interval_minutes !== null) return 'Lịch cố định không có giờ kết thúc hoặc khoảng lặp.';
  const { quiet_start_time: start, quiet_end_time: end } = options;
  if ((start !== null || end !== null) && (!start || !end || !validTime(start) || !validTime(end) || minuteOfDay(start) >= minuteOfDay(end))) return 'Giờ yên lặng phải có giờ kết thúc sau giờ bắt đầu.';
  return null;
}

export function dailyReminderMinutes(time: string, options: Partial<ReminderOptions> = {}): number[] {
  const config = { ...DEFAULT_OPTIONS, ...options };
  const error = validateSchedule(time, [1], config);
  if (error) throw new Error(error);
  const start = minuteOfDay(time);
  const end = config.schedule_type === 'interval' ? minuteOfDay(config.end_time!) : start;
  const step = config.schedule_type === 'interval' ? config.interval_minutes! : 1;
  const result: number[] = [];
  for (let m = start; m <= end; m += step) {
    if (!isQuiet(m, config.quiet_start_time, config.quiet_end_time)) result.push(m);
  }
  return result;
}

export function weeklyCount(schedule: { local_time: string; days_of_week: number[]; enabled?: boolean } & Partial<ReminderOptions>) {
  // Nhắc nước theo khoảng dùng hàng đợi rolling, không cố đặt toàn bộ tuần cùng lúc.
  if (schedule.reminder_type === 'water' && schedule.schedule_type === 'interval') return 0;
  return schedule.enabled === false ? 0 : dailyReminderMinutes(schedule.local_time, schedule).length * schedule.days_of_week.length;
}

export function assertWeeklyCapacity(schedules: Parameters<typeof weeklyCount>[0][]) {
  if (schedules.reduce((sum, s) => sum + weeklyCount(s), 0) > MAX_WEEKLY_REMINDERS) {
    throw new Error(`Tối đa ${MAX_WEEKLY_REMINDERS} mốc nhắc/tuần. Hãy giảm số ngày hoặc tăng khoảng lặp.`);
  }
}
