import { fireEvent, render, screen } from '@testing-library/react-native';
import { GoalsCard } from '../src/features/goals/GoalsCard';
import { GoalConflictError, readGoals, saveGoals } from '../src/features/goals/goals.service';
import { goalsFormSchema, toGoalTargets } from '../src/features/goals/goalsSchema';
import { supabase } from '../src/services/supabase';
import { LayoutProvider } from '../src/theme';

jest.mock('../src/services/supabase', () => ({ supabase: { from: jest.fn() } }));

const userId = 'goal-user';
const row = { user_id: userId, daily_target_minutes: null, daily_water_target_ml: 1500, created_at: '', updated_at: '' };

beforeEach(() => { jest.clearAllMocks(); });

test('mục tiêu độc lập, NULL nếu bỏ trống; từ chối số không hợp lệ', () => {
  expect(toGoalTargets({ daily_target_minutes: '', daily_water_target_ml: '1500' })).toEqual({ daily_target_minutes: null, daily_water_target_ml: 1500 });
  expect(toGoalTargets({ daily_target_minutes: '30', daily_water_target_ml: '' })).toEqual({ daily_target_minutes: 30, daily_water_target_ml: null });
  for (const daily_target_minutes of ['0', '-1', '1441', '1.5', '1e2']) {
    expect(goalsFormSchema.safeParse({ daily_target_minutes, daily_water_target_ml: '' }).success).toBe(false);
  }
  expect(goalsFormSchema.safeParse({ daily_target_minutes: '', daily_water_target_ml: '2147483648' }).success).toBe(false);
});

test('đọc trả null khi không có dòng nhưng lỗi truy vấn phải được báo', async () => {
  const eq = jest.fn().mockResolvedValueOnce({ data: [], error: null }).mockResolvedValueOnce({ data: null, error: new Error('network') });
  jest.mocked(supabase.from).mockReturnValue({ select: jest.fn(() => ({ eq })) } as never);
  expect(await readGoals(userId)).toBeNull();
  await expect(readGoals(userId)).rejects.toThrow('network');
  expect(eq).toHaveBeenCalledWith('user_id', userId);
});

test('tạo mục tiêu nước lần đầu, cập nhật sau đó và bỏ mục tiêu nước bằng NULL', async () => {
  const select = jest.fn(() => ({ eq: jest.fn().mockResolvedValue({ data: [], error: null }) }));
  const insert = jest.fn(() => ({ select: jest.fn().mockResolvedValue({ data: [row], error: null }) }));
  const updateEq = jest.fn(() => ({ select: jest.fn().mockResolvedValue({ data: [{ ...row, daily_target_minutes: 30, daily_water_target_ml: null }], error: null }) }));
  const update = jest.fn(() => ({ eq: updateEq }));
  jest.mocked(supabase.from).mockReturnValue({ select, insert, update } as never);
  await render(<LayoutProvider><GoalsCard userId={userId} /></LayoutProvider>);
  await fireEvent.press(await screen.findByRole('button', { name: 'Thiết lập mục tiêu' }));
  await fireEvent.changeText(screen.getByLabelText('Mục tiêu nước uống (ml/ngày)'), '0');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu mục tiêu' }));
  expect(await screen.findByText('Nhập số ml nguyên dương hợp lệ hoặc để trống.')).toBeOnTheScreen();
  expect(insert).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Mục tiêu nước uống (ml/ngày)'), '1500');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu mục tiêu' }));
  expect(await screen.findByText('Đã lưu mục tiêu thành công.')).toBeOnTheScreen();
  expect(insert).toHaveBeenCalledWith({ daily_target_minutes: null, daily_water_target_ml: 1500 });
  await fireEvent.press(screen.getByRole('button', { name: 'Chỉnh sửa mục tiêu' }));
  expect(screen.getByLabelText('Mục tiêu nước uống (ml/ngày)').props.value).toBe('1500');
  await fireEvent.changeText(screen.getByLabelText('Mục tiêu vận động (phút/ngày)'), '30');
  await fireEvent.changeText(screen.getByLabelText('Mục tiêu nước uống (ml/ngày)'), '');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu mục tiêu' }));
  expect(await screen.findByText('30 phút/ngày')).toBeOnTheScreen();
  expect(update).toHaveBeenCalledWith({ daily_target_minutes: 30, daily_water_target_ml: null });
  expect(updateEq).toHaveBeenCalledWith('user_id', userId);
  expect(insert).toHaveBeenCalledTimes(1);
});

test('không tự động ghi đè nếu INSERT trùng và không báo lưu nếu UPDATE không xử lý dòng nào', async () => {
  const insert = jest.fn(() => ({ select: jest.fn().mockResolvedValue({ data: null, error: { code: '23505' } }) }));
  const update = jest.fn(() => ({ eq: jest.fn(() => ({ select: jest.fn().mockResolvedValue({ data: [], error: null }) })) }));
  jest.mocked(supabase.from).mockReturnValue({ insert, update } as never);
  const values = { daily_target_minutes: '30', daily_water_target_ml: '' };
  await expect(saveGoals(userId, values, false)).rejects.toBeInstanceOf(GoalConflictError);
  expect(update).not.toHaveBeenCalled();
  await expect(saveGoals(userId, values, true)).rejects.toThrow('Không xác nhận được mục tiêu');
});
