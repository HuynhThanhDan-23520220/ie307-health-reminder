import dayjs from 'dayjs';
import { dashboardDay, dashboardMonth, summarizeActivities } from '../src/features/dashboard/dashboard.metrics';
import { calculateGoalMetrics } from '../src/features/dashboard/types/dashboard.types';

const zone = 'Asia/Ho_Chi_Minh';

test('lịch tháng theo giờ hồ sơ, phân biệt giữ chuỗi và đủ mục tiêu', () => {
  const clock = dashboardDay(zone, new Date('2024-03-01T17:01:00Z'));
  const history = summarizeActivities([
    { occurred_at: '2024-02-29T16:59:59Z', duration_minutes: 30 },
    { occurred_at: '2024-02-29T17:00:00Z', duration_minutes: 24 },
    { occurred_at: '2024-03-01T17:00:00Z', duration_minutes: 10 },
    { occurred_at: '2024-03-01T17:01:00Z', duration_minutes: 20 },
  ], clock.today, zone, 30);
  const source = { ...history, dailyGoalMinutes: 30 };
  const march = dashboardMonth(source, 0);
  const feb = dashboardMonth(source, -1);
  expect(history.currentStreakDays).toBe(3);
  expect(march).toMatchObject({ padding: 4, minutes: 54, activeDays: 2, goalDays: 1 });
  expect(march.days[2].minutes).toBeNull();
  expect(march.end).toEqual(clock.end);
  expect(feb.days).toHaveLength(29);
  expect(feb.end.toISOString()).toBe('2024-02-29T17:00:00.000Z');
  expect(feb.end).toEqual(march.start);
  expect(feb.goalDays).toBe(1);
  expect(dashboardMonth({ ...source, dailyGoalMinutes: null }, 0).goalDays).toBeNull();
});

test('huy hiệu tháng tính theo ngày riêng biệt trong cùng một tháng, giữ kỷ lục qua năm', () => {
  const clock = dashboardDay(zone, new Date('2027-01-03T03:00:00Z'));
  const rows = Array.from({ length: 23 }, (_, i) => ({
    occurred_at: clock.today.subtract(i, 'day').toISOString(), duration_minutes: 30,
  }));
  const stats = summarizeActivities(rows, clock.today, zone, 30);
  expect(stats.bestMonthGoalDays).toBe(20);
  expect(dashboardMonth({ ...stats, dailyGoalMinutes: 30 }, -1).label).toBe('12/2026');
  expect(summarizeActivities([...rows.slice(0, 22), rows[10]], clock.today, zone, 30).bestMonthGoalDays).toBe(19);
  expect(summarizeActivities(rows, clock.today, zone, null).bestMonthGoalDays).toBe(0);
});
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

test('ngày của hồ sơ không phụ thuộc chuỗi giờ hiển thị trên điện thoại', () => {
  const localString = jest.spyOn(Date.prototype, 'toLocaleString').mockReturnValue('không thể đọc lại');
  try {
    const clock = dashboardDay(' Asia/Ho_Chi_Minh ', new Date('2026-12-15T17:00:00Z'));
    expect(clock.zone).toBe(zone);
    expect(clock.today.format('YYYY-MM-DD')).toBe('2026-12-16');
    expect(clock.end.toISOString()).toBe('2026-12-16T17:00:00.000Z');
    expect(localString).not.toHaveBeenCalled();
  } finally {
    localString.mockRestore();
  }
});

test.each([null, ' ', 'GMT+7', 'Invalid/Zone'])('múi giờ %p dùng ngày của máy khi không hợp lệ', value => {
  const clock = dashboardDay(value, new Date(2026, 11, 16, 10));
  expect(clock.end).toEqual(new Date(2026, 11, 17));
  const rows = [new Date(2026, 11, 15, 23, 59), new Date(2026, 11, 16)].map(date => ({
    occurred_at: date.toISOString(), duration_minutes: 12,
  }));
  expect(summarizeActivities(rows, clock.today, clock.zone, 30)).toMatchObject({
    todayMinutes: 12, completedSessionsToday: 1, weekMinutes: 24,
  });
});

test.each([
  ['2026-03-08T05:00:00Z', '2026-03-09T04:00:00.000Z'],
  ['2026-11-01T04:00:00Z', '2026-11-02T05:00:00.000Z'],
])('tính đúng nửa đêm tiếp theo khi đổi giờ mùa hè %s', (start, end) => {
  expect(dashboardDay('America/New_York', new Date(start)).end.toISOString()).toBe(end);
});
