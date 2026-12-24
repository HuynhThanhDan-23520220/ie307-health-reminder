import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { LayoutProvider } from '../src/theme';
import { WaterForm } from '../src/features/water-log/WaterForm';
import { parseWaterDate, waterSchema } from '../src/features/water-log/waterSchema';
import { readWaterDay, waterDayRange, waterRepo } from '../src/features/water-log/waterRepo';
import { supabase } from '../src/services/supabase';

jest.mock('../src/services/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'water-request-id' }));
beforeEach(() => jest.clearAllMocks());

test('kiểm tra lượng nước, ngày hợp lệ và khoảng ngày theo múi giờ hồ sơ', () => {
  expect(waterSchema.safeParse({ amountMl: 0, occurredAt: new Date() }).success).toBe(false);
  expect(waterSchema.safeParse({ amountMl: 0.5, occurredAt: new Date() }).success).toBe(false);
  expect(parseWaterDate('2026-02-30', '10:00')).toBeNull();
  const range = waterDayRange('Asia/Ho_Chi_Minh', new Date('2026-12-23T01:00:00Z'));
  expect(range.start.toISOString()).toBe('2026-12-22T17:00:00.000Z');
  expect(range.end.toISOString()).toBe('2026-12-23T17:00:00.000Z');
});

test.each([100, 200, 300, 250])('ghi %i ml và retry giữ nguyên mã yêu cầu lẫn thời điểm', async amount => {
  const insert = jest.fn().mockResolvedValueOnce({ error: { message: 'offline' } }).mockResolvedValueOnce({ error: null });
  jest.mocked(supabase.from).mockReturnValue({ insert } as unknown as ReturnType<typeof supabase.from>);
  const onSaved = jest.fn();
  await render(<LayoutProvider><WaterForm compact onSaved={onSaved}/></LayoutProvider>);
  if (amount === 250) {
    await fireEvent.changeText(screen.getByLabelText('Lượng nước (ml)'), '250');
    await fireEvent.press(screen.getByRole('button', { name: 'Lưu nước uống' }));
  } else {
    await fireEvent.press(screen.getByRole('button', { name: `+${amount} ml` }));
  }
  await screen.findByText(/Chưa xác nhận được/);
  expect(onSaved).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Thử lưu nước lại' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(insert.mock.calls[0][0]).toMatchObject({ amount_ml: amount, source: 'manual', request_id: 'water-request-id' });
  expect(insert.mock.calls[1][0]).toEqual(insert.mock.calls[0][0]);
});

test('xác minh nội dung nếu request_id trùng', async () => {
  const at = new Date('2026-01-01T08:00:00Z');
  const insert = jest.fn().mockResolvedValue({ error: { code: '23505' } });
  const maybeSingle = jest.fn().mockResolvedValueOnce({ data: { amount_ml: 250, occurred_at: at.toISOString(), source: 'manual' }, error: null }).mockResolvedValueOnce({ data: { amount_ml: 500, occurred_at: at.toISOString(), source: 'manual' }, error: null });
  jest.mocked(supabase.from).mockReturnValue({ insert, select: () => ({ eq: () => ({ maybeSingle }) }) } as unknown as ReturnType<typeof supabase.from>);
  await expect(waterRepo.create({ amountMl: 250, occurredAt: at }, 'req')).resolves.toBeUndefined();
  await expect(waterRepo.create({ amountMl: 250, occurredAt: at }, 'req')).rejects.toThrow('Mã yêu cầu');
});

test('thống kê lượng nước và lấy mục tiêu từ goals, không ghi vào goals', async () => {
  const rows = [{ id: '1', amount_ml: 250 }, { id: '2', amount_ml: 150 }];
  const range = jest.fn().mockResolvedValue({ data: rows, count: 2, error: null });
  jest.mocked(supabase.from).mockImplementation(table => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === 'profiles' ? { time_zone: 'Asia/Ho_Chi_Minh' } : { daily_water_target_ml: 1500 }, error: null }) }), gte: () => ({ lt: () => ({ order: () => ({ order: () => ({ range }) }) }) }) }),
  } as unknown as ReturnType<typeof supabase.from>));
  expect(await readWaterDay('u')).toMatchObject({ total: 400, target: 1500 });
});

test('sửa và xóa chỉ gửi các trường nghiệp vụ được phép', async () => {
  const select = jest.fn().mockResolvedValue({ data: [{ id: 'w' }], error: null });
  const update = jest.fn(() => ({ eq: () => ({ select }) }));
  const remove = jest.fn(() => ({ eq: () => ({ select }) }));
  jest.mocked(supabase.from).mockReturnValue({ update, delete: remove } as unknown as ReturnType<typeof supabase.from>);
  const at = new Date('2026-01-01T08:00:00Z');
  await waterRepo.update('w', { amountMl: 300, occurredAt: at });
  expect(update).toHaveBeenCalledWith({ amount_ml: 300, occurred_at: at.toISOString() });
  await waterRepo.remove('w');
  expect(remove).toHaveBeenCalledTimes(1);
});
