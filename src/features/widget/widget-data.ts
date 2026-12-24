import { supabase } from '../../services/supabase';
// Không import waterRepo: waterRepo gọi widget-sync, widget-sync lại gọi file này (vòng import).
import { waterDayRange } from '../water-log/water-day';

/**
 * Dữ liệu tóm tắt "hôm nay" mà app đẩy sang Widget màn hình chính.
 * Widget không tự gọi Supabase: mọi số liệu được tính sẵn ở đây.
 */
export type WidgetSnapshot = {
  userId: string;
  /** Ngày đang thống kê (YYYY-MM-DD) theo múi giờ hồ sơ, hoặc giờ máy nếu hồ sơ không có. */
  dateKey: string;
  /** Thời điểm hết ngày (ms). Sau mốc này widget coi số liệu là của ngày cũ. */
  validUntil: number;
  activityMinutes: number;
  /** null = chưa đặt mục tiêu vận động. */
  activityGoal: number | null;
  waterMl: number;
  /** null = chưa đặt mục tiêu nước. */
  waterGoal: number | null;
  updatedAt: number;
};

const PAGE_SIZE = 500;

function positiveInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

/** Cộng một cột số của bảng trong khoảng [start, end), đọc theo trang để không bị giới hạn số dòng. */
async function sumColumn(
  table: 'activities' | 'water_logs',
  column: 'duration_minutes' | 'amount_ml',
  start: Date,
  end: Date,
): Promise<number> {
  let total = 0;
  let read = 0;
  for (;;) {
    const { data, error, count } = await supabase.from(table)
      .select(column, { count: 'exact' })
      .gte('occurred_at', start.toISOString())
      .lt('occurred_at', end.toISOString())
      .order('occurred_at', { ascending: true })
      .order('id', { ascending: true })
      .range(read, read + PAGE_SIZE - 1);
    if (error) throw error;
    if (!data?.length) break;
    read += data.length;
    for (const row of data as Record<string, unknown>[]) {
      const value = row[column];
      if (typeof value === 'number') total += value;
    }
    if (count != null ? read >= count : data.length < PAGE_SIZE) break;
  }
  return total;
}

/**
 * Đọc tổng phút vận động, tổng ml nước và hai mục tiêu của "hôm nay".
 * Dùng chung cách tính ngày với Trang chủ và Nhật ký nước để số liệu luôn khớp.
 * RLS trên Supabase chỉ trả về dữ liệu của tài khoản đang đăng nhập.
 */
export async function loadWidgetSnapshot(userId: string, now = new Date()): Promise<WidgetSnapshot> {
  const [profile, goal] = await Promise.all([
    supabase.from('profiles').select('time_zone').eq('user_id', userId).maybeSingle(),
    supabase.from('goals').select('daily_target_minutes,daily_water_target_ml').eq('user_id', userId).maybeSingle(),
  ]);
  if (profile.error) throw profile.error;
  if (goal.error) throw goal.error;

  const { start, end, dateKey } = waterDayRange(profile.data?.time_zone, now);
  const [activityMinutes, waterMl] = await Promise.all([
    sumColumn('activities', 'duration_minutes', start, end),
    sumColumn('water_logs', 'amount_ml', start, end),
  ]);

  return {
    userId,
    dateKey,
    validUntil: end.getTime(),
    activityMinutes,
    activityGoal: positiveInteger(goal.data?.daily_target_minutes),
    waterMl,
    waterGoal: positiveInteger(goal.data?.daily_water_target_ml),
    updatedAt: now.getTime(),
  };
}
