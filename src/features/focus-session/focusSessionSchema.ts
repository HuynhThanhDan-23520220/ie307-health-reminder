import { z } from 'zod';

const seconds = z.number().int().min(0).max(2147483647);
export const focusSessionSchema = z.object({
  started_at: z.string().datetime({ offset: true }),
  ended_at: z.string().datetime({ offset: true }),
  work_duration_seconds: seconds,
  break_duration_seconds: seconds,
  break_count: seconds,
  request_id: z.string().min(1),
}).refine(row => {
  const elapsed = Date.parse(row.ended_at) - Date.parse(row.started_at);
  return elapsed >= 0 && (row.work_duration_seconds + row.break_duration_seconds) * 1000 <= elapsed;
}, 'Thời gian phiên không hợp lệ.');

export type FocusPayload = z.infer<typeof focusSessionSchema>;

export function durationLabel(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor(seconds % 3600 / 60);
  const s = seconds % 60;
  return [h ? `${h} giờ` : '', m ? `${m} phút` : '', s || (!h && !m) ? `${s} giây` : ''].filter(Boolean).join(' ');
}
