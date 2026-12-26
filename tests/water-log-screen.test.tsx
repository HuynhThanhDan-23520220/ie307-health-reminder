import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { useAuth } from '../src/features/auth/hooks/useAuth';
import { saveWaterTarget } from '../src/features/goals/goals.service';
import { useWaterDay } from '../src/features/water-log/useWaterDay';
import { WaterLogScreen } from '../src/features/water-log/WaterLogScreen';
import { waterRepo, type WaterLog } from '../src/features/water-log/waterRepo';
import { LayoutProvider } from '../src/theme';

jest.mock('../src/features/auth/hooks/useAuth', () => ({ useAuth: jest.fn() }));
jest.mock('../src/features/goals/goals.service', () => ({ saveWaterTarget: jest.fn() }));
jest.mock('../src/features/water-log/useWaterDay', () => ({ useWaterDay: jest.fn() }));
jest.mock('../src/features/water-log/waterRepo', () => ({
  waterRepo: { remove: jest.fn(), create: jest.fn() },
}));

const items: WaterLog[] = [
  { id: 'w-1', amount_ml: 250, occurred_at: '2026-12-23T01:00:00Z', source: 'notification' },
  { id: 'w-2', amount_ml: 500, occurred_at: '2026-12-23T03:00:00Z', source: 'manual' },
];

const dayStart = new Date('2026-12-22T17:00:00Z');
const dayEnd = new Date('2026-12-23T17:00:00Z');

const wrap = (ui: React.ReactElement) => render(<LayoutProvider>{ui}</LayoutProvider>);

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useAuth).mockReturnValue({ user: { id: 'u1' } } as never);
});

describe('WaterLogScreen (lịch sử)', () => {
  test('hiện danh sách, nguồn ghi và xác nhận xóa bản ghi', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.mocked(waterRepo.remove).mockResolvedValueOnce(undefined);
    jest.mocked(useWaterDay).mockReturnValue({
      data: { start: dayStart, end: dayEnd, dateKey: '2026-12-23', zone: 'Asia/Ho_Chi_Minh', items, total: 750, target: 2000 },
      loading: false,
      error: '',
      reload: jest.fn(),
    });
    await wrap(<WaterLogScreen historyOnly />);
    expect(screen.getByText('Nguồn: Thông báo')).toBeOnTheScreen();
    expect(screen.getByText('Nguồn: Ghi thủ công')).toBeOnTheScreen();
    expect(screen.getByText('750 / 2000 ml')).toBeOnTheScreen();

    await fireEvent.press(screen.getAllByRole('button', { name: 'Xóa' })[0]);
    const confirmDelete = alert.mock.calls[0][2]?.find(b => b.text === 'Xóa');
    await act(async () => { await confirmDelete?.onPress?.(); });
    expect(waterRepo.remove).toHaveBeenCalledWith('w-1');
    expect(screen.getByText('500 / 2000 ml')).toBeOnTheScreen();
  });

  test('hiện lỗi khi xóa bản ghi thất bại và khi tải lịch sử trống', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.mocked(waterRepo.remove).mockRejectedValueOnce(new Error('offline'));
    jest.mocked(useWaterDay).mockReturnValue({
      data: { start: dayStart, end: dayEnd, dateKey: '2026-12-23', zone: 'Asia/Ho_Chi_Minh', items: [items[0]], total: 250, target: null },
      loading: false,
      error: '',
      reload: jest.fn(),
    });
    await wrap(<WaterLogScreen historyOnly />);
    await fireEvent.press(screen.getByRole('button', { name: 'Xóa' }));
    const confirmDelete = alert.mock.calls[0][2]?.find(b => b.text === 'Xóa');
    await act(async () => { await confirmDelete?.onPress?.(); });
    expect(await screen.findByText('Không xóa được bản ghi nước uống.')).toBeOnTheScreen();
  });

  test('hiện trạng thái rỗng khi ngày chưa ghi nước', async () => {
    jest.mocked(useWaterDay).mockReturnValue({
      data: { start: dayStart, end: dayEnd, dateKey: '2026-12-23', zone: 'Asia/Ho_Chi_Minh', items: [], total: 0, target: 2000 },
      loading: false,
      error: '',
      reload: jest.fn(),
    });
    await wrap(<WaterLogScreen historyOnly />);
    expect(screen.getByText('Chưa ghi nước uống trong ngày này.')).toBeOnTheScreen();
  });
});

describe('WaterLogScreen (mục tiêu nước)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test('kiểm tra dữ liệu sai, lưu mục tiêu thành công và hủy', async () => {
    const reload = jest.fn();
    const onDirty = jest.fn();
    jest.mocked(saveWaterTarget).mockResolvedValueOnce({
      user_id: 'u1',
      daily_target_minutes: 30,
      daily_water_target_ml: 2500,
      created_at: '',
      updated_at: '',
    });
    jest.mocked(useWaterDay).mockReturnValue({
      data: { start: dayStart, end: dayEnd, dateKey: '2026-12-23', zone: 'Asia/Ho_Chi_Minh', items: [], total: 0, target: 2000 },
      loading: false,
      error: '',
      reload,
    });
    await wrap(<WaterLogScreen onFormDirtyChange={onDirty} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Sửa mục tiêu ml/ngày' }));
    expect(onDirty).toHaveBeenCalledWith('target', true);

    const input = screen.getByLabelText('Mục tiêu nước uống mỗi ngày, ml');
    await fireEvent.changeText(input, '0');
    await fireEvent.press(screen.getByRole('button', { name: 'Lưu mục tiêu' }));
    expect(await screen.findByText('Nhập mục tiêu là số ml nguyên dương hợp lệ.')).toBeOnTheScreen();

    await act(() => jest.advanceTimersByTimeAsync(601));
    await fireEvent.changeText(input, '2500');
    await fireEvent.press(screen.getByRole('button', { name: 'Lưu mục tiêu' }));
    expect(saveWaterTarget).toHaveBeenCalledWith('u1', 2500);
    expect(await screen.findByText('Đã lưu mục tiêu nước uống.')).toBeOnTheScreen();
    expect(reload).toHaveBeenCalled();

    await act(() => jest.advanceTimersByTimeAsync(601));
    await fireEvent.press(screen.getByRole('button', { name: 'Sửa mục tiêu ml/ngày' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Hủy' }));
    expect(onDirty).toHaveBeenCalledWith('target', false);
  });

  test('báo lỗi khi lưu mục tiêu thất bại', async () => {
    jest.mocked(saveWaterTarget).mockRejectedValueOnce(new Error('offline'));
    jest.mocked(useWaterDay).mockReturnValue({
      data: { start: dayStart, end: dayEnd, dateKey: '2026-12-23', zone: 'Asia/Ho_Chi_Minh', items: [], total: 0, target: null },
      loading: false,
      error: '',
      reload: jest.fn(),
    });
    await wrap(<WaterLogScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Đặt mục tiêu ml/ngày' }));
    await fireEvent.changeText(screen.getByLabelText('Mục tiêu nước uống mỗi ngày, ml'), '1800');
    await fireEvent.press(screen.getByRole('button', { name: 'Lưu mục tiêu' }));
    expect(await screen.findByText('Không lưu được mục tiêu nước uống. Hãy thử lại.')).toBeOnTheScreen();
  });
});
