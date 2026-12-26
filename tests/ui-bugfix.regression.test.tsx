import { journalQuery } from './journalQuery';
import { NavigationContainer } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import ReactNative, { Alert, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { enableScreens } from 'react-native-screens';
import App from '../App';
import { AppNavigator } from '../src/app/AppNavigator';
import ActivityLogScreen from '../src/features/activity-log/screens/ActivityLogScreen';
import EditActivityScreen from '../src/features/activity-log/screens/EditActivityScreen';
import { AuthProvider } from '../src/features/auth/providers/AuthProvider';
import {
  ReminderTimePicker,
  computePickerLayout,
} from '../src/features/reminders/components/ReminderTimePicker';
import { RemindersScreen } from '../src/features/reminders/screens/RemindersScreen';
import { ReminderForm } from '../src/features/reminders/components/ReminderForm';
import { supabase } from '../src/services/supabase';
import { LayoutProvider } from '../src/theme';

enableScreens(false);

test('form lịch mới gửi đủ cấu hình và xóa cột không dùng khi đổi về fixed', async () => {
  const submit = jest.fn();
  await render(<SafeAreaProvider><LayoutProvider><ReminderForm initialTime="08:00" initialDays={[1, 2]} initialOptions={{ reminder_type: 'water', schedule_type: 'interval', interval_minutes: 120, end_time: '17:00:00' }} submitLabel="Lưu cấu hình" saving={false} onSubmit={submit} /></LayoutProvider></SafeAreaProvider>);
  for (const label of ['Vận động', 'Uống nước', 'Giờ cố định', 'Theo khoảng giờ']) {
    const option = screen.getByRole('button', { name: label });
    expect(StyleSheet.flatten(option.props.style)).toMatchObject({ flex: 1, minWidth: 0, minHeight: 48 });
  }
  expect(screen.getByRole('button', { name: 'Uống nước' }).props.accessibilityState.selected).toBe(true);
  expect(screen.getByLabelText('Khoảng lặp (phút)')).toHaveDisplayValue('120');
  await fireEvent.press(screen.getByRole('button', { name: 'Giờ cố định' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu cấu hình' }));
  expect(submit).toHaveBeenCalledWith('08:00', [1, 2], { reminder_type: 'water', schedule_type: 'fixed', interval_minutes: null, end_time: null });
});

jest.mock('expo-linking', () => ({
  ...jest.requireActual('expo-linking'),
  createURL: jest.fn((path = '') => `littlesteps://${String(path).replace(/^\//, '')}`),
  getInitialURL: jest.fn(async () => null),
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
}));

jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

jest.mock('expo-crypto', () => {
  let seq = 0;
  return {
    ...jest.requireActual('expo-crypto'),
    randomUUID: () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`,
  };
});

// Đồng bộ ngầm có test riêng (reminder-sync, notification-events); tắt ở đây để log gọn.
jest.mock('../src/features/reminders/services/reminder-sync', () => ({
  ...jest.requireActual('../src/features/reminders/services/reminder-sync'),
  createAutoSync: () => async () => undefined,
}));

jest.mock('../src/services/supabase', () => ({
  supabase: {
    auth: {
      getSession: jest.fn(),
      onAuthStateChange: jest.fn(() => ({
        data: { subscription: { unsubscribe: jest.fn() } },
      })),
      signInWithPassword: jest.fn(),
      signUp: jest.fn(),
      signOut: jest.fn(),
      resetPasswordForEmail: jest.fn(),
      startAutoRefresh: jest.fn(),
      stopAutoRefresh: jest.fn(),
    },
    from: jest.fn(),
  },
}));

const testUser = {
  id: 'regression-user-1',
  email: 'tester@example.com',
  aud: 'authenticated',
  created_at: '',
  app_metadata: {},
  user_metadata: {},
};

const testSession = {
  access_token: 'access-token',
  refresh_token: 'refresh-token',
  token_type: 'bearer' as const,
  expires_in: 3600,
  user: testUser,
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(supabase.auth.getSession).mockResolvedValue({
    data: { session: null },
    error: null,
  });
  jest.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
    data: { subscription: { id: 'sub-1', callback: jest.fn(), unsubscribe: jest.fn() } },
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('TEST GROUP A – AUTHENTICATION UI (UI-01)', () => {
  test('hiển thị đầy đủ tiêu đề/nút Đăng ký, nhãn AppButton giãn đủ rộng và chuyển đổi qua lại 10 lần không lỗi', async () => {
    await render(<App />);

    expect(await screen.findByRole('button', { name: 'Tạo tài khoản' })).toBeOnTheScreen();

    for (let i = 0; i < 10; i += 1) {
      await fireEvent.press(screen.getByRole('button', { name: 'Tạo tài khoản' }));
      const registerButton = screen.getByRole('button', { name: 'Đăng ký' });
      expect(registerButton).toBeOnTheScreen();
      expect(screen.getAllByText('Đăng ký')).toHaveLength(2);

      const labelNode = within(registerButton).getByText('Đăng ký');
      expect(labelNode.props.textBreakStrategy).toBe('simple');
      expect(StyleSheet.flatten(labelNode.props.style)).toMatchObject({
        flexGrow: 1,
        flexShrink: 1,
      });

      await fireEvent.press(screen.getByRole('button', { name: 'Quay lại đăng nhập' }));
      expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeOnTheScreen();
    }
  });

  test('đăng nhập → đăng xuất → chuyển sang Đăng ký hiển thị đầy đủ "Đăng ký" và Quên mật khẩu không bị ảnh hưởng', async () => {
    jest.mocked(supabase.auth.signInWithPassword).mockImplementation(async () => {
      jest.mocked(supabase.auth.onAuthStateChange).mock.calls[0][0]('SIGNED_IN', testSession);
      return { data: { user: testUser, session: testSession }, error: null };
    });
    jest.mocked(supabase.auth.signOut).mockImplementation(async () => {
      jest.mocked(supabase.auth.onAuthStateChange).mock.calls[0][0]('SIGNED_OUT', null);
      return { error: null };
    });

    await render(<App />);

    await fireEvent.changeText(await screen.findByLabelText('Email'), 'tester@example.com');
    await fireEvent.changeText(screen.getByLabelText('Mật khẩu'), 'secret123');
    await fireEvent.press(screen.getByRole('button', { name: 'Đăng nhập' }));

    await fireEvent.press(await screen.findByRole('button', { name: /^Tài khoản, tab/ }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Đăng xuất' }));

    await fireEvent.press(await screen.findByRole('button', { name: 'Tạo tài khoản' }));
    expect(screen.getAllByText('Đăng ký')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Đăng ký' })).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Quay lại đăng nhập' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Quên mật khẩu?' }));
    expect(screen.getByText('Khôi phục mật khẩu')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Gửi mã OTP' })).toBeOnTheScreen();
  });
});

describe('TEST GROUP B – TIME PICKER (UI-02)', () => {
  test('vuốt đến biên không có momentum vẫn xác nhận được, không mất lựa chọn phút', async () => {
    jest.useFakeTimers();
    const onChange = jest.fn();
    await render(
      <LayoutProvider>
        <ReminderTimePicker value="09:35" onChange={onChange} />
      </LayoutProvider>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Chọn giờ nhắc' }));
    const hours = screen.getByLabelText('Danh sách giờ');
    await fireEvent(hours, 'scrollBeginDrag');
    await fireEvent(hours, 'scrollEndDrag', {
      nativeEvent: { contentOffset: { y: -10 }, velocity: { y: -2 } },
    });
    expect(screen.getByRole('button', { name: 'Xác nhận' })).toBeDisabled();
    await act(() => jest.advanceTimersByTimeAsync(32));
    await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận' }));
    expect(onChange).toHaveBeenCalledWith('00:35');
  });

  test('bánh xe quay vòng: kéo qua 23 → 00 và 00 → 59, chạm số ở vòng phụ, chỉ đọc mỗi số một lần', async () => {
    jest.useFakeTimers();
    const onChange = jest.fn();
    await render(<LayoutProvider><ReminderTimePicker value="23:00" onChange={onChange} /></LayoutProvider>);
    await fireEvent.press(screen.getByRole('button', { name: 'Chọn giờ nhắc' }));
    const stop = async (label: string, row: number) => {
      const list = screen.getByLabelText(label);
      await fireEvent(list, 'scrollBeginDrag', { nativeEvent: { contentOffset: { y: row * 48 } } });
      await fireEvent(list, 'momentumScrollBegin');
      await fireEvent(list, 'momentumScrollEnd', { nativeEvent: { contentOffset: { y: row * 48 } } });
      await act(() => jest.advanceTimersByTimeAsync(100));
    };
    // Giờ đang ở dòng 48 + 23 = 71; kéo tiếp 2 dòng là 01 giờ. Phút ở dòng 60; kéo ngược 1 dòng là 59.
    await stop('Danh sách giờ', 73);
    await stop('Danh sách phút', 59);
    expect(screen.getByRole('button', { name: '01 giờ' })).toBeSelected();
    expect(screen.getByRole('button', { name: '59 phút' })).toBeSelected();
    expect(screen.getAllByRole('button', { name: /^\d\d giờ$/ })).toHaveLength(24);
    expect(screen.getAllByRole('button', { name: /^\d\d phút$/ })).toHaveLength(60);
    // Chạm "02" ở vòng phụ đầu tiên cũng chọn được.
    await fireEvent.press(within(screen.getByLabelText('Danh sách giờ')).getAllByText('02', { includeHiddenElements: true })[0]);
    expect(screen.getByRole('button', { name: '02 giờ' })).toBeSelected();
    await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận' }));
    expect(onChange).toHaveBeenCalledWith('02:59');
  });

  test('không mở khi bị khóa, mở lại dùng giờ mới từ màn hình cha', async () => {
    const onChange = jest.fn();
    const picker = (value: string, disabled = false) => (
      <LayoutProvider>
        <ReminderTimePicker value={value} onChange={onChange} disabled={disabled} />
      </LayoutProvider>
    );
    const view = await render(picker('09:00', true));
    const open = () => fireEvent.press(screen.getByRole('button', { name: 'Chọn giờ nhắc' }));
    await open();
    expect(screen.queryByTestId('reminder-time-picker-modal')).toBeNull();
    await view.rerender(picker('09:00'));
    await open();
    await fireEvent.press(screen.getByRole('button', { name: '17 giờ' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Hủy' }));
    await view.rerender(picker('06:05'));
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('06:05');
  });

  function setupReminderMocks() {
    jest.mocked(supabase.auth.getSession).mockResolvedValue({
      data: { session: testSession },
      error: null,
    });
    const order = jest.fn().mockResolvedValue({ data: [], error: null });
    const selectList = jest.fn(() => ({ order }));
    const insertSelect = jest.fn().mockResolvedValue({
      data: [
        {
          id: 'rem-new-1',
          user_id: testUser.id,
          local_time: '14:00:00',
          days_of_week: [1, 2, 3, 4, 5, 6],
          enabled: true,
        },
      ],
      error: null,
    });
    const insert = jest.fn(() => ({ select: insertSelect }));

    jest.mocked(supabase.from).mockReturnValue({
      select: selectList,
      insert,
    } as unknown as ReturnType<typeof supabase.from>);

    return { insert };
  }

  async function pickTime(hour: string, minute: string) {
    await fireEvent.press(screen.getByRole('button', { name: 'Chọn giờ nhắc' }));
    await fireEvent.press(screen.getByRole('button', { name: `${hour} giờ` }));
    await fireEvent.press(screen.getByRole('button', { name: `${minute} phút` }));
    await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận' }));
  }

  test('chọn các mốc 06:05, 09:30, 00:00, 23:59, 14:00, hủy/Back giữ giờ cũ, không gọi API thừa và gửi đúng payload', async () => {
    const { insert } = setupReminderMocks();

    await render(
      <SafeAreaProvider>
        <LayoutProvider>
          <AuthProvider>
            <RemindersScreen />
          </AuthProvider>
        </LayoutProvider>
      </SafeAreaProvider>,
    );

    const trigger = await screen.findByRole('button', { name: 'Chọn giờ nhắc' });
    expect(trigger.props.accessibilityValue).toEqual({ text: '09:00' });

    // Mở picker lần đầu hiển thị đúng 09:00 đang chọn
    await fireEvent.press(trigger);
    expect(screen.getByRole('button', { name: '09 giờ' }).props.accessibilityState).toEqual({
      selected: true,
    });
    expect(screen.getByRole('button', { name: '00 phút' }).props.accessibilityState).toEqual({
      selected: true,
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Hủy' }));

    for (const [hh, mm] of [
      ['06', '05'],
      ['09', '30'],
      ['00', '00'],
      ['23', '59'],
      ['14', '00'],
    ]) {
      await pickTime(hh, mm);
      expect(screen.getByRole('button', { name: 'Chọn giờ nhắc' }).props.accessibilityValue).toEqual({
        text: `${hh}:${mm}`,
      });
    }

    // Mở lại picker hiển thị đúng 14:00 đã chọn và Hủy giữ nguyên 14:00
    await fireEvent.press(screen.getByRole('button', { name: 'Chọn giờ nhắc' }));
    expect(screen.getByRole('button', { name: '14 giờ' }).props.accessibilityState).toEqual({
      selected: true,
    });
    await fireEvent.press(screen.getByRole('button', { name: '03 giờ' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Hủy' }));
    expect(screen.getByRole('button', { name: 'Chọn giờ nhắc' }).props.accessibilityValue).toEqual({
      text: '14:00',
    });

    // Giả lập nút Back trên Android (Modal.onRequestClose) giữ nguyên 14:00
    await fireEvent.press(screen.getByRole('button', { name: 'Chọn giờ nhắc' }));
    await fireEvent.press(screen.getByRole('button', { name: '22 giờ' }));
    await fireEvent(screen.getByTestId('reminder-time-picker-modal'), 'requestClose');
    expect(screen.getByRole('button', { name: 'Chọn giờ nhắc' }).props.accessibilityValue).toEqual({
      text: '14:00',
    });

    // Chỉ mở/đóng/chọn giờ không tự động gọi createReminder
    expect(insert).not.toHaveBeenCalled();

    // Bật thêm T7 và kiểm tra payload gửi lên API
    await fireEvent.press(screen.getByRole('button', { name: 'Ngày T7' }));
    expect(screen.getByRole('button', { name: 'Ngày T7' }).props.accessibilityState).toEqual({
      selected: true,
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Lưu lịch nhắc' }));
    expect(await screen.findByText('Đã tạo lịch 14:00.')).toBeOnTheScreen();
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledWith({
      local_time: '14:00:00',
      days_of_week: [1, 2, 3, 4, 5, 6],
      reminder_type: 'activity',
      schedule_type: 'fixed',
      end_time: null,
      interval_minutes: null,
    });
  });

  test('giờ cố định trúng giờ yên lặng: báo lỗi và không gửi lên server', async () => {
    const { insert } = setupReminderMocks();
    await AsyncStorage.setItem(`littlesteps:profile-preferences:${testUser.id}`, JSON.stringify({
      quiet_hours: [{ name: 'Họp sáng', start_time: '08:30', end_time: '10:00', enabled: true }],
    }));
    await render(
      <SafeAreaProvider><LayoutProvider><AuthProvider><RemindersScreen /></AuthProvider></LayoutProvider></SafeAreaProvider>,
    );
    await screen.findByRole('button', { name: 'Chọn giờ nhắc' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Lưu lịch nhắc' })).toBeEnabled());
    await fireEvent.press(screen.getByRole('button', { name: 'Lưu lịch nhắc' }));
    expect(await screen.findByText(/09:00 nằm trong giờ yên lặng "Họp sáng"/)).toBeOnTheScreen();
    expect(insert).not.toHaveBeenCalled();
    await AsyncStorage.clear();
  });

  test('scroll giờ/phút không có momentum không bị kẹt nút Xác nhận và cập nhật đúng giờ', async () => {
    const { insert } = setupReminderMocks();

    await render(
      <SafeAreaProvider>
        <LayoutProvider>
          <AuthProvider>
            <RemindersScreen />
          </AuthProvider>
        </LayoutProvider>
      </SafeAreaProvider>,
    );

    await fireEvent.press(await screen.findByRole('button', { name: 'Chọn giờ nhắc' }));

    const hourList = screen.getByLabelText('Danh sách giờ');
    const minuteList = screen.getByLabelText('Danh sách phút');

    // Drag chậm giờ với velocity = 0
    await fireEvent(hourList, 'scrollBeginDrag');
    expect(screen.getByRole('button', { name: 'Xác nhận' }).props.accessibilityState).toMatchObject({
      disabled: true,
    });
    await fireEvent(hourList, 'scrollEndDrag', {
      nativeEvent: { contentOffset: { x: 0, y: 7 * 48 }, velocity: { x: 0, y: 0 } },
    });
    expect(screen.getByRole('button', { name: 'Xác nhận' }).props.accessibilityState).toMatchObject({
      disabled: false,
    });

    // Drag phút không gửi velocity (trường hợp không có momentum)
    await fireEvent(minuteList, 'scrollBeginDrag');
    await fireEvent(minuteList, 'scrollEndDrag', {
      nativeEvent: { contentOffset: { x: 0, y: 42 * 48 } },
    });
    expect(screen.getByRole('button', { name: 'Xác nhận' }).props.accessibilityState).toMatchObject({
      disabled: false,
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận' }));
    expect(screen.getByRole('button', { name: 'Chọn giờ nhắc' }).props.accessibilityValue).toEqual({
      text: '07:42',
    });
    expect(insert).not.toHaveBeenCalled();
  });

  test('chặn Xác nhận khi bánh xe đang momentum, xử lý cuộn đồng thời 2 cột và Hủy khi đang cuộn', async () => {
    const { insert } = setupReminderMocks();

    await render(
      <SafeAreaProvider>
        <LayoutProvider>
          <AuthProvider>
            <RemindersScreen />
          </AuthProvider>
        </LayoutProvider>
      </SafeAreaProvider>,
    );

    await fireEvent.press(await screen.findByRole('button', { name: 'Chọn giờ nhắc' }));
    const hourList = screen.getByLabelText('Danh sách giờ');
    const minuteList = screen.getByLabelText('Danh sách phút');

    // Vuốt nhanh cả hai cột -> có momentum, Xác nhận phải bị khóa ở giá trị trung gian 11:10
    await fireEvent(hourList, 'scrollBeginDrag');
    await fireEvent(hourList, 'scrollEndDrag', {
      nativeEvent: { contentOffset: { x: 0, y: 11 * 48 }, velocity: { x: 0, y: 2.5 } },
    });
    await fireEvent(hourList, 'momentumScrollBegin');

    await fireEvent(minuteList, 'scrollBeginDrag');
    await fireEvent(minuteList, 'scrollEndDrag', {
      nativeEvent: { contentOffset: { x: 0, y: 10 * 48 }, velocity: { x: 0, y: 3.1 } },
    });
    await fireEvent(minuteList, 'momentumScrollBegin');

    const confirmWhileScrolling = screen.getByRole('button', { name: 'Xác nhận' });
    expect(confirmWhileScrolling.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(confirmWhileScrolling);
    // Modal vẫn mở, chưa đổi giá trị
    expect(screen.getByText('Chọn giờ nhắc (24 giờ)')).toBeOnTheScreen();

    // Cột giờ dừng trước ở 16 -> Xác nhận vẫn khóa vì cột phút còn đang cuộn
    await fireEvent(hourList, 'momentumScrollEnd', {
      nativeEvent: { contentOffset: { x: 0, y: 16 * 48 } },
    });
    expect(screen.getByRole('button', { name: 'Xác nhận' }).props.accessibilityState).toMatchObject({
      disabled: true,
    });

    // Cột phút dừng ở 45 -> Xác nhận mở khóa và lưu 16:45
    await fireEvent(minuteList, 'momentumScrollEnd', {
      nativeEvent: { contentOffset: { x: 0, y: 45 * 48 } },
    });
    expect(screen.getByRole('button', { name: 'Xác nhận' }).props.accessibilityState).toMatchObject({
      disabled: false,
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận' }));
    expect(screen.getByRole('button', { name: 'Chọn giờ nhắc' }).props.accessibilityValue).toEqual({
      text: '16:45',
    });

    // Mở lại picker, vuốt nhanh sang 20:05 rồi bấm Hủy khi vẫn đang cuộn -> giữ 16:45
    await fireEvent.press(screen.getByRole('button', { name: 'Chọn giờ nhắc' }));
    const hourList2 = screen.getByLabelText('Danh sách giờ');
    await fireEvent(hourList2, 'scrollBeginDrag');
    await fireEvent(hourList2, 'scrollEndDrag', {
      nativeEvent: { contentOffset: { x: 0, y: 20 * 48 }, velocity: { x: 0, y: 2.0 } },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Hủy' }));
    expect(screen.getByRole('button', { name: 'Chọn giờ nhắc' }).props.accessibilityValue).toEqual({
      text: '16:45',
    });

    // Mở lại lần nữa: vẫn là 16:45, không bị giá trị trung gian hoặc callback cũ ghi đè
    await fireEvent.press(screen.getByRole('button', { name: 'Chọn giờ nhắc' }));
    expect(screen.getByRole('button', { name: '16 giờ' }).props.accessibilityState).toEqual({
      selected: true,
    });
    expect(screen.getByRole('button', { name: '45 phút' }).props.accessibilityState).toEqual({
      selected: true,
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Hủy' }));
    expect(insert).not.toHaveBeenCalled();
  });

  test('khởi tạo đúng vị trí ban đầu qua lifecycle Modal/ScrollView cho 00:00, 06:05, 09:00, 12:30, 23:59 và không tự cuộn ngược khi đang chọn', async () => {
    for (const initial of ['00:00', '06:05', '09:00', '12:30', '23:59']) {
      const [hh, mm] = initial.split(':').map(Number);
      const view = await render(
        <SafeAreaProvider>
          <LayoutProvider>
            <ReminderTimePicker value={initial} onChange={jest.fn()} />
          </LayoutProvider>
        </SafeAreaProvider>,
      );

      await fireEvent.press(screen.getByRole('button', { name: 'Chọn giờ nhắc' }));
      const hourList = screen.getByLabelText('Danh sách giờ');
      const minuteList = screen.getByLabelText('Danh sách phút');

      expect(hourList.props.contentOffset).toEqual({ x: 0, y: (2 * 24 + hh) * 48 }); // vòng giữa của 5 vòng giờ
      expect(minuteList.props.contentOffset).toEqual({ x: 0, y: (1 * 60 + mm) * 48 }); // vòng giữa của 3 vòng phút

      await fireEvent(hourList, 'layout', { nativeEvent: { layout: { width: 120, height: 240 } } });
      await fireEvent(hourList, 'contentSizeChange', 120, 24 * 48 + 192);
      await fireEvent(minuteList, 'layout', { nativeEvent: { layout: { width: 120, height: 240 } } });
      await fireEvent(minuteList, 'contentSizeChange', 120, 60 * 48 + 192);
      await fireEvent(screen.getByTestId('reminder-time-picker-modal'), 'show');

      // Người dùng chọn giờ khác -> gọi lại onShow không làm nhảy về giờ cũ
      const nextHour = (hh + 3) % 24;
      await fireEvent.press(
        screen.getByRole('button', { name: `${String(nextHour).padStart(2, '0')} giờ` }),
      );
      await fireEvent(screen.getByTestId('reminder-time-picker-modal'), 'show');
      expect(
        screen.getByRole('button', { name: `${String(nextHour).padStart(2, '0')} giờ` }).props
          .accessibilityState,
      ).toEqual({ selected: true });

      await view.unmount();
    }
  });

  test('computePickerLayout và bố cục rút gọn 3 dòng / stepper fallback trên màn hình nhỏ & fontScale lớn', async () => {
    expect(
      computePickerLayout({ screenWidth: 412, screenHeight: 915, fontScale: 1.0, insetTop: 24, insetBottom: 24 }),
    ).toMatchObject({ mode: 'wheel', visibleRows: 5, wheelHeight: 240, verticalPadding: 96, selectionBandTop: 96 });

    expect(
      computePickerLayout({ screenWidth: 393, screenHeight: 852, fontScale: 1.3, insetTop: 24, insetBottom: 24 }),
    ).toMatchObject({ mode: 'wheel', visibleRows: 5, wheelHeight: 240 });

    expect(
      computePickerLayout({ screenWidth: 360, screenHeight: 640, fontScale: 1.5, insetTop: 24, insetBottom: 24 }),
    ).toMatchObject({ mode: 'wheel', visibleRows: 5, wheelHeight: 240, verticalPadding: 96, selectionBandTop: 96 });

    expect(
      computePickerLayout({ screenWidth: 360, screenHeight: 640, fontScale: 2.0, insetTop: 24, insetBottom: 24 }),
    ).toMatchObject({ mode: 'wheel', visibleRows: 3, wheelHeight: 144, verticalPadding: 48, selectionBandTop: 48 });

    expect(
      computePickerLayout({ screenWidth: 320, screenHeight: 568, fontScale: 1.0, insetTop: 24, insetBottom: 24 }),
    ).toMatchObject({ mode: 'wheel', visibleRows: 3, wheelHeight: 144, verticalPadding: 48, selectionBandTop: 48 });

    expect(
      computePickerLayout({ screenWidth: 320, screenHeight: 568, fontScale: 2.0, insetTop: 24, insetBottom: 24 }),
    ).toMatchObject({ mode: 'wheel', visibleRows: 3, wheelHeight: 144, verticalPadding: 48, selectionBandTop: 48 });

    expect(
      computePickerLayout({ screenWidth: 320, screenHeight: 440, fontScale: 2.0, insetTop: 24, insetBottom: 24 }),
    ).toMatchObject({ mode: 'stepper', visibleRows: 0 });

    // Kiểm tra render thực tế ở chế độ fallback stepper (chiều cao rất thấp 320x440, fontScale 2.0) và style footer cột dọc
    jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({
      width: 320,
      height: 440,
      scale: 2,
      fontScale: 2.0,
    });
    const onChange = jest.fn();

    await render(
      <SafeAreaProvider>
        <LayoutProvider>
          <ReminderTimePicker value="00:00" onChange={onChange} />
        </LayoutProvider>
      </SafeAreaProvider>,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Chọn giờ nhắc' }));
    expect(screen.queryByLabelText('Danh sách giờ')).toBeNull();

    // Giảm từ 00:00 vòng xuống 23:59 bằng stepper
    await fireEvent.press(screen.getByRole('button', { name: 'Giảm giờ' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Giảm phút' }));

    const cancelBtn = screen.getByRole('button', { name: 'Hủy' });
    const confirmBtn = screen.getByRole('button', { name: 'Xác nhận' });
    expect(StyleSheet.flatten(cancelBtn.props.style)).toMatchObject({ width: '100%' });
    expect(StyleSheet.flatten(cancelBtn.props.style).flex).toBeUndefined();
    expect(StyleSheet.flatten(confirmBtn.props.style)).toMatchObject({ width: '100%' });
    expect(StyleSheet.flatten(confirmBtn.props.style).flex).toBeUndefined();

    await fireEvent.press(confirmBtn);
    expect(onChange).toHaveBeenCalledWith('23:59');
  });
});

describe('TEST GROUP C – ACTIVITY FORM (UI-03)', () => {
  test('hiển thị đầy đủ "Giờ : Phút (24 giờ)" và "Đặt về bây giờ" trước/sau khi xóa vận động và giữ dữ liệu form', async () => {
    jest.useFakeTimers();
    let rows = [
      {
        id: 'act-1',
        duration_minutes: 15,
        occurred_at: '2026-12-13T08:00:00.000Z',
        note: 'Vươn vai sáng',
      },
      {
        id: 'act-2',
        duration_minutes: 20,
        occurred_at: '2026-12-13T10:00:00.000Z',
        note: 'Đi bộ nhanh',
      },
    ];

    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _msg, buttons) => {
      const deleteBtn = buttons?.find((b) => b.text === 'Xóa');
      void deleteBtn?.onPress?.();
    });

    jest.mocked(supabase.auth.getSession).mockResolvedValue({ data: { session: testSession }, error: null });
    jest.mocked(supabase.from).mockImplementation(table => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
        ...journalQuery(async (from, to) => ({
          data: table === 'activities' ? rows.slice(from, to + 1) : [], error: null,
        })),
      }),
      delete: jest.fn(() => ({
        eq: jest.fn((_col: string, id: string) => ({
          select: jest.fn(async () => {
            const removed = rows.filter((r) => r.id === id);
            rows = rows.filter((r) => r.id !== id);
            return { data: removed, error: null };
          }),
        })),
      })),
    }) as unknown as ReturnType<typeof supabase.from>);

    await render(
      <SafeAreaProvider>
        <LayoutProvider>
          <AuthProvider><AppNavigator /></AuthProvider>
        </LayoutProvider>
      </SafeAreaProvider>,
    );

    // Đi qua tab Nhật ký (mặc định mở Ghi vận động)
    await fireEvent.press(await screen.findByRole('button', { name: /^Nhật ký, tab/ }));

    const hourLabel = await screen.findByText('Giờ : Phút (24 giờ)');
    const nowButton = screen.getByRole('button', { name: 'Đặt về bây giờ' });
    const nowButtonLabel = within(nowButton).getByText('Đặt về bây giờ');
    expect(hourLabel).toBeOnTheScreen();
    expect(hourLabel.props.textBreakStrategy).toBe('simple');
    expect(nowButton).toBeOnTheScreen();
    expect(nowButtonLabel.props.textBreakStrategy).toBe('simple');
    expect(StyleSheet.flatten(nowButton.props.style)).toMatchObject({
      minWidth: '60%',
      maxWidth: '100%',
    });

    // Các chip thời lượng giữ kích thước tự nhiên, không bị ép minWidth cố định
    for (const chipLabel of ['10 phút', '15 phút', '30 phút']) {
      const chipBtn = screen.getByRole('button', { name: chipLabel });
      expect(StyleSheet.flatten(chipBtn.props.style).minWidth).toBeUndefined();
    }

    // Nhập trước dữ liệu trên form
    await fireEvent.changeText(screen.getByLabelText('Thời lượng vận động, đơn vị phút'), '25');
    await fireEvent.changeText(screen.getByPlaceholderText('Ví dụ: đi bộ quanh công viên'), 'Chạy bộ nhẹ');

    // Sang Xem nhật ký và xóa hết bản ghi test
    await act(() => jest.advanceTimersByTimeAsync(601));
    await fireEvent.press(screen.getByRole('tab', { name: 'Xem nhật ký' }));
    // Phải xác nhận bỏ bản nháp trước khi chuyển sang danh sách.
    const discard = alert.mock.calls[0][2]?.find(button => button.text === 'Bỏ nội dung');
    expect(discard?.onPress).toBeDefined();
    await act(() => { discard?.onPress?.(); });
    expect(await screen.findByText('Vươn vai sáng')).toBeOnTheScreen();

    const deleteButtons = screen.getAllByRole('button', { name: 'Xóa' });
    await fireEvent.press(deleteButtons[0]);
    await act(() => jest.advanceTimersByTimeAsync(601));
    expect(await screen.findByText('Đi bộ nhanh')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Xóa' }));
    expect(await screen.findByText(/Hôm nay bạn chưa ghi vận động nào/)).toBeOnTheScreen();

    // Quay lại Ghi vận động nhiều lần sau khi xóa: label giờ và nút Đặt về bây giờ vẫn đầy đủ
    for (let i = 0; i < 3; i += 1) {
      await act(() => jest.advanceTimersByTimeAsync(601));
      await fireEvent.press(screen.getByRole('tab', { name: 'Ghi vận động' }));
      expect(await screen.findByText('Giờ : Phút (24 giờ)')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Đặt về bây giờ' })).toBeOnTheScreen();

      await act(() => jest.advanceTimersByTimeAsync(601));
      await fireEvent.press(screen.getByRole('tab', { name: 'Xem nhật ký' }));
    }

    // Trong form đang nhập: bấm "Đặt về bây giờ" không làm mất thời lượng hoặc ghi chú
    await act(() => jest.advanceTimersByTimeAsync(601));
    await fireEvent.press(screen.getByRole('tab', { name: 'Ghi vận động' }));
    await fireEvent.changeText(await screen.findByLabelText('Thời lượng vận động, đơn vị phút'), '25');
    await fireEvent.changeText(screen.getByPlaceholderText('Ví dụ: đi bộ quanh công viên'), 'Chạy bộ nhẹ');
    await fireEvent.press(screen.getByRole('button', { name: 'Đặt về bây giờ' }));
    expect(screen.getByLabelText('Thời lượng vận động, đơn vị phút')).toHaveDisplayValue('25');
    expect(screen.getByPlaceholderText('Ví dụ: đi bộ quanh công viên').props.value).toBe('Chạy bộ nhẹ');
    expect(screen.getByText('Giờ : Phút (24 giờ)')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Đặt về bây giờ' })).toBeOnTheScreen();
  });

  test('EditActivityScreen dùng chung ActivityForm hiển thị đầy đủ "Giờ : Phút (24 giờ)" và "Đặt về bây giờ"', async () => {
    await render(
      <SafeAreaProvider>
        <LayoutProvider>
          <NavigationContainer>
            <EditActivityScreen
              activity={{
                id: 'edit-1',
                activityType: 'stretch',
                source: 'manual',
                durationMinutes: 15,
                occurredAt: '2026-12-13T09:15:00.000Z',
                note: 'Giãn cơ cổ vai',
              }}
              onDone={jest.fn()}
              onCancel={jest.fn()}
            />
          </NavigationContainer>
        </LayoutProvider>
      </SafeAreaProvider>,
    );

    expect(await screen.findByText('Giờ : Phút (24 giờ)')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Đặt về bây giờ' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Thời lượng vận động, đơn vị phút')).toHaveDisplayValue('15');
  });

  test('ActivityLogScreen giữ tham số prefillMinutes ban đầu khi render trực tiếp', async () => {
    await render(
      <SafeAreaProvider>
        <LayoutProvider>
          <NavigationContainer>
            <ActivityLogScreen
              navigation={{ navigate: jest.fn(), setParams: jest.fn(), addListener: jest.fn(() => jest.fn()) } as never}
              route={{
                key: 'ActivityLogTab-1',
                name: 'ActivityLogTab',
                params: { prefillMinutes: 10 },
              }}
            />
          </NavigationContainer>
        </LayoutProvider>
      </SafeAreaProvider>,
    );

    expect(await screen.findByLabelText('Thời lượng vận động, đơn vị phút')).toHaveDisplayValue('10');
    expect(screen.getByText('Giờ : Phút (24 giờ)')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Đặt về bây giờ' })).toBeOnTheScreen();
  });
});

test('form giải thích lịch qua nửa đêm và giữ ngày bắt đầu trong payload', async () => {
  const submit = jest.fn();
  await render(<SafeAreaProvider><LayoutProvider><ReminderForm initialTime="23:00" initialDays={[7]}
    initialOptions={{ reminder_type: 'activity', schedule_type: 'interval', interval_minutes: 30, end_time: '01:00:00' }}
    submitLabel="Lưu lịch nhắc" saving={false} onSubmit={submit} /></LayoutProvider></SafeAreaProvider>);
  expect(screen.getByText('Kết thúc vào ngày hôm sau.')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu lịch nhắc' }));
  expect(submit).toHaveBeenCalledWith('23:00', [7], {
    reminder_type: 'activity', schedule_type: 'interval', end_time: '01:00:00', interval_minutes: 30,
  });
});
