import dayjs from 'dayjs';
import { supabase } from '../../services/supabase';
import { dashboardDay } from '../dashboard/dashboard.metrics';
import { waterSchema, waterSourceSchema, type WaterInput, type WaterSource } from './waterSchema';

export type WaterLog = { id: string; amount_ml: number; occurred_at: string; source: WaterSource };
const columns = 'id,amount_ml,occurred_at,source';

export function waterDayRange(zone?: string | null, now = new Date(), offset = 0) {
  const day = dashboardDay(zone, now);
  const selected = day.today.add(offset, 'day');
  const dateKey = selected.format('YYYY-MM-DD');
  const start = day.zone ? dayjs.tz(`${dateKey} 00:00:00`, day.zone).toDate() : selected.startOf('day').toDate();
  const end = day.zone ? dayjs.tz(`${selected.add(1, 'day').format('YYYY-MM-DD')} 00:00:00`, day.zone).toDate() : selected.add(1, 'day').startOf('day').toDate();
  return { start, end, zone: day.zone, dateKey };
}

export const waterRepo = {
  async list(start: Date, end: Date): Promise<WaterLog[]> {
    const rows: WaterLog[] = [];
    const size = 500;
    for (;;) {
      const { data, error, count } = await supabase.from('water_logs').select(columns, { count: 'exact' })
        .gte('occurred_at', start.toISOString()).lt('occurred_at', end.toISOString())
        .order('occurred_at', { ascending: false }).order('id', { ascending: false }).range(rows.length, rows.length + size - 1);
      if (error) throw error;
      if (!data?.length) break;
      rows.push(...data);
      if (count != null ? rows.length >= count : data.length < size) break;
    }
    return rows;
  },
  async create(input: WaterInput, requestId: string, source: WaterSource = 'manual') {
    const values = waterSchema.parse(input);
    const payload = { amount_ml: values.amountMl, occurred_at: values.occurredAt.toISOString(), source: waterSourceSchema.parse(source), request_id: requestId };
    const { error } = await supabase.from('water_logs').insert(payload);
    if (!error) return;
    if (error.code !== '23505') throw error;
    // Chỉ coi là retry thành công khi bản ghi trước đó có đúng nội dung.
    const existing = await supabase.from('water_logs').select(columns).eq('request_id', requestId).maybeSingle();
    if (existing.error) throw existing.error;
    if (existing.data?.amount_ml !== payload.amount_ml || existing.data?.source !== payload.source ||
      new Date(existing.data?.occurred_at).getTime() !== values.occurredAt.getTime()) {
      throw new Error('Mã yêu cầu đã được dùng cho bản ghi nước khác. Hãy kiểm tra nhật ký.');
    }
  },
  async update(id: string, input: WaterInput) {
    const values = waterSchema.parse(input);
    const { data, error } = await supabase.from('water_logs').update({ amount_ml: values.amountMl, occurred_at: values.occurredAt.toISOString() }).eq('id', id).select('id');
    if (error) throw error;
    if (data?.length !== 1) throw new Error('Không tìm thấy bản ghi nước uống.');
  },
  async remove(id: string) {
    const { data, error } = await supabase.from('water_logs').delete().eq('id', id).select('id');
    if (error) throw error;
    if (data?.length !== 1) throw new Error('Không tìm thấy bản ghi nước uống.');
  },
};

export async function readWaterDay(userId: string, offset = 0) {
  const [profile, goal] = await Promise.all([
    supabase.from('profiles').select('time_zone').eq('user_id', userId).maybeSingle(),
    supabase.from('goals').select('daily_water_target_ml').eq('user_id', userId).maybeSingle(),
  ]);
  if (profile.error || goal.error) throw new Error('Không đọc được mục tiêu hoặc múi giờ.');
  const range = waterDayRange(profile.data?.time_zone, new Date(), offset);
  const items = await waterRepo.list(range.start, range.end);
  const target = goal.data?.daily_water_target_ml;
  return { items, total: items.reduce((sum, row) => sum + row.amount_ml, 0), target: Number.isInteger(target) && target > 0 ? target as number : null, ...range };
}
