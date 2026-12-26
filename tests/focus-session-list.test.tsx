import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { useAuth } from '../src/features/auth/hooks/useAuth';
import { FocusSessionEditor, FocusSessionListScreen } from '../src/features/focus-session/FocusSessionListScreen';
import { focusSessionRepo, type FocusSessionRow } from '../src/features/focus-session/focusSessionRepo';
import { useFocusDay } from '../src/features/focus-session/useFocusDay';
import { LayoutProvider } from '../src/theme';

jest.mock('../src/features/auth/hooks/useAuth', () => ({ useAuth: jest.fn() }));
jest.mock('../src/features/focus-session/useFocusDay', () => ({ useFocusDay: jest.fn() }));
jest.mock('../src/features/focus-session/focusSessionRepo', () => ({
  focusSessionRepo: { remove: jest.fn(), update: jest.fn() },
}));

const session: FocusSessionRow = {
  id: 'fs-1',
  started_at: '2026-12-23T01:00:00Z',
  ended_at: '2026-12-23T02:00:00Z',
  work_duration_seconds: 1800,
  break_duration_seconds: 300,
  break_count: 1,
  request_id: 'req-1',
};

const dayEnd = new Date('2026-12-23T17:00:00Z');

const wrap = (ui: React.ReactElement) => render(<LayoutProvider>{ui}</LayoutProvider>);

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useAuth).mockReturnValue({ user: { id: 'u1' } } as never);
});

describe('FocusSessionListScreen', () => {
  test('chưa đăng nhập thì mời đăng nhập', async () => {
    jest.mocked(useAuth).mockReturnValue({ user: null } as never);
    await wrap(<FocusSessionListScreen />);
    expect(screen.getByText('Đăng nhập để xem lịch sử tập trung.')).toBeOnTheScreen();
  });

  test('hiện trạng thái lỗi và nút tải lại', async () => {
    const reload = jest.fn();
    jest.mocked(useFocusDay).mockReturnValue({ data: null, loading: false, error: 'Lỗi tải', reload });
    await wrap(<FocusSessionListScreen />);
    expect(screen.getByText('Lỗi tải')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Tải lại lịch sử tập trung' }));
    expect(reload).toHaveBeenCalled();
  });

  test('hiện trạng thái rỗng khi ngày chưa có phiên tập trung', async () => {
    jest.mocked(useFocusDay).mockReturnValue({
      data: {
        dateKey: '2026-12-23', zone: 'Asia/Ho_Chi_Minh', end: dayEnd,
        items: [], workSeconds: 0, breakSeconds: 0, breakCount: 0,
      },
      loading: false,
      error: '',
      reload: jest.fn(),
    });
    await wrap(<FocusSessionListScreen />);
    expect(screen.getByText('Chưa có phiên tập trung đã hoàn thành trong ngày này.')).toBeOnTheScreen();
  });

  test('hiện danh sách, gọi sửa và xác nhận xóa thành công', async () => {
    const onEdit = jest.fn();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.mocked(focusSessionRepo.remove).mockResolvedValueOnce(undefined);
    jest.mocked(useFocusDay).mockReturnValue({
      data: {
        dateKey: '2026-12-23', zone: 'Asia/Ho_Chi_Minh', end: dayEnd,
        items: [session], workSeconds: 1800, breakSeconds: 300, breakCount: 1,
      },
      loading: false,
      error: '',
      reload: jest.fn(),
    });
    await wrap(<FocusSessionListScreen onEdit={onEdit} />);
    expect(screen.getByText('1 lượt nghỉ')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Sửa' }));
    expect(onEdit).toHaveBeenCalledWith(session);

    await fireEvent.press(screen.getByRole('button', { name: 'Xóa' }));
    const confirmDelete = alert.mock.calls[0][2]?.find(b => b.text === 'Xóa');
    await act(async () => { await confirmDelete?.onPress?.(); });
    expect(focusSessionRepo.remove).toHaveBeenCalledWith('fs-1');
    expect(screen.getByText('Chưa có phiên tập trung đã hoàn thành trong ngày này.')).toBeOnTheScreen();
  });

  test('hiện lỗi khi xóa phiên tập trung thất bại', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.mocked(focusSessionRepo.remove).mockRejectedValueOnce(new Error('offline'));
    jest.mocked(useFocusDay).mockReturnValue({
      data: {
        dateKey: '2026-12-23', zone: 'Asia/Ho_Chi_Minh', end: dayEnd,
        items: [session], workSeconds: 1800, breakSeconds: 300, breakCount: 1,
      },
      loading: false,
      error: '',
      reload: jest.fn(),
    });
    await wrap(<FocusSessionListScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Xóa' }));
    const confirmDelete = alert.mock.calls[0][2]?.find(b => b.text === 'Xóa');
    await act(async () => { await confirmDelete?.onPress?.(); });
    expect(await screen.findByText('Không xóa được phiên tập trung.')).toBeOnTheScreen();
  });
});

describe('FocusSessionEditor', () => {
  test('báo lỗi khi nhập số không hợp lệ', async () => {
    const onSaved = jest.fn();
    await wrap(<FocusSessionEditor session={session} zone="Asia/Ho_Chi_Minh" onCancel={jest.fn()} onSaved={onSaved} />);
    await fireEvent.changeText(screen.getByLabelText('Tổng thời gian tập trung, giây'), '-1');
    await fireEvent.press(screen.getByRole('button', { name: 'Lưu sửa' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nhập số giây và số lượt nghỉ là số nguyên không âm.');
    expect(focusSessionRepo.update).not.toHaveBeenCalled();
  });

  test('lưu sửa thành công gọi onSaved', async () => {
    const onSaved = jest.fn();
    jest.mocked(focusSessionRepo.update).mockResolvedValueOnce(undefined);
    await wrap(<FocusSessionEditor session={session} zone="Asia/Ho_Chi_Minh" onCancel={jest.fn()} onSaved={onSaved} />);
    await fireEvent.changeText(screen.getByLabelText('Tổng thời gian tập trung, giây'), '2000');
    await fireEvent.press(screen.getByRole('button', { name: 'Lưu sửa' }));
    expect(focusSessionRepo.update).toHaveBeenCalledWith('fs-1', {
      work_duration_seconds: 2000,
      break_duration_seconds: 300,
      break_count: 1,
    }, 3600);
    expect(onSaved).toHaveBeenCalledWith({
      work_duration_seconds: 2000,
      break_duration_seconds: 300,
      break_count: 1,
    });
  });

  test('hiện lỗi nếu API cập nhật thất bại', async () => {
    jest.mocked(focusSessionRepo.update).mockRejectedValueOnce(new Error('Không thể cập nhật'));
    await wrap(<FocusSessionEditor session={session} zone="Asia/Ho_Chi_Minh" onCancel={jest.fn()} onSaved={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Lưu sửa' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Không thể cập nhật');
  });
});
