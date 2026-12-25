import { z } from 'zod';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Giờ phải có dạng HH:mm.');

export const quietHourSchema = z.object({
  name: z.string().trim().min(1, 'Nhập tên khung giờ.').max(80),
  start_time: time,
  end_time: time,
  enabled: z.boolean(),
}).refine(value => value.start_time !== value.end_time, {
  path: ['end_time'], message: 'Giờ bắt đầu và kết thúc phải khác nhau.',
});

export const quietHoursSchema = z.array(quietHourSchema);
export type QuietHour = z.infer<typeof quietHourSchema>;

const minuteOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

export function isQuietMinute(minute: number, hours: readonly QuietHour[]): boolean {
  return hours.some(hour => {
    if (!hour.enabled) return false;
    const start = minuteOf(hour.start_time);
    const end = minuteOf(hour.end_time);
    return start < end ? minute >= start && minute < end
      : start > end && (minute >= start || minute < end);
  });
}

export function isQuietAt(date: Date, hours: readonly QuietHour[]): boolean {
  return isQuietMinute(date.getHours() * 60 + date.getMinutes(), hours);
}

// Dời qua mọi khung giờ liền kề/chồng lấn, kể cả qua nửa đêm.
// Nếu cả ngày bị chặn, không đặt lượt hoãn.
export function nextAllowedTime(date: Date, hours: readonly QuietHour[]): Date | null {
  if (!isQuietAt(date, hours)) return date;
  if (Array.from({ length: 1440 }, (_, m) => m).every(m => isQuietMinute(m, hours))) return null;
  const next = new Date(date);
  next.setSeconds(0, 0);
  for (let i = 0; i < 1500; i++) {
    next.setTime(next.getTime() + 60_000);
    if (!isQuietAt(next, hours)) return next;
  }
  return null;
}
