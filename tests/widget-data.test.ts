import dayjs from 'dayjs';
import { loadWidgetSnapshot } from '../src/features/widget/widget-data';
import { supabase } from '../src/services/supabase';

jest.mock('../src/services/supabase', () => ({ supabase: { from: jest.fn() } }));
beforeEach(() => jest.clearAllMocks());

type Page = { data: unknown[] | null; count?: number | null; error?: unknown };
type Setup = {
  profile?: { data: unknown; error?: unknown };
  goal?: { data: unknown; error?: unknown };
  activityPages?: Page[];
  waterPages?: Page[];
};

const NOW = new Date('2026-12-23T01:00:00Z'); // 08:00 ngày 23/12 giờ Việt Nam

function mockTables(setup: Setup) {
  const calls: Record<string, { gte?: string; lt?: string; ranges: [number, number][] }> = {
    activities: { ranges: [] },
    water_logs: { ranges: [] },
  };
  const pageQueue = { activities: [...(setup.activityPages ?? [])], water_logs: [...(setup.waterPages ?? [])] };

  jest.mocked(supabase.from).mockImplementation(((table: string) => {
    if (table === 'profiles' || table === 'goals') {
      const result = table === 'profiles'
        ? setup.profile ?? { data: { time_zone: 'Asia/Ho_Chi_Minh' } }
        : setup.goal ?? { data: null };
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ error: null, ...result }) }) }) };
    }
    const name = table as 'activities' | 'water_logs';
    const range = jest.fn(async (from: number, to: number) => {
      calls[name].ranges.push([from, to]);
      const page = pageQueue[name].shift() ?? { data: [], count: 0 };
      return { error: null, count: null, ...page };
    });
    const ordered = { order: () => ({ range }) };
    return {
      select: () => ({
        gte: (_column: string, gte: string) => {
          calls[name].gte = gte;
          return { lt: (_c: string, lt: string) => { calls[name].lt = lt; return { order: () => ordered }; } };
        },
      }),
    };
  }) as unknown as typeof supabase.from);
  return calls;
}

test('cộng phút vận động, ml nước trong ngày theo múi giờ hồ sơ và đọc hai mục tiêu', async () => {
  const calls = mockTables({
    goal: { data: { daily_target_minutes: 30, daily_water_target_ml: 2000 } },
    activityPages: [{ data: [{ duration_minutes: 10 }, { duration_minutes: 15 }], count: 2 }],
    waterPages: [{ data: [{ amount_ml: 250 }, { amount_ml: 500 }, { amount_ml: 500 }], count: 3 }],
  });

  const snapshot = await loadWidgetSnapshot('user-1', NOW);

  expect(snapshot).toEqual({
    userId: 'user-1',
    dateKey: '2026-12-23',
    validUntil: new Date('2026-12-23T17:00:00Z').getTime(),
    activityMinutes: 25,
    activityGoal: 30,
    waterMl: 1250,
    waterGoal: 2000,
    updatedAt: NOW.getTime(),
  });
  // Ngày 23/12 giờ Việt Nam = 22/12 17:00 UTC đến 23/12 17:00 UTC, áp dụng cho cả hai bảng.
  for (const table of ['activities', 'water_logs']) {
    expect(calls[table].gte).toBe('2026-12-22T17:00:00.000Z');
    expect(calls[table].lt).toBe('2026-12-23T17:00:00.000Z');
  }
});

test('chưa có dòng mục tiêu, mục tiêu bằng 0 hoặc không phải số nguyên thì coi là chưa đặt', async () => {
  mockTables({ goal: { data: null } });
  expect(await loadWidgetSnapshot('u', NOW)).toMatchObject({
    activityMinutes: 0, activityGoal: null, waterMl: 0, waterGoal: null,
  });

  mockTables({ goal: { data: { daily_target_minutes: 0, daily_water_target_ml: 1.5 } } });
  expect(await loadWidgetSnapshot('u', NOW)).toMatchObject({ activityGoal: null, waterGoal: null });
});

test('đọc đủ nhiều trang khi có trên 500 lượt vận động trong ngày', async () => {
  const page = (n: number) => Array.from({ length: n }, () => ({ duration_minutes: 1 }));
  const calls = mockTables({ activityPages: [{ data: page(500), count: 600 }, { data: page(100), count: 600 }] });

  expect((await loadWidgetSnapshot('u', NOW)).activityMinutes).toBe(600);
  expect(calls.activities.ranges).toEqual([[0, 499], [500, 999]]);
});

test('hồ sơ không có múi giờ thì tính ngày theo giờ của điện thoại', async () => {
  mockTables({ profile: { data: { time_zone: null } } });
  const snapshot = await loadWidgetSnapshot('u', NOW);
  expect(snapshot.dateKey).toBe(dayjs(NOW).format('YYYY-MM-DD'));
  expect(snapshot.validUntil).toBe(dayjs(NOW).add(1, 'day').startOf('day').valueOf());
});

test('lỗi khi đọc mục tiêu hoặc nhật ký thì báo lỗi, không trả số liệu sai', async () => {
  mockTables({ goal: { data: null, error: { message: 'offline' } } });
  await expect(loadWidgetSnapshot('u', NOW)).rejects.toEqual({ message: 'offline' });

  mockTables({ activityPages: [{ data: null, error: { message: 'offline' } }] });
  await expect(loadWidgetSnapshot('u', NOW)).rejects.toEqual({ message: 'offline' });
});
