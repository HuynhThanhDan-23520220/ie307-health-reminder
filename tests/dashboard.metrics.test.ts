import dayjs from 'dayjs';
import { summarizeActivities } from '../src/features/dashboard/dashboard.metrics';
import { calculateGoalMetrics } from '../src/features/dashboard/types/dashboard.types';

const zone = 'Asia/Ho_Chi_Minh';
const today = dayjs('2026-12-15T02:00:00Z').tz(zone);
const activity = (daysAgo: number, minutes: number) => ({
  occurred_at: today.subtract(daysAgo, 'day').toISOString(),
  duration_minutes: minutes,
});

test('gộp các lượt theo ngày tại Việt Nam và so sánh cùng kỳ đến thứ Ba', () => {
  const result = summarizeActivities([
    { occurred_at: '2026-12-14T16:59:59Z', duration_minutes: 24 },
    { occurred_at: '2026-12-14T17:00:00Z', duration_minutes: 10 },
    activity(0, 14), activity(8, 30), activity(7, 5), activity(6, 90),
  ], today, zone, 30);
  expect(result).toMatchObject({
    todayMinutes: 24, completedSessionsToday: 2, currentStreakDays: 2,
    weekMinutes: 48, previousWeekMinutes: 35, daysElapsed: 2,
  });
  expect(result.weeklyTrend.map(day => day.minutes)).toEqual([24, 24, null, null, null, null, null]);
  expect(result.weeklyTrend[2].previousMinutes).toBe(90);
});

test('giữ chuỗi hôm qua khi hôm nay chưa đạt và tính kỷ lục ngoài hai tuần', () => {
  const history = Array.from({ length: 19 }, (_, index) => activity(index + 4, 25));
  const result = summarizeActivities([...history, activity(2, 25), activity(1, 25), activity(0, 24)], today, zone, 31);
  expect(result.currentStreakDays).toBe(2);
  expect(result.longestStreakDays).toBe(19);
  expect(calculateGoalMetrics(24, 31).remainingForStreak).toBe(1);
  expect(summarizeActivities(history, today, zone, 31).currentStreakDays).toBe(0);
});

test('Chủ nhật tính đủ bảy ngày và thứ Hai bắt đầu tuần mới, kể cả khi đổi năm', () => {
  const monday = dayjs('2027-01-04T02:00:00Z').tz(zone);
  const rows = [0, 1, 2].map(offset => ({
    occurred_at: monday.subtract(offset, 'day').toISOString(), duration_minutes: 30,
  }));
  const sunday = summarizeActivities(rows, monday.subtract(1, 'day'), zone, 30);
  expect(sunday.daysElapsed).toBe(7);
  expect(sunday.weekMinutes).toBe(60);
  expect(summarizeActivities(rows, monday, zone, 30)).toMatchObject({
    daysElapsed: 1, weekMinutes: 30, previousWeekMinutes: 0, currentStreakDays: 3,
  });
});
