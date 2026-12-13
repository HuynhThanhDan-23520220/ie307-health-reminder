import notifee from '@notifee/react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { enableScreens } from 'react-native-screens';
import { AppNavigator } from '../src/app/AppNavigator';
import { AuthProvider } from '../src/features/auth/providers/AuthProvider';
import { supabase } from '../src/services/supabase';
import { LayoutProvider } from '../src/theme';

// Native screen transitions do not run in Jest; exercise the JS navigation stack.
enableScreens(false);

// Jest has no native Expo manifest; keep navigation real and stub only its URL origin.
jest.mock('expo-linking', () => ({
  ...jest.requireActual('expo-linking'),
  createURL: (path: string) => `breakflow://${path.replace(/^\//, '')}`,
  getInitialURL: jest.fn(async () => null),
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
}));

jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

jest.mock('expo-crypto', () => {
  let sequence = 0;
  return {
    ...jest.requireActual('expo-crypto'),
    randomUUID: () => `00000000-0000-4000-8000-${String(++sequence).padStart(12, '0')}`,
  };
});

// [TV4] AppNavigator giờ nạp màn hình Lịch nhắc → kéo theo Supabase/AsyncStorage (native).
// Test điều hướng không cần backend nên giả lập client Supabase giống các test Auth.
jest.mock('../src/services/supabase', () => ({
  supabase: {
    auth: {
      getSession: jest.fn(async () => ({ data: { session: null }, error: null })),
      onAuthStateChange: jest.fn(() => ({
        data: { subscription: { unsubscribe: jest.fn() } },
      })),
      startAutoRefresh: jest.fn(),
      stopAutoRefresh: jest.fn(),
    },
    from: jest.fn(),
  },
}));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.mocked(supabase.auth.getSession).mockResolvedValue({
    data: { session: null },
    error: null,
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('mở trang chủ và chuyển dữ liệu từ thao tác nhanh sang nhật ký', async () => {
  const insert = jest.fn().mockResolvedValue({ error: null });
  jest.mocked(supabase.from).mockReturnValue({ insert } as unknown as ReturnType<typeof supabase.from>);
  await render(<SafeAreaProvider><LayoutProvider><AppNavigator /></LayoutProvider></SafeAreaProvider>);

  expect(await screen.findByText('BreakFlow')).toBeOnTheScreen();
  expect(screen.getByText('20 / 30 phút')).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole('button', { name: 'Vươn vai 5 phút' }));
  await act(() => jest.advanceTimersByTimeAsync(1000));

  const durationLabel = 'Thời lượng vận động, đơn vị phút';
  expect(await screen.findByLabelText(durationLabel)).toHaveDisplayValue('5');

  await fireEvent.press(screen.getByRole('button', { name: 'Lưu vận động' }));
  await act(() => jest.advanceTimersByTimeAsync(1000));
  expect(supabase.from).toHaveBeenCalledWith('activities');
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({
    duration_minutes: 5,
    request_id: expect.any(String),
  }));
  expect(await screen.findByText('25 / 30 phút')).toBeOnTheScreen();

  // A second identical amount is a new navigation event, not a duplicate render.
  // AppButton intentionally ignores repeated presses within 600 ms.
  await act(() => jest.advanceTimersByTimeAsync(601));
  await fireEvent.press(screen.getByRole('button', { name: 'Vươn vai 5 phút' }));
  await act(() => jest.advanceTimersByTimeAsync(1000));
  expect(await screen.findByLabelText(durationLabel)).toHaveDisplayValue('5');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu vận động' }));
  await act(() => jest.advanceTimersByTimeAsync(1000));
  expect(insert).toHaveBeenCalledTimes(2);
  expect(insert.mock.calls[1][0].request_id).not.toBe(insert.mock.calls[0][0].request_id);
  expect(await screen.findByText('30 / 30 phút')).toBeOnTheScreen();
});

test('bộ đếm trong phiên của Trang chủ chỉ cập nhật cục bộ và không ghi Supabase hay đặt Notifee', async () => {
  const appStateListeners: ((state: 'active' | 'background') => void)[] = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    appStateListeners.push(handler as (state: 'active' | 'background') => void);
    return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
  });

  await render(<SafeAreaProvider><LayoutProvider><AppNavigator /></LayoutProvider></SafeAreaProvider>);
  expect(await screen.findByText('20 / 30 phút')).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole('button', { name: 'Gia hạn 5 phút (bản thử)' }));
  expect(screen.getByText(/Đã gia hạn trong bản thử; chưa thay đổi lịch hệ thống\./)).toBeOnTheScreen();
  expect(notifee.createTriggerNotification).not.toHaveBeenCalled();

  await act(() => jest.advanceTimersByTimeAsync(601));
  await fireEvent.press(screen.getByRole('button', { name: 'Đứng nghỉ 5 phút' }));
  expect(screen.getByText('00:05:00')).toBeOnTheScreen();

  const t0 = Date.now();
  await act(async () => {
    jest.setSystemTime(t0 + 120_000);
    for (const listener of appStateListeners) listener('active');
  });
  expect(screen.getByText('00:03:00')).toBeOnTheScreen();

  await act(async () => {
    jest.setSystemTime(t0 + 300_000);
    jest.advanceTimersByTime(1000);
  });
  expect(screen.getByText('00:00:00')).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole('button', { name: 'Hoàn thành lượt nghỉ' }));
  expect(screen.getByText('25 / 30 phút')).toBeOnTheScreen();
  expect(screen.getByText('Bản thử trong phiên · chưa đặt thông báo hệ thống.')).toBeOnTheScreen();
  expect(supabase.from).not.toHaveBeenCalled();
});

test('màn hình Lịch nhắc giữ thao tác tạo/bật-tắt/xóa gốc và không đồng bộ lại khi chuyển tab', async () => {
  const testUser = {
    id: 'rem-user-1',
    email: 'rem@example.com',
    aud: 'authenticated',
    created_at: '',
    app_metadata: {},
    user_metadata: {},
  };
  jest.mocked(supabase.auth.getSession).mockResolvedValue({
    data: {
      session: {
        access_token: 'access',
        refresh_token: 'refresh',
        token_type: 'bearer' as const,
        expires_in: 3600,
        user: testUser,
      },
    },
    error: null,
  });

  const createdRow = {
    id: 'rem-1030',
    user_id: testUser.id,
    local_time: '10:30:00',
    days_of_week: [1, 2, 3, 4, 5],
    enabled: true,
  };

  jest.mocked(supabase.from).mockReturnValue({
    select: jest.fn(() => ({
      order: jest.fn().mockResolvedValue({ data: [], error: null }),
    })),
    insert: jest.fn(() => ({
      select: jest.fn().mockResolvedValue({ data: [createdRow], error: null }),
    })),
    update: jest.fn(() => ({
      eq: jest.fn(() => ({
        select: jest.fn().mockResolvedValue({ data: [{ ...createdRow, enabled: false }], error: null }),
      })),
    })),
    delete: jest.fn(() => ({
      eq: jest.fn(() => ({
        select: jest.fn().mockResolvedValue({ data: [createdRow], error: null }),
      })),
    })),
  } as unknown as ReturnType<typeof supabase.from>);

  await render(
    <SafeAreaProvider>
      <LayoutProvider>
        <AuthProvider>
          <AppNavigator />
        </AuthProvider>
      </LayoutProvider>
    </SafeAreaProvider>,
  );

  await fireEvent.press(await screen.findByRole('button', { name: /^Lịch nhắc, tab/ }));
  expect(await screen.findByText('Tạo lịch nhắc mới')).toBeOnTheScreen();
  expect(notifee.cancelTriggerNotifications).toHaveBeenCalledTimes(1);

  // Chuyển sang Trang chủ rồi quay lại Lịch nhắc: không đồng bộ lại toàn bộ lịch
  await fireEvent.press(screen.getByRole('button', { name: /^Trang chủ, tab/ }));
  await fireEvent.press(screen.getByRole('button', { name: /^Lịch nhắc, tab/ }));
  expect(notifee.cancelTriggerNotifications).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByRole('button', { name: 'Chọn giờ nhắc' }));
  await fireEvent.press(screen.getByRole('button', { name: '10 giờ' }));
  await fireEvent.press(screen.getByRole('button', { name: '30 phút' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu lịch nhắc' }));
  expect(await screen.findByText('Đã tạo lịch 10:30.')).toBeOnTheScreen();
  expect(screen.getAllByText('10:30')).toHaveLength(2);
  expect(screen.queryByRole('button', { name: 'Sửa' })).toBeNull();

  await act(() => jest.advanceTimersByTimeAsync(601));
  await fireEvent.press(screen.getByRole('button', { name: 'Tắt' }));
  expect(await screen.findByText('Đang tắt')).toBeOnTheScreen();

  await act(() => jest.advanceTimersByTimeAsync(601));
  await fireEvent.press(screen.getByRole('button', { name: 'Xóa' }));
  expect(screen.getAllByText('10:30')).toHaveLength(1);
});

test('Check-in nhanh (demo) cộng +5 phút, +150 ml, +1 lượt cục bộ và giữ nguyên ở Trang chủ', async () => {
  await render(<SafeAreaProvider><LayoutProvider><AppNavigator /></LayoutProvider></SafeAreaProvider>);

  expect(await screen.findByText('BreakFlow')).toBeOnTheScreen();
  expect(screen.getByText('20 / 30 phút')).toBeOnTheScreen();
  expect(screen.getByText('4 lượt · 1200 ml')).toBeOnTheScreen();
  expect(screen.getByText('Cộng +5 phút và +150 ml trong phiên (chưa lưu Nhật ký).')).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole('button', { name: 'Check-in nhanh (demo)' }));

  expect(screen.getByText('BreakFlow')).toBeOnTheScreen();
  expect(screen.getByText('25 / 30 phút')).toBeOnTheScreen();
  expect(screen.getByText('5 lượt · 1350 ml')).toBeOnTheScreen();
  expect(supabase.from).not.toHaveBeenCalled();
  expect(notifee.createTriggerNotification).not.toHaveBeenCalled();
  expect(notifee.displayNotification).not.toHaveBeenCalled();
});
