import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import ActivityForm from '../src/features/activity-log/components/ActivityForm';
import EditActivityScreen from '../src/features/activity-log/screens/EditActivityScreen';
import { activityRepo } from '../src/features/activity-log/activityRepo';
import { LayoutProvider } from '../src/theme';

jest.mock('../src/features/activity-log/activityRepo', () => ({
  activityRepo: { update: jest.fn() },
}));

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('chặn thời lượng không hợp lệ và lưu sau khi sửa dữ liệu', async () => {
  jest.useFakeTimers();
  const submit = jest.fn().mockResolvedValue(undefined);
  await render(<LayoutProvider><ActivityForm submitLabel="Lưu" onSubmit={submit} /></LayoutProvider>);
  const duration = screen.getByLabelText('Thời lượng vận động, đơn vị phút');
  await fireEvent.changeText(duration, '601');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu' }));
  expect(await screen.findByText('Tối đa 600 phút')).toBeOnTheScreen();
  expect(submit).not.toHaveBeenCalled();
  await fireEvent.changeText(duration, '20');
  await act(() => jest.advanceTimersByTimeAsync(601));
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(submit).toHaveBeenCalledWith(expect.objectContaining({ durationMinutes: 20 })));
});

test('giữ dữ liệu khi lưu lỗi và cho phép thử lại', async () => {
  jest.useFakeTimers();
  const log = jest.spyOn(console, 'log').mockImplementation(() => {});
  const submit = jest.fn().mockRejectedValueOnce(new Error('Mất kết nối')).mockResolvedValueOnce(undefined);
  await render(<LayoutProvider><ActivityForm submitLabel="Lưu" onSubmit={submit} /></LayoutProvider>);
  await fireEvent.changeText(screen.getByPlaceholderText('Ví dụ: đi bộ quanh công viên'), 'Đi bộ');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu' }));
  expect(await screen.findByText(/Chưa lưu được: Mất kết nối/)).toBeOnTheScreen();
  expect(screen.getByPlaceholderText('Ví dụ: đi bộ quanh công viên')).toHaveDisplayValue('Đi bộ');
  await act(() => jest.advanceTimersByTimeAsync(601));
  await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
  expect(submit.mock.calls[1][0]).toEqual(submit.mock.calls[0][0]);
  await waitFor(() => expect(screen.queryByText(/Chưa lưu được/)).toBeNull());
  expect(log).toHaveBeenCalled();
});

test('sửa hoạt động chỉ báo hoàn tất sau khi cập nhật thành công', async () => {
  const done = jest.fn();
  const cancel = jest.fn();
  jest.mocked(activityRepo.update).mockResolvedValue(undefined);
  await render(<LayoutProvider><EditActivityScreen
    activity={{ id: 'act-1', durationMinutes: 15, occurredAt: '2025-01-01T08:00:00.000Z', note: 'Đi bộ', activityType: 'walk', source: 'manual' }}
    onDone={done} onCancel={cancel}
  /></LayoutProvider>);
  expect(screen.getByRole('button', { name: 'Đi bộ' }).props.accessibilityState.selected).toBe(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Vươn vai' }));
  await fireEvent.changeText(screen.getByLabelText('Thời lượng vận động, đơn vị phút'), '25');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu thay đổi' }));
  await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
  expect(activityRepo.update).toHaveBeenCalledWith('act-1', expect.objectContaining({ durationMinutes: 25, activityType: 'stretch' }));
  expect(cancel).not.toHaveBeenCalled();
});

test('hủy sửa gọi onCancel mà không lưu', async () => {
  const cancel = jest.fn();
  jest.mocked(activityRepo.update).mockClear();
  await render(<LayoutProvider><EditActivityScreen
    activity={{ id: 'act-2', durationMinutes: 15, occurredAt: '2025-01-01T08:00:00.000Z', note: null, activityType: 'other', source: 'unknown' }}
    onDone={jest.fn()} onCancel={cancel}
  /></LayoutProvider>);
  await fireEvent.press(screen.getByRole('button', { name: 'Hủy' }));
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(activityRepo.update).not.toHaveBeenCalled();
});
