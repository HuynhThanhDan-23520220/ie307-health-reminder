import { supabase } from '../../services/supabase';
import { requestWidgetRefresh } from '../widget/widget-sync';
import { toGoalTargets, type GoalTargets, type GoalsFormValues } from './goalsSchema';

const GOAL_COLUMNS = 'user_id,daily_target_minutes,daily_water_target_ml,created_at,updated_at';

export type Goal = GoalTargets & {
  user_id: string;
  created_at: string;
  updated_at: string;
};

export class GoalConflictError extends Error {
  constructor() {
    super('Mục tiêu đã được tạo từ nơi khác. Hãy tải lại trước khi chỉnh sửa.');
    this.name = 'GoalConflictError';
  }
}

function getGoal(data: Goal[] | null, userId: string, allowEmpty: boolean): Goal | null {
  if (data?.length === 0 && allowEmpty) return null;
  if (data?.length !== 1 || data[0].user_id !== userId) throw new Error('Không xác nhận được mục tiêu của tài khoản.');
  const row = data[0];
  if (row.daily_target_minutes !== null && !Number.isInteger(row.daily_target_minutes)) throw new Error('Mục tiêu vận động không hợp lệ.');
  if (row.daily_water_target_ml !== null && !Number.isInteger(row.daily_water_target_ml)) throw new Error('Mục tiêu nước uống không hợp lệ.');
  return row;
}

export async function readGoals(userId: string): Promise<Goal | null> {
  const { data, error } = await supabase.from('goals').select(GOAL_COLUMNS).eq('user_id', userId);
  if (error) throw error;
  return getGoal(data, userId, true);
}

// Không dùng upsert: quyền INSERT theo cột không cho app gửi user_id.
// Khi chưa có dòng, DB tự điền UID từ auth.uid(); nếu đã có, UPDATE theo UID.
export async function saveGoals(userId: string, values: GoalsFormValues, existing: boolean): Promise<Goal> {
  const payload = toGoalTargets(values);
  const { data, error } = existing
    ? await supabase.from('goals').update(payload).eq('user_id', userId).select(GOAL_COLUMNS)
    : await supabase.from('goals').insert(payload).select(GOAL_COLUMNS);

  if (error) {
    if (!existing && error.code === '23505') throw new GoalConflictError();
    throw error;
  }

  const goal = getGoal(data, userId, false);
  if (!goal) throw new Error('Không nhận được mục tiêu vừa lưu.');
  // Mục tiêu đổi thì phần trăm trên widget cũng đổi.
  void requestWidgetRefresh();
  return goal;
}

/** Cập nhật riêng mục tiêu nước mà vẫn giữ nguyên mục tiêu vận động hiện có. */
export async function saveWaterTarget(userId: string, targetMl: number | null): Promise<Goal> {
  const current = await readGoals(userId);
  return saveGoals(userId, {
    daily_target_minutes: current?.daily_target_minutes?.toString() ?? '',
    daily_water_target_ml: targetMl?.toString() ?? '',
  }, current !== null);
}
