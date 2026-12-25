import { isQuietMinute, nextAllowedTime, quietHoursSchema, type QuietHour } from '../src/features/profile/quietHours';

const lunch: QuietHour = { name: 'Nghỉ trưa', start_time: '12:00', end_time: '13:30', enabled: true };
const night: QuietHour = { name: 'Ban đêm', start_time: '22:00', end_time: '06:00', enabled: true };

test('quiet hours: nhiều khung, qua nửa đêm, đầu vào bao gồm và cuối loại trừ', () => {
  expect([0, 359, 720, 809, 1320, 1439].every(m => isQuietMinute(m, [lunch, night]))).toBe(true);
  expect([360, 719, 810, 1319].some(m => isQuietMinute(m, [lunch, night]))).toBe(false);
  expect(isQuietMinute(720, [{ ...lunch, enabled: false }])).toBe(false);
  expect(quietHoursSchema.safeParse([{ ...night, end_time: '22:00' }]).success).toBe(false);
  expect(quietHoursSchema.safeParse([night]).success).toBe(true);
});

test('hoãn đi qua nửa đêm và các khoảng chồng lấn/liền nhau', () => {
  const extra = { ...night, start_time: '05:30', end_time: '07:00' };
  expect(nextAllowedTime(new Date(2026, 11, 25, 23, 15), [night, extra]))
    .toEqual(new Date(2026, 11, 26, 7, 0));
  expect(nextAllowedTime(new Date(2026, 11, 25, 12, 15), [lunch]))
    .toEqual(new Date(2026, 11, 25, 13, 30));
  expect(nextAllowedTime(new Date(2026, 11, 25, 12, 15), [night, { ...lunch, start_time: '06:00', end_time: '22:00' }]))
    .toBeNull();
});
