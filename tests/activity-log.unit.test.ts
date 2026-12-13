import { activitySchema } from '../src/features/activity-log/activitySchema';
import { formatMinutes } from '../src/utils/format';

describe('activitySchema (Zod validation)', () => {
  const validBase = {
    durationMinutes: 15,
    occurredAt: new Date(Date.now() - 60_000),
    note: 'Đi bộ nhẹ',
  };

  test('chấp nhận biên hợp lệ 1 phút và 600 phút', () => {
    expect(activitySchema.safeParse({ ...validBase, durationMinutes: 1 }).success).toBe(true);
    expect(activitySchema.safeParse({ ...validBase, durationMinutes: 600 }).success).toBe(true);
  });

  test('từ chối số phút <= 0, > 600 hoặc không phải số nguyên', () => {
    expect(activitySchema.safeParse({ ...validBase, durationMinutes: 0 }).success).toBe(false);
    expect(activitySchema.safeParse({ ...validBase, durationMinutes: 601 }).success).toBe(false);
    expect(activitySchema.safeParse({ ...validBase, durationMinutes: 12.5 }).success).toBe(false);
  });

  test('từ chối thời điểm ở tương lai (> 60 giây)', () => {
    const future = new Date(Date.now() + 120_000);
    const result = activitySchema.safeParse({ ...validBase, occurredAt: future });
    expect(result.success).toBe(false);
  });

  test('tự cắt khoảng trắng thừa ở note và chặn note dài quá 200 ký tự', () => {
    const trimmed = activitySchema.parse({ ...validBase, note: '  Vươn vai giữa giờ  ' });
    expect(trimmed.note).toBe('Vươn vai giữa giờ');

    const tooLong = 'a'.repeat(201);
    expect(activitySchema.safeParse({ ...validBase, note: tooLong }).success).toBe(false);
  });
});

describe('formatMinutes', () => {
  test('định dạng đúng phút và giờ', () => {
    expect(formatMinutes(0)).toBe('0 phút');
    expect(formatMinutes(45)).toBe('45 phút');
    expect(formatMinutes(60)).toBe('1 giờ');
    expect(formatMinutes(90)).toBe('1 giờ 30 phút');
  });
});
