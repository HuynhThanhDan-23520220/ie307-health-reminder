import { beginRest, finishPayload, finishWork, freezeRest, newSession, readSession, resumeWork } from '../src/features/focus-session/focusTimer';
import { focusSessionSchema } from '../src/features/focus-session/focusSessionSchema';
import { focusSessionRepo } from '../src/features/focus-session/focusSessionRepo';
import { supabase } from '../src/services/supabase';

jest.mock('../src/services/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('expo-crypto', () => { let n = 0; return { randomUUID: () => `req-${++n}` }; });
const start = new Date('2026-12-23T08:00:00+07:00').getTime();
const minute = 60_000;

test('cộng dồn phiên qua nhiều lượt nghỉ và không cộng phút chờ vào thời gian vận động', () => {
  const work = newSession(start, 45, 5);
  const rest = beginRest(work, start + 45 * minute);
  const pending = freezeRest(rest, rest.end, 5);
  expect(pending.requestId).not.toBe(work.sessionRequestId);
  const resumed = resumeWork(pending, start + 60 * minute);
  const end = finishWork(resumed, start + 85 * minute);
  const payload = finishPayload(end);
  expect(payload).toMatchObject({ work_duration_seconds: 4200, break_duration_seconds: 900, break_count: 1, request_id: work.sessionRequestId });
  expect(focusSessionSchema.safeParse(payload).success).toBe(true);
  expect(readSession(JSON.stringify(end)).session).toMatchObject({ kind: 'finish', sessionRequestId: work.sessionRequestId });
});

test('nghỉ ngắn dưới phút vẫn tính số giây nghỉ và số lượt, giữ cấu hình profile của phiên', () => {
  const first = newSession(start, 25, 10);
  const rest = beginRest(first, start + minute);
  expect(rest.end - rest.restStart).toBe(10 * minute);
  const resumed = resumeWork(rest, rest.restStart + 30_000);
  expect(resumed.breakMs).toBe(30_000);
  expect(resumed.breakCount).toBe(1);
  expect(resumed.workMs).toBe(60_000);
  expect(resumed.focusMinutes).toBe(25);
  expect(resumed.breakMinutes).toBe(10);
});

test('khôi phục trạng thái cũ không bịa lại thời gian trước đoạn hiện tại', () => {
  const migrated = readSession(JSON.stringify({ kind: 'rest', end: start + 5 * minute, requestId: 'old-rest' }));
  expect(migrated.migrated).toBe(true);
  expect(migrated.session).toMatchObject({ startedAt: start, restStart: start, workMs: 0, requestId: 'old-rest' });
});

test('lưu trùng request_id phải đối chiếu dữ liệu đã chốt', async () => {
  const payload = finishPayload(finishWork(newSession(start), start + 10 * minute));
  const insert = jest.fn().mockResolvedValue({ error: { code: '23505' } });
  const maybeSingle = jest.fn().mockResolvedValueOnce({ data: payload, error: null }).mockResolvedValueOnce({ data: { ...payload, work_duration_seconds: 100 }, error: null });
  jest.mocked(supabase.from).mockReturnValue({ insert, select: () => ({ eq: () => ({ maybeSingle }) }) } as unknown as ReturnType<typeof supabase.from>);
  await expect(focusSessionRepo.create(payload)).resolves.toBeUndefined();
  await expect(focusSessionRepo.create(payload)).rejects.toThrow('Mã phiên');
  expect(insert.mock.calls[0][0]).toEqual(insert.mock.calls[1][0]);
});
