import { z } from 'zod';
import { newRequestId } from '../../utils/requestId';
import type { FocusPayload } from './focusSessionSchema';

const num = z.number().nonnegative().finite();
const minutes = z.number().int().min(1).max(1440);
const base = z.object({ version: z.literal(2), startedAt: num, workMs: num, breakMs: num, breakCount: z.number().int().nonnegative(), sessionRequestId: z.string().min(1), focusMinutes: minutes, breakMinutes: minutes });
const work = base.extend({ kind: z.literal('work'), start: num });
const rest = base.extend({ kind: z.literal('rest'), restStart: num, end: num, requestId: z.string().min(1) });
const pending = base.extend({ kind: z.literal('save'), restStart: num, end: num, minutes: minutes, requestId: z.string().min(1) });
const finish = base.extend({ kind: z.literal('finish'), endedAt: num });
const stateSchema = z.discriminatedUnion('kind', [work, rest, pending, finish]);
export type Session = z.infer<typeof stateSchema>;
export type Work = z.infer<typeof work>;
export type Rest = z.infer<typeof rest>;
export type PendingSave = z.infer<typeof pending>;
export type Finish = z.infer<typeof finish>;

const elapsed = (start: number, end: number) => Math.max(0, end - start);
export function newSession(at: number, focusMinutes = 45, breakMinutes = 5): Work {
  return { version: 2, kind: 'work', startedAt: at, start: at, workMs: 0, breakMs: 0, breakCount: 0,
    sessionRequestId: newRequestId(), focusMinutes, breakMinutes };
}
export function beginRest(session: Work, at: number): Rest {
  const { start, ...base } = session;
  return { ...base, kind: 'rest', workMs: session.workMs + elapsed(start, at), restStart: at,
    end: at + session.breakMinutes * 60_000, requestId: newRequestId() };
}
export function freezeRest(session: Rest, end: number, minutes: number): PendingSave {
  return { ...session, kind: 'save', end, minutes };
}
export function resumeWork(session: Rest | PendingSave, at: number): Work {
  const { restStart, end, requestId, ...base } = session;
  // Cả thời gian chờ xác nhận hoặc chờ lưu lượt nghỉ đều chưa phải làm việc.
  const restMs = elapsed(restStart, at);
  return { ...base, kind: 'work', start: at, breakMs: base.breakMs + restMs,
    breakCount: base.breakCount + (restMs > 0 ? 1 : 0) };
}
export function finishWork(session: Work, at: number): Finish {
  const { start, ...base } = session;
  return { ...base, kind: 'finish', endedAt: at, workMs: base.workMs + elapsed(start, at) };
}
export function finishPayload(session: Finish): FocusPayload {
  return { started_at: new Date(session.startedAt).toISOString(), ended_at: new Date(session.endedAt).toISOString(),
    work_duration_seconds: Math.floor(session.workMs / 1000), break_duration_seconds: Math.floor(session.breakMs / 1000),
    break_count: session.breakCount, request_id: session.sessionRequestId };
}

// Nâng phiên đang chạy từ bản cũ: chỉ biết đoạn làm việc/nghỉ hiện tại, không suy đoán lịch sử đã mất.
export function readSession(raw: string): { session: Session | null; migrated: boolean } {
  const value = JSON.parse(raw);
  const parsed = stateSchema.safeParse(value);
  if (parsed.success) return { session: parsed.data, migrated: false };
  if (value?.version === 2) return { session: null, migrated: false };
  if (value?.kind === 'work' && Number.isFinite(value.start)) return { session: newSession(value.start), migrated: true };
  if (!Number.isFinite(value?.end) || typeof value.requestId !== 'string' || !value.requestId) return { session: null, migrated: false };
  if (value.kind === 'save' && Number.isInteger(value.minutes) && value.minutes >= 1 && value.minutes <= 5) {
    const start = value.end - value.minutes * 60_000;
    return { session: { ...newSession(start), kind: 'save', restStart: start, end: value.end, minutes: value.minutes, requestId: value.requestId }, migrated: true };
  }
  if (value.kind === undefined || value.kind === 'rest') {
    const start = value.end - 300_000;
    return { session: { ...newSession(start), kind: 'rest', restStart: start, end: value.end, requestId: value.requestId }, migrated: true };
  }
  return { session: null, migrated: false };
}
