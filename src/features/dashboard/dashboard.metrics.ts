import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { calculateGoalMetrics } from './types/dashboard.types';

dayjs.extend(utc);
dayjs.extend(timezone);

export type ActivityRow = { occurred_at: string; duration_minutes: number };
const labels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export function summarizeActivities(rows: ActivityRow[], today: dayjs.Dayjs, zone: string, goal: number | null) {
  const totals = new Map<string, number>();
  const todayKey = today.format('YYYY-MM-DD');
  let completedSessionsToday = 0;
  // Tái sử dụng bộ định dạng khi tài khoản có nhiều lượt vận động.
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
  });
  for (const row of rows) {
    const parts = formatter.formatToParts(new Date(row.occurred_at));
    const date = ['year', 'month', 'day'].map(name => parts.find(part => part.type === name)?.value).join('-');
    if (date > todayKey) continue;
    totals.set(date, (totals.get(date) ?? 0) + row.duration_minutes);
    if (date === todayKey) completedSessionsToday++;
  }

  const daysElapsed = today.day() || 7;
  const monday = today.subtract(daysElapsed - 1, 'day');
  const minutesAt = (offset: number) =>
    totals.get(monday.add(offset, 'day').format('YYYY-MM-DD')) ?? 0;
  const weeklyTrend = labels.map((dayLabel, index) => ({
    dayLabel,
    minutes: index < daysElapsed ? minutesAt(index) : null,
    previousMinutes: minutesAt(index - 7),
  }));
  // Ví dụ hôm nay là thứ tư thì hai tuần đều chỉ cộng từ thứ hai đến thứ Tư.
  const elapsed = weeklyTrend.slice(0, daysElapsed);
  const weekMinutes = elapsed.reduce((sum, day) => sum + (day.minutes ?? 0), 0);
  const previousWeekMinutes = elapsed.reduce((sum, day) => sum + day.previousMinutes, 0);

  let currentStreakDays = 0;
  let longestStreakDays = 0;
  if (goal !== null) {
    const threshold = calculateGoalMetrics(0, goal).streakRequiredMinutes;
    let lastDay: number | undefined;
    let length = 0;
    // Đã tách ngày theo múi giờ hồ sơ, Dùng UTC để các ngày liền kề luôn cách nhau một đvi
    for (const date of Array.from(totals.keys()).sort()) {
      if ((totals.get(date) ?? 0) < threshold) continue;
      const day = Date.parse(date) / 86400000;
      length = lastDay === day - 1 ? length + 1 : 1;
      longestStreakDays = Math.max(longestStreakDays, length);
      lastDay = day;
    }
    // Hôm nay vẫn còn thời gian hoàn thành nên giữ chuỗi đến hết hôm qua.
    if (lastDay !== undefined && lastDay >= Date.parse(todayKey) / 86400000 - 1) {
      currentStreakDays = length;
    }
  }

  return {
    todayMinutes: totals.get(todayKey) ?? 0, completedSessionsToday,
    currentStreakDays, longestStreakDays, weeklyTrend, daysElapsed, weekMinutes, previousWeekMinutes,
  };
}
