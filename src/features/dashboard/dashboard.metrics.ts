import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { calculateGoalMetrics, type DashboardSummaryData } from './types/dashboard.types';

dayjs.extend(utc);
dayjs.extend(timezone);

export type ActivityRow = { occurred_at: string; duration_minutes: number };
const labels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

function dateFormatter(zone: string) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
  });
}

function dateKey(formatter: Intl.DateTimeFormat, date: Date) {
  const parts = formatter.formatToParts(date);
  return ['year', 'month', 'day'].map(name => parts.find(part => part.type === name)?.value).join('-');
}

export function dashboardDay(profileZone: string | null | undefined, now = new Date()) {
  const zone = profileZone?.trim();
  if (zone) {
    try {
      // Tách ngày bằng các thành phần số, tránh đọc ngược chuỗi ngày do điện thoại định dạng.
      const today = dayjs.utc(dateKey(dateFormatter(zone), now));
      const tomorrow = today.add(1, 'day').format('YYYY-MM-DD');
      const end = dayjs.tz(tomorrow + ' 00:00:00', zone).toDate();
      if (today.isValid() && end.getTime() > now.getTime()) return { today, end, zone };
    } catch (error) {
      if (!(error instanceof RangeError || error instanceof TypeError)) throw error;
    }
  }
  // Khi hồ sơ thiếu múi giờ hoặc máy không hỗ trợ, dùng giờ máy cho cả tổng ngày và lịch sử.
  const today = dayjs(now);
  return { today, end: today.add(1, 'day').startOf('day').toDate(), zone: undefined };
}

export function summarizeActivities(rows: ActivityRow[], today: dayjs.Dayjs, zone: string | undefined, goal: number | null) {
  const totals = new Map<string, number>();
  const todayKey = today.format('YYYY-MM-DD');
  let completedSessionsToday = 0;
  // Tái sử dụng bộ định dạng khi tài khoản có nhiều lượt vận động.
  const formatter = zone ? dateFormatter(zone) : undefined;
  for (const row of rows) {
    const instant = new Date(row.occurred_at);
    if (!Number.isFinite(instant.getTime())) throw new RangeError('Ngày vận động không hợp lệ');
    const date = formatter ? dateKey(formatter, instant) : dayjs(instant).format('YYYY-MM-DD');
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
  let bestMonthGoalDays = 0;
  if (goal !== null) {
    const completedByMonth = new Map<string, number>();
    const threshold = calculateGoalMetrics(0, goal).streakRequiredMinutes;
    let lastDay: number | undefined;
    let length = 0;
    // Đã tách ngày theo múi giờ hồ sơ, Dùng UTC để các ngày liền kề luôn cách nhau một đvi
    for (const date of Array.from(totals.keys()).sort()) {
      const minutes = totals.get(date) ?? 0;
      if (minutes >= goal) {
        const month = date.slice(0, 7);
        const count = (completedByMonth.get(month) ?? 0) + 1;
        completedByMonth.set(month, count);
        bestMonthGoalDays = Math.max(bestMonthGoalDays, count);
      }
      if (minutes < threshold) continue;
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
    todayKey, zone, minutesByDate: totals, bestMonthGoalDays,
    todayMinutes: totals.get(todayKey) ?? 0, completedSessionsToday,
    currentStreakDays, longestStreakDays, weeklyTrend, daysElapsed, weekMinutes, previousWeekMinutes,
  };
}

type MonthSource = Pick<DashboardSummaryData,
  'todayKey' | 'minutesByDate' | 'dailyGoalMinutes' | 'zone'>;

export function dashboardMonth({ todayKey, zone, minutesByDate, dailyGoalMinutes }: MonthSource, offset: number) {
  // Ngày lịch được giữ riêng với thời điểm UTC để không lệch ngày khi đổi giờ mùa hè.
  const today = dayjs.utc(todayKey);
  const first = today.startOf('month').add(Math.min(0, offset), 'month');
  const next = first.add(1, 'month');
  const midnight = (day: dayjs.Dayjs) => {
    const key = day.format('YYYY-MM-DD');
    return (zone ? dayjs.tz(key + ' 00:00:00', zone) : dayjs(key)).toDate();
  };
  const days = Array.from({ length: first.daysInMonth() }, (_, i) => {
    const date = first.add(i, 'day').format('YYYY-MM-DD');
    const minutes = date > todayKey ? null : minutesByDate.get(date) ?? 0;
    return {
      date, number: i + 1, minutes,
      complete: minutes !== null && dailyGoalMinutes !== null && minutes >= dailyGoalMinutes,
    };
  });
  return {
    label: first.format('MM/YYYY'), padding: (first.day() + 6) % 7, days,
    start: midnight(first), end: midnight(next.isAfter(today) ? today.add(1, 'day') : next),
    minutes: days.reduce((total, day) => total + (day.minutes ?? 0), 0),
    activeDays: days.filter(day => day.minutes).length,
    goalDays: dailyGoalMinutes === null ? null : days.filter(day => day.complete).length,
  };
}
