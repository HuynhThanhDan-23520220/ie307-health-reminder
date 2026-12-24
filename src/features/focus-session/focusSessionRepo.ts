import dayjs from 'dayjs';
import { z } from 'zod';
import { supabase } from '../../services/supabase';
import { dashboardDay } from '../dashboard/dashboard.metrics';
import { focusSessionSchema, type FocusPayload } from './focusSessionSchema';

export type FocusSessionRow = FocusPayload & { id: string };
const columns = 'id,started_at,ended_at,work_duration_seconds,break_duration_seconds,break_count,request_id';
const focusUpdateSchema = z.object({
  work_duration_seconds: z.number().int().min(0).max(2147483647),
  break_duration_seconds: z.number().int().min(0).max(2147483647),
  break_count: z.number().int().min(0).max(2147483647),
});

export const focusSessionRepo = {
  async create(input: FocusPayload) {
    const payload = focusSessionSchema.parse(input);
    const { error } = await supabase.from('focus_sessions').insert(payload);
    if (!error) return;
    if (error.code !== '23505') throw error;
    const previous = await supabase.from('focus_sessions').select(columns).eq('request_id', payload.request_id).maybeSingle();
    if (previous.error) throw previous.error;
    const row = previous.data;
    if (!row || Date.parse(row.started_at) !== Date.parse(payload.started_at) || Date.parse(row.ended_at) !== Date.parse(payload.ended_at) ||
      row.work_duration_seconds !== payload.work_duration_seconds || row.break_duration_seconds !== payload.break_duration_seconds || row.break_count !== payload.break_count) {
      throw new Error('Mã phiên đã được dùng cho dữ liệu khác.');
    }
  },
  async list(start: Date, end: Date): Promise<FocusSessionRow[]> {
    const rows: FocusSessionRow[] = [];
    const size = 500;
    for (;;) {
      const { data, error, count } = await supabase.from('focus_sessions').select(columns, { count: 'exact' })
        .gte('started_at', start.toISOString()).lt('started_at', end.toISOString())
        .order('started_at', { ascending: false }).order('id', { ascending: false }).range(rows.length, rows.length + size - 1);
      if (error) throw error;
      if (!data?.length) break;
      rows.push(...data.map(row => ({ ...focusSessionSchema.parse(row), id: row.id })));
      if (count != null ? rows.length >= count : data.length < size) break;
    }
    return rows;
  },
  async remove(id: string) {
    const { data, error } = await supabase.from('focus_sessions').delete().eq('id', id).select('id');
    if (error) throw error;
    if (data?.length !== 1) throw new Error('Không tìm thấy phiên tập trung.');
  },
  async update(id: string, input: z.input<typeof focusUpdateSchema>, elapsedSeconds: number) {
    const values = focusUpdateSchema.parse(input);
    if (!Number.isFinite(elapsedSeconds) || elapsedSeconds < 0 ||
      values.work_duration_seconds + values.break_duration_seconds > elapsedSeconds) {
      throw new Error('Tổng thời gian tập trung và nghỉ không thể dài hơn khoảng thời gian của phiên.');
    }
    const { data, error } = await supabase.from('focus_sessions').update(values).eq('id', id).select('id');
    if (error) throw error;
    if (data?.length !== 1) throw new Error('Không tìm thấy phiên tập trung để sửa.');
  },
};

export async function readFocusDay(userId: string, offset = 0) {
  const profile = await supabase.from('profiles').select('time_zone').eq('user_id', userId).maybeSingle();
  if (profile.error) throw profile.error;
  const day = dashboardDay(profile.data?.time_zone);
  const selected = day.today.add(offset, 'day');
  const dateKey = selected.format('YYYY-MM-DD');
  const start = day.zone ? dayjs.tz(`${dateKey} 00:00:00`, day.zone).toDate() : selected.startOf('day').toDate();
  const end = day.zone ? dayjs.tz(`${selected.add(1, 'day').format('YYYY-MM-DD')} 00:00:00`, day.zone).toDate() : selected.add(1, 'day').startOf('day').toDate();
  const items = await focusSessionRepo.list(start, end);
  return { items, dateKey, zone: day.zone, end, workSeconds: items.reduce((sum, item) => sum + item.work_duration_seconds, 0),
    breakSeconds: items.reduce((sum, item) => sum + item.break_duration_seconds, 0), breakCount: items.reduce((sum, item) => sum + item.break_count, 0) };
}
