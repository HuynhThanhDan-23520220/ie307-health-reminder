import { journalQuery } from './journalQuery';
import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as ExpoLinking from 'expo-linking';
import { Alert, AppState, Linking, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { enableScreens } from 'react-native-screens';
import { AppNavigator } from '../src/app/AppNavigator';
import { AuthProvider } from '../src/features/auth/providers/AuthProvider';
import { supabase } from '../src/services/supabase';
import { LayoutProvider } from '../src/theme';
import { waterRepo } from '../src/features/water-log/waterRepo';
import { focusSessionRepo } from '../src/features/focus-session/focusSessionRepo';

// Native screen transitions do not run in Jest; exercise the JS navigation stack.
enableScreens(false);

// Jest has no native Expo manifest; keep navigation real and stub only its URL origin.
jest.mock('expo-linking', () => ({
  ...jest.requireActual('expo-linking'),
  createURL: (path: string, options?: { queryParams?: Record<string, string> }) => {
    const query = new URLSearchParams(options?.queryParams).toString();
    return `littlesteps://${path.replace(/^\//, '')}${query ? '?' + query : ''}`;
  },
  openURL: jest.fn(async () => true),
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
// Đồng bộ ngầm có test riêng (reminder-sync, notification-events); tắt ở đây để log gọn.
jest.mock('../src/features/reminders/services/reminder-sync', () => ({
  ...jest.requireActual('../src/features/reminders/services/reminder-sync'),
  createAutoSync: () => async () => undefined,
}));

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

beforeEach(async () => {
  await AsyncStorage.clear();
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

function mockDashboard(minutes: number[], target: number | null = 30, name: string | null = 'Danh', waterTarget: number | null = null) {
  jest.mocked(supabase.auth.getSession).mockResolvedValue({
    data: { session: {
      access_token: 'access', refresh_token: 'refresh', token_type: 'bearer', expires_in: 3600,
      user: { id: 'tv1', email: 'tv1@example.com', aud: 'authenticated', created_at: '',
        app_metadata: {}, user_metadata: {} },
    } },
    error: null,
  });
  const insert = jest.fn(async (row: { duration_minutes: number; request_id: string }) => {
    minutes.push(row.duration_minutes);
    return { error: null };
  });
  const focusRows: Record<string, unknown>[] = [];
  const focusInsert = jest.fn(async (row: Record<string, unknown>) => { focusRows.push({ id: `focus-${focusRows.length}`, ...row }); return { error: null }; });
  const range = jest.fn(async (from: number, to: number) => ({
    data: minutes.slice(from, to + 1).map(duration_minutes => ({
      occurred_at: new Date().toISOString(), duration_minutes,
    })),
    count: minutes.length,
    error: null,
  }));
  jest.mocked(supabase.from).mockImplementation((table: string) => {
    if (table === 'focus_sessions') return {
      insert: focusInsert,
      select: () => journalQuery(async () => ({ data: focusRows, count: focusRows.length, error: null })),
    } as unknown as ReturnType<typeof supabase.from>;
    const profile = { display_name: name, time_zone: 'Asia/Ho_Chi_Minh' };
    const goal = target === null && waterTarget === null ? null
      : { daily_target_minutes: target, daily_water_target_ml: waterTarget };
    return {
      insert,
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: table === 'profiles' ? profile : goal, error: null }) }),
        ...journalQuery(async (from, to) => ({
          data: table === 'activities' ? minutes.slice(from, to + 1).map((duration_minutes, index) => ({
            id: String(from + index), duration_minutes, occurred_at: new Date().toISOString(), note: null,
            activity_type: 'other', source: 'manual',
          })) : [],
          count: table === 'activities' ? minutes.length : 0,
          error: null,
        })),
        lt: () => ({ order: () => ({ order: () => ({ range }) }) }),
      }),
    } as unknown as ReturnType<typeof supabase.from>;
  });
  return { insert, range, focusInsert };
}

async function renderDashboard() {
  await render(
    <SafeAreaProvider>
      <LayoutProvider>
        <AuthProvider><AppNavigator /></AuthProvider>
      </LayoutProvider>
    </SafeAreaProvider>,
  );
}

test('đổi tab cập nhật tiêu đề và chỉ đánh dấu một mục đang chọn', async () => {
  mockDashboard([]);
  await renderDashboard();
  for (const [label, title] of [
    ['Trang chủ', 'LittleSteps'],
    ['Nhật ký', 'Nhật ký sức khỏe'],
    ['Lịch nhắc', 'Lịch nhắc'],
    ['Tài khoản', 'Tài khoản'],
    ['Trang chủ', 'LittleSteps'],
  ]) {
    const name = new RegExp('^' + label + ', tab');
    await fireEvent.press(screen.getByRole('button', { name }));
    expect(await screen.findByRole('header', { name: title })).toBeOnTheScreen();
    expect(screen.getAllByRole('button', { name: /, tab/, selected: true })).toHaveLength(1);
    expect(screen.getByRole('button', { name, selected: true })).toBeOnTheScreen();
  }
});

test('mở trang chủ và chuyển dữ liệu từ thao tác nhanh sang nhật ký', async () => {
  const { insert } = mockDashboard([20]);
  await renderDashboard();

  expect(await screen.findByText('LittleSteps')).toBeOnTheScreen();
  expect(await screen.findByText('20 / 30 phút')).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole('button', { name: 'Vươn vai 5 phút' }));
  await act(() => jest.advanceTimersByTimeAsync(1000));

  const durationLabel = 'Thời lượng vận động, đơn vị phút';
  expect(await screen.findByLabelText(durationLabel)).toHaveDisplayValue('5');

  await fireEvent.press(screen.getByRole('button', { name: 'Lưu vận động' }));
  await act(() => jest.advanceTimersByTimeAsync(1000));
  expect(supabase.from).toHaveBeenCalledWith('activities');
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({
    duration_minutes: 5,
    note: 'Vươn vai',
    request_id: expect.any(String),
  }));
  // Lưu xong, Nhật ký mở danh sách hôm nay. Quay về Trang chủ để xem tổng mới.
  expect(await screen.findByText('2 lần ghi')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: /^Trang chủ, tab/ }));
  expect(await screen.findByText('25 / 30 phút')).toBeOnTheScreen();

  // Bấm lại cùng một phím tắt vẫn phải mở được lượt ghi mới.
  await act(() => jest.advanceTimersByTimeAsync(601));
  await fireEvent.press(screen.getByRole('button', { name: 'Vươn vai 5 phút' }));
  await act(() => jest.advanceTimersByTimeAsync(1000));
  expect(await screen.findByLabelText(durationLabel)).toHaveDisplayValue('5');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu vận động' }));
  await act(() => jest.advanceTimersByTimeAsync(1000));
  expect(insert).toHaveBeenCalledTimes(2);
  expect(insert.mock.calls[1][0].request_id).not.toBe(insert.mock.calls[0][0].request_id);
  expect(await screen.findByText('3 lần ghi')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: /^Trang chủ, tab/ }));
  expect(await screen.findByText('30 / 30 phút')).toBeOnTheScreen();
});

async function pressTimer(name: string) {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

async function advanceSeconds(seconds: number) {
  await act(() => jest.advanceTimersByTimeAsync(seconds * 1000));
}

test('đồng hồ chỉ chạy khi bắt đầu, khôi phục phiên làm việc và dừng khi kết thúc', async () => {
  const { insert, focusInsert } = mockDashboard([]);
  await renderDashboard();
  await screen.findByText('0 / 30 phút');
  await advanceSeconds(5);
  expect(screen.getByText('00:00:00')).toBeOnTheScreen();
  await pressTimer('Bắt đầu phiên');
  await advanceSeconds(10);
  await screen.unmount();
  jest.setSystemTime(Date.now() + 5000);
  await renderDashboard();
  expect(await screen.findByText('00:00:15')).toBeOnTheScreen();
  await pressTimer('Kết thúc phiên');
  await advanceSeconds(3);
  expect(screen.getByText('00:00:00')).toBeOnTheScreen();
  expect(await AsyncStorage.getItem('breakflow:desk-break:tv1')).toBeNull();
  expect(insert).not.toHaveBeenCalled();
  expect(focusInsert).toHaveBeenCalledWith(expect.objectContaining({ work_duration_seconds: 15, break_duration_seconds: 0, break_count: 0 }));
});

test('toàn phiên 45 + 25 phút tập trung, 15 phút nghỉ và chỉ ghi 5 phút vận động; retry phiên giữ payload', async () => {
  const { insert, focusInsert } = mockDashboard([]);
  const started = new Date('2026-12-23T08:00:00+07:00').getTime();
  jest.setSystemTime(started);
  await renderDashboard();
  await pressTimer('Bắt đầu phiên');
  await screen.unmount();
  jest.setSystemTime(started + 45 * 60000);
  await renderDashboard();
  expect(await screen.findByText('00:45:00')).toBeOnTheScreen();
  await pressTimer('Đứng nghỉ 5 phút');
  await screen.unmount();
  jest.setSystemTime(started + 60 * 60000);
  await renderDashboard();
  await pressTimer('Hoàn thành lượt nghỉ');
  expect(await screen.findByText('PHIÊN LÀM VIỆC')).toBeOnTheScreen();
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({ duration_minutes: 5, occurred_at: new Date(started + 50 * 60000).toISOString() }));
  await screen.unmount();
  jest.setSystemTime(started + 85 * 60000);
  await renderDashboard();
  expect(await screen.findByText('01:10:00')).toBeOnTheScreen();
  focusInsert.mockRejectedValueOnce(new Error('offline'));
  await pressTimer('Kết thúc phiên');
  expect(await screen.findByText(/Chưa thể xác nhận lưu phiên tập trung/)).toBeOnTheScreen();
  await screen.unmount();
  jest.setSystemTime(started + 90 * 60000);
  await renderDashboard();
  await pressTimer('Thử lưu phiên');
  expect(await screen.findByText('Đã lưu phiên tập trung.')).toBeOnTheScreen();
  expect(focusInsert).toHaveBeenCalledTimes(2);
  expect(focusInsert.mock.calls[0][0]).toEqual(focusInsert.mock.calls[1][0]);
  expect(focusInsert.mock.calls[0][0]).toMatchObject({ started_at: new Date(started).toISOString(), ended_at: new Date(started + 85 * 60000).toISOString(), work_duration_seconds: 4200, break_duration_seconds: 900, break_count: 1 });
  expect(insert).toHaveBeenCalledTimes(1);
  expect(await AsyncStorage.getItem('breakflow:desk-break:tv1')).toBeNull();
});

test('nghỉ dưới một phút có thể tiếp tục hoặc hủy và không ghi Nhật ký', async () => {
  const { insert } = mockDashboard([]);
  await renderDashboard();
  await pressTimer('Bắt đầu phiên');
  await pressTimer('Đứng nghỉ 5 phút');
  await advanceSeconds(30);
  await pressTimer('Kết thúc nghỉ');
  await advanceSeconds(5);
  await pressTimer('Tiếp tục nghỉ');
  expect(screen.getByText('00:04:25')).toBeOnTheScreen();
  await pressTimer('Kết thúc nghỉ');
  await pressTimer('Hủy lượt nghỉ');
  expect(screen.getByText('PHIÊN LÀM VIỆC')).toBeOnTheScreen();
  expect(insert).not.toHaveBeenCalled();
});

test('kết thúc sau 2 phút 45 giây giữ đúng số phút và thời điểm khi mở lại để thử lưu', async () => {
  const { insert } = mockDashboard([]);
  await renderDashboard();
  await pressTimer('Bắt đầu phiên');
  await pressTimer('Đứng nghỉ 5 phút');
  await advanceSeconds(165);
  const stopped = new Date().toISOString();
  await pressTimer('Kết thúc nghỉ');
  expect(screen.getByText('Nhật ký sẽ ghi nhận 2 phút nghỉ.')).toBeOnTheScreen();
  await advanceSeconds(20);
  insert.mockRejectedValueOnce(new Error('offline'));
  await pressTimer('Kết thúc và lưu');
  expect(await screen.findByText(/Chưa thể xác nhận lưu/)).toBeOnTheScreen();
  await screen.unmount();
  jest.setSystemTime(Date.now() + 300000);
  await renderDashboard();
  await pressTimer('Thử lưu lại');
  expect(await screen.findByText('2 / 30 phút')).toBeOnTheScreen();
  expect(insert.mock.calls[0][0]).toMatchObject({ duration_minutes: 2, occurred_at: stopped });
  expect(insert.mock.calls[1][0]).toEqual(insert.mock.calls[0][0]);
});

test('hoàn thành lượt nghỉ sau khi trở lại ứng dụng lưu đúng một lần và tải lại tiến độ', async () => {
  const appStateListeners: ((state: 'active' | 'background') => void)[] = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    appStateListeners.push(handler as (state: 'active' | 'background') => void);
    return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
  });

  const { insert } = mockDashboard([20]);
  await renderDashboard();
  expect(await screen.findByText('20 / 30 phút')).toBeOnTheScreen();
  expect(screen.getByText('00:00:00')).toBeOnTheScreen();

  await pressTimer('Bắt đầu phiên');
  await pressTimer('Đứng nghỉ 5 phút');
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
  expect(await screen.findByText('25 / 30 phút')).toBeOnTheScreen();
  expect(insert).toHaveBeenCalledTimes(1);
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({
    duration_minutes: 5,
    occurred_at: new Date(t0 + 300000).toISOString(),
    activity_type: 'standing',
    source: 'focus_session',
  }));
  // Chỉ hẹn báo hết giờ của từng chặng: tập trung → nghỉ → tập trung tiếp.
  expect(jest.mocked(Notifications.scheduleNotificationAsync).mock.calls.map(([request]) => request.identifier))
    .toEqual(['focus:work:tv1', 'focus:rest:tv1', 'focus:work:tv1']);
});

test('mở lại ứng dụng và thử lại sau mất mạng vẫn dùng cùng mã lượt nghỉ', async () => {
  const { insert } = mockDashboard([]);
  await renderDashboard();
  await pressTimer('Bắt đầu phiên');
  await pressTimer('Đứng nghỉ 5 phút');
  await screen.unmount();
  jest.setSystemTime(Date.now() + 310000);
  await renderDashboard();
  insert.mockRejectedValueOnce(new Error('offline'));
  const finish = await screen.findByRole('button', { name: 'Hoàn thành lượt nghỉ' });
  await fireEvent.press(finish);
  expect(await screen.findByText(/Chưa thể xác nhận lưu/)).toBeOnTheScreen();
  expect(screen.getByText('0 / 30 phút')).toBeOnTheScreen();
  await act(() => jest.advanceTimersByTimeAsync(700));
  await pressTimer('Thử lưu lại');
  expect(await screen.findByText('5 / 30 phút')).toBeOnTheScreen();
  expect(insert).toHaveBeenCalledTimes(2);
  expect(insert.mock.calls[0][0]).toEqual(insert.mock.calls[1][0]);
  expect(screen.getByText('PHIÊN LÀM VIỆC')).toBeOnTheScreen();
});

test('kết quả hoàn thành từ TV4 làm mới dữ liệu, không ghi thêm hoạt động', async () => {
  const minutes = [10];
  const { insert, range } = mockDashboard(minutes);
  await renderDashboard();
  expect(await screen.findByText('10 / 30 phút')).toBeOnTheScreen();
  const listener = jest.mocked(Notifications.addNotificationReceivedListener).mock.calls.at(-1)![0];
  const emit = (identifier: string, kind: string) => listener({
    date: Date.now(),
    request: {
      identifier,
      trigger: null,
      content: {
        title: null, subtitle: null, body: null, categoryIdentifier: null, sound: null,
        threadIdentifier: null, data: { kind },
      },
    },
  });
  await act(async () => emit('snooze:123', 'reminder'));
  expect(range).toHaveBeenCalledTimes(1);
  minutes.push(5);
  await act(async () => emit('result:rem:123:1', 'info'));
  expect(await screen.findByText('15 / 30 phút')).toBeOnTheScreen();
  expect(insert).not.toHaveBeenCalled();
});

test('rời Nhật ký khi chưa lưu phải hỏi trước, chỉ xóa bản nháp khi xác nhận', async () => {
  const { insert } = mockDashboard([]);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await renderDashboard();
  const note = 'Ví dụ: đi bộ quanh công viên';
  await fireEvent.press(screen.getByRole('button', { name: /^Nhật ký, tab/ }));
  await fireEvent.changeText(await screen.findByPlaceholderText(note), 'Bản nháp');
  await fireEvent.press(screen.getByRole('button', { name: /^Trang chủ, tab/ }));
  expect(alert.mock.calls[0][0]).toBe('Bạn có nội dung chưa lưu');
  expect(alert.mock.calls[0][2]).toContainEqual({ text: 'Tiếp tục chỉnh sửa', style: 'cancel' });
  expect(screen.getByPlaceholderText(note)).toHaveDisplayValue('Bản nháp');

  await fireEvent.press(screen.getByRole('button', { name: /^Trang chủ, tab/ }));
  const discard = alert.mock.calls[1][2]?.find(button => button.text === 'Bỏ nội dung');
  expect(discard?.onPress).toBeDefined();
  await act(() => { discard?.onPress?.(); });
  expect(await screen.findByText('0 / 30 phút')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: /^Nhật ký, tab/ }));
  expect(await screen.findByPlaceholderText(note)).toHaveDisplayValue('');
  expect(insert).not.toHaveBeenCalled();
});

test('ghi nhanh đi bộ mở lại đúng dữ liệu sau khi chuyển sang danh sách', async () => {
  const { insert } = mockDashboard([]);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await renderDashboard();
  for (let i = 0; i < 2; i++) {
    await act(() => jest.advanceTimersByTimeAsync(601));
    await fireEvent.press(await screen.findByRole('button', { name: 'Đi bộ 15 phút' }));
    expect(await screen.findByPlaceholderText('Ví dụ: đi bộ quanh công viên')).toHaveDisplayValue('Đi bộ');
    expect(screen.getByLabelText('Thời lượng vận động, đơn vị phút')).toHaveDisplayValue('15');
    await fireEvent.press(screen.getByRole('tab', { name: 'Xem nhật ký' }));
    expect(alert).toHaveBeenLastCalledWith(
      'Bạn đang ghi vận động',
      expect.any(String),
      expect.any(Array),
    );
    const buttons = alert.mock.calls[alert.mock.calls.length - 1][2];
    const discard = buttons?.find(button => button.text === 'Bỏ nội dung');
    expect(discard?.onPress).toBeDefined();
    await act(() => { discard?.onPress?.(); });
    expect(await screen.findByText(/Hôm nay bạn chưa ghi vận động nào/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: /^Trang chủ, tab/ }));
  }
  expect(insert).not.toHaveBeenCalled();
});

test('màn hình Lịch nhắc tạo/sửa/bật-tắt/xóa và không đồng bộ lại khi chuyển tab', async () => {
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
  let serverRow = { ...createdRow };
  const listQuery = jest.fn().mockResolvedValue({ data: [], error: null });

  jest.mocked(supabase.from).mockReturnValue({
    select: jest.fn(() => ({
      order: listQuery,
    })),
    insert: jest.fn(() => ({
      select: jest.fn().mockResolvedValue({ data: [createdRow], error: null }),
    })),
    // Server giả: trả về dòng đã gộp các trường vừa sửa.
    update: jest.fn((input: Partial<typeof createdRow>) => ({
      eq: jest.fn(() => ({
        select: jest.fn(async () => {
          serverRow = { ...serverRow, ...input };
          return { data: [serverRow], error: null };
        }),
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

  await fireEvent.press(await screen.findByRole('button', { name: 'Đặt lịch nhắc' }));
  expect(await screen.findByText('Tạo lịch nhắc mới')).toBeOnTheScreen();
  // Đồng bộ chỉ hủy đúng lịch cũ, không xóa sạch (giữ lượt hoãn và thông báo phiên tập trung).
  expect(Notifications.cancelAllScheduledNotificationsAsync).not.toHaveBeenCalled();
  const listCalls = listQuery.mock.calls.length;
  expect(listCalls).toBeGreaterThan(0);

  await fireEvent.press(screen.getByRole('button', { name: 'Nhắc thử sau 10 giây' }));
  expect(await screen.findByText('Sẽ nhắc thử sau 10 giây, hãy ra màn hình chính.')).toBeOnTheScreen();
  await act(() => jest.advanceTimersByTimeAsync(10000));
  expect(screen.queryByText('Sẽ nhắc thử sau 10 giây, hãy ra màn hình chính.')).toBeNull();

  // Chuyển sang Trang chủ rồi quay lại Lịch nhắc: không đồng bộ lại toàn bộ lịch
  await fireEvent.press(screen.getByRole('button', { name: /^Trang chủ, tab/ }));
  await fireEvent.press(screen.getByRole('button', { name: /^Lịch nhắc, tab/ }));
  expect(listQuery).toHaveBeenCalledTimes(listCalls);

  await fireEvent.press(screen.getByRole('button', { name: 'Chọn giờ nhắc' }));
  await fireEvent.press(screen.getByRole('button', { name: '10 giờ' }));
  await fireEvent.press(screen.getByRole('button', { name: '30 phút' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu lịch nhắc' }));
  expect(await screen.findByText('Đã tạo lịch 10:30.')).toBeOnTheScreen();
  // Lịch vừa lưu phải xuất hiện đúng trạng thái và các ngày đã chọn.
  expect(screen.getByText('Lịch đã lưu')).toBeOnTheScreen();
  expect(screen.getByText('Đang bật')).toBeOnTheScreen();
  expect(screen.getByText('Lặp: T2, T3, T4, T5, T6')).toBeOnTheScreen();
  expect(screen.getAllByText('10:30')).toHaveLength(2);

  // Sửa lịch có sẵn: đổi 10:30 → 11:45, bỏ T6. Server nhận đúng dữ liệu, thông báo được đặt lại.
  jest.mocked(Notifications.scheduleNotificationAsync).mockClear();
  jest.mocked(Notifications.cancelScheduledNotificationAsync).mockClear();
  await act(() => jest.advanceTimersByTimeAsync(601));
  await fireEvent.press(screen.getByRole('button', { name: 'Sửa' }));
  expect(screen.getByText('Sửa lịch nhắc')).toBeOnTheScreen();

  // Đang sửa mà bấm sang tab khác → hỏi trước; chọn "Tiếp tục sửa" thì ở lại, khung sửa vẫn mở.
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await fireEvent.press(screen.getByRole('button', { name: /^Trang chủ, tab/ }));
  expect(alert).toHaveBeenCalledTimes(1);
  expect(alert.mock.calls[0][0]).toBe('Bạn đang sửa lịch nhắc');
  expect(alert.mock.calls[0][2]).toContainEqual({ text: 'Tiếp tục sửa', style: 'cancel' });
  expect(screen.getByText('Sửa lịch nhắc')).toBeOnTheScreen();

  const pickers = screen.getAllByRole('button', { name: 'Chọn giờ nhắc' });
  expect(pickers).toHaveLength(2);
  await fireEvent.press(pickers[1]);
  await fireEvent.press(screen.getByRole('button', { name: '11 giờ' }));
  await fireEvent.press(screen.getByRole('button', { name: '45 phút' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận' }));
  await fireEvent.press(screen.getAllByRole('button', { name: 'Ngày T6' })[1]);
  await act(() => jest.advanceTimersByTimeAsync(601));
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu thay đổi' }));
  expect(await screen.findByText('Đã cập nhật lịch 11:45.')).toBeOnTheScreen();
  expect(serverRow).toMatchObject({ local_time: '11:45:00', days_of_week: [1, 2, 3, 4] });
  expect(screen.getByText('11:45')).toBeOnTheScreen();
  expect(screen.getByText('Lặp: T2, T3, T4, T5')).toBeOnTheScreen();
  expect(screen.queryByText('Sửa lịch nhắc')).toBeNull();
  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(8);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(4);

  // Sửa xong đã đóng khung → chuyển tab không hỏi nữa.
  alert.mockClear();
  await fireEvent.press(screen.getByRole('button', { name: /^Trang chủ, tab/ }));
  expect(alert).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: /^Lịch nhắc, tab/ }));

  // Mở sửa lại rồi chuyển tab, chọn "Bỏ thay đổi" → sang tab mới, khung sửa đóng.
  await act(() => jest.advanceTimersByTimeAsync(601));
  await fireEvent.press(screen.getByRole('button', { name: 'Sửa' }));
  await fireEvent.press(screen.getByRole('button', { name: /^Trang chủ, tab/ }));
  const discard = alert.mock.calls[0][2]?.find(button => button.text === 'Bỏ thay đổi');
  expect(discard?.onPress).toBeDefined();
  await act(() => { discard?.onPress?.(); });
  await fireEvent.press(screen.getByRole('button', { name: /^Lịch nhắc, tab/ }));
  expect(screen.queryByText('Sửa lịch nhắc')).toBeNull();
  alert.mockRestore();

  // Bật/Tắt: chỉ thẻ đó đổi, form tạo mới KHÔNG bị loading/khóa.
  await act(() => jest.advanceTimersByTimeAsync(601));
  await fireEvent.press(screen.getByRole('button', { name: 'Tắt' }));
  expect(await screen.findByText('Đang tắt')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Lưu lịch nhắc' })).not.toBeDisabled();

  await act(() => jest.advanceTimersByTimeAsync(601));
  await fireEvent.press(screen.getByRole('button', { name: 'Xóa' }));
  expect(screen.queryByText('11:45')).toBeNull();
  expect(screen.queryByText('Lịch đã lưu')).toBeNull();
});

test('mục tiêu nước độc lập, thiếu 1 ml chưa được làm tròn lên 100%', async () => {
  mockDashboard([], null, 'Danh', 1500);
  jest.spyOn(waterRepo, 'list').mockResolvedValue([
    { id: 'w1', amount_ml: 1499, occurred_at: new Date().toISOString(), source: 'manual' },
  ]);
  await renderDashboard();
  expect(await screen.findByText('Còn 1 ml để đạt mục tiêu.')).toBeOnTheScreen();
  expect(screen.getByText('Chưa đặt mục tiêu')).toBeOnTheScreen();
  expect(screen.getByRole('progressbar', { name: 'Tiến độ uống nước' }).props.accessibilityValue.now).toBe(99);
});

test('xem lịch, huy hiệu, tổng nước và phiên theo tháng, thử lại khi lỗi nước', async () => {
  jest.setSystemTime(new Date('2026-12-15T03:00:00Z'));
  mockDashboard([24]);
  const water = jest.spyOn(waterRepo, 'list').mockResolvedValue([]);
  const focus = jest.spyOn(focusSessionRepo, 'list').mockResolvedValue([]);
  await renderDashboard();
  expect(await screen.findByText('Bước đầu tiên · Đã đạt')).toBeOnTheScreen();
  water.mockRejectedValueOnce(new Error('offline'));
  focus.mockResolvedValueOnce([{
    id: '1', request_id: '2', started_at: '2026-12-02T01:00:00Z', ended_at: '2026-12-02T01:25:00Z',
    work_duration_seconds: 1200, break_duration_seconds: 300, break_count: 1,
  }]);
  await fireEvent.press(screen.getByRole('button', { name: 'Tháng' }));
  expect(await screen.findByText('Không tải được lượng nước.')).toBeOnTheScreen();
  expect(screen.getByText('Tập trung · 20 phút (1 phiên)')).toBeOnTheScreen();
  expect(screen.getByText('24 phút vận động')).toBeOnTheScreen();
  expect(screen.getByText('1 ngày vận động · 0 ngày đạt mục tiêu')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Tháng sau' })).toBeDisabled();
  await fireEvent.press(screen.getByText('Tải lại thống kê tháng'));
  expect(await screen.findByText('Nước uống · 0 ml')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Tháng trước' }));
  expect(await screen.findByText('Tháng 11/2026')).toBeOnTheScreen();
  expect(water).toHaveBeenLastCalledWith(new Date('2026-10-31T17:00:00Z'), new Date('2026-11-30T17:00:00Z'));
  await fireEvent.press(screen.getByRole('button', { name: 'Tuần' }));
  expect(screen.getByText('Vận động trong tuần')).toBeOnTheScreen();
});

test('tài khoản chưa có hoạt động và mục tiêu hiển thị dữ liệu trống', async () => {
  mockDashboard([], null);
  await renderDashboard();
  expect(await screen.findByText('Chưa đặt mục tiêu')).toBeOnTheScreen();
  expect(screen.getByText('Chào Danh!')).toBeOnTheScreen();
  expect(screen.getByText('0 phút')).toBeOnTheScreen();
  expect(screen.getByText('0 lượt')).toBeOnTheScreen();
  expect(screen.queryByRole('progressbar')).toBeNull();
  expect(screen.getByText('Vận động trong tuần')).toBeOnTheScreen();
  expect(screen.queryByText(/Check-in nhanh|1200 ml|demo/i)).toBeNull();
});

test('chưa có tên thì chào chung và hiển thị đúng số phút còn thiếu để bắt đầu chuỗi', async () => {
  mockDashboard([12], 30, null);
  await renderDashboard();
  expect(await screen.findByText('12 / 30 phút')).toBeOnTheScreen();
  expect(screen.getByText('Chào bạn!')).toBeOnTheScreen();
  expect(screen.getByRole('progressbar').props.accessibilityValue.now).toBe(40);
  expect(screen.getByText('Còn 12 phút để bắt đầu chuỗi.')).toBeOnTheScreen();
});

test('vượt mục tiêu vẫn hiện phần trăm thực tế, thanh tiến độ dừng ở 100%', async () => {
  mockDashboard([15, 30]);
  await renderDashboard();
  expect(await screen.findByText('150%')).toBeOnTheScreen();
  expect(screen.getByRole('progressbar').props.accessibilityValue.now).toBe(100);
  expect(screen.getByText('1 ngày')).toBeOnTheScreen();
  expect(screen.getByText('Kỷ lục 1 ngày')).toBeOnTheScreen();
  expect(screen.getByText('Hôm nay đã đạt mốc giữ chuỗi.')).toBeOnTheScreen();
});

test('tải tiếp khi máy chủ trả về ít bản ghi hơn số lượt thực tế', async () => {
  const { range } = mockDashboard([10, 20]);
  range.mockResolvedValueOnce({
    data: [{ duration_minutes: 10, occurred_at: new Date().toISOString() }],
    count: 2, error: null,
  });
  await renderDashboard();
  expect(await screen.findByText('30 / 30 phút')).toBeOnTheScreen();
  expect(range).toHaveBeenCalledTimes(2);
  expect(screen.getByText('2 lượt')).toBeOnTheScreen();
});

test.each([
  ['profiles', 'Không đọc được hồ sơ.'],
  ['goals', 'Không đọc được mục tiêu vận động.'],
  ['activities', 'Không đọc được Nhật ký vận động.'],
])('báo đúng lỗi đọc %s, không lộ chi tiết và tải lại được', async (source, message) => {
  mockDashboard([12]);
  const from = jest.mocked(supabase.from);
  const original = from.getMockImplementation()!;
  const failure = { data: null, error: { message: 'chi tiết riêng tư' } };
  from.mockImplementation(table => {
    if (table !== source) return original(table);
    return {
      select: () => ({
        eq: () => ({ maybeSingle: async () => failure }),
        lt: () => ({ order: () => ({ order: () => ({ range: async () => failure }) }) }),
      }),
    } as unknown as ReturnType<typeof supabase.from>;
  });
  await renderDashboard();
  expect(await screen.findByText(message)).toBeOnTheScreen();
  expect(screen.queryByText(/chi tiết riêng tư|0 \/ 30 phút/)).toBeNull();
  from.mockImplementation(original);
  await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByText('12 / 30 phút')).toBeOnTheScreen();
});

test('lỗi tải nhật ký cho phép thử lại và lấy tổng từ các bản ghi', async () => {
  const { range } = mockDashboard([7, 12], 45);
  range.mockRejectedValueOnce(new Error('offline'));
  await renderDashboard();
  await fireEvent.press(await screen.findByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByText('19 / 45 phút')).toBeOnTheScreen();
  expect(screen.getByText('2 lượt')).toBeOnTheScreen();
});

test('quay lại Trang chủ sau sửa và xóa lấy tổng mới từ Nhật ký', async () => {
  const minutes = [12, 8];
  mockDashboard(minutes);
  await renderDashboard();
  expect(await screen.findByText('20 / 30 phút')).toBeOnTheScreen();

  for (const total of [15, 7]) {
    await fireEvent.press(screen.getByRole('button', { name: /^Nhật ký, tab/ }));
    await act(() => jest.advanceTimersByTimeAsync(1000));
    if (total === 15) minutes[0] = 7;
    else minutes.pop();
    await fireEvent.press(screen.getByRole('button', { name: /^Trang chủ, tab/ }));
    await act(() => jest.advanceTimersByTimeAsync(1000));
    expect(await screen.findByText(`${total} / 30 phút`)).toBeOnTheScreen();
  }
  expect(screen.getByText('1 lượt')).toBeOnTheScreen();
});

test('qua nửa đêm theo múi giờ hồ sơ thì tải lại ngày mới', async () => {
  jest.setSystemTime(new Date('2026-12-15T16:59:59Z'));
  const minutes = [17];
  mockDashboard(minutes);
  await renderDashboard();
  expect(await screen.findByText('17 / 30 phút')).toBeOnTheScreen();
  minutes.length = 0;
  await act(() => jest.advanceTimersByTimeAsync(1100));
  expect(await screen.findByText('0 / 30 phút')).toBeOnTheScreen();
});

test('đổi tài khoản thì tải lại tiến độ theo UID mới', async () => {
  const minutes = [21];
  mockDashboard(minutes);
  await renderDashboard();
  expect(await screen.findByText('21 / 30 phút')).toBeOnTheScreen();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Thiếu phiên đăng nhập kiểm thử');
  minutes.length = 0;
  await act(async () => {
    await jest.mocked(supabase.auth.onAuthStateChange).mock.calls[0][0]('SIGNED_IN', {
      ...session, user: { ...session.user, id: 'other-user' },
    });
  });
  expect(await screen.findByText('0 / 30 phút')).toBeOnTheScreen();
  expect(screen.queryByText('21 / 30 phút')).toBeNull();
});

test.each([0, 21, 34, 48])('vùng an toàn dưới %i vẫn giữ đủ chỗ cho bốn tab', async bottom => {
  mockDashboard([]);
  await render(
    <SafeAreaProvider initialMetrics={{
      frame: { x: 0, y: 0, width: 375, height: 812 },
      insets: { top: 44, bottom, left: 0, right: 0 },
    }}>
      <LayoutProvider>
        <AuthProvider><AppNavigator /></AuthProvider>
      </LayoutProvider>
    </SafeAreaProvider>,
  );
  const tabs = screen.getAllByRole('button', { name: /, tab/ });
  expect(tabs).toHaveLength(4);
  let list = tabs[0].parent;
  while (list && list.props.role !== 'tablist') list = list.parent;
  expect(list?.parent).toBeDefined();
  const bar = StyleSheet.flatten(list?.parent?.props.style);
  expect(bar.paddingBottom).toBeGreaterThanOrEqual(bottom);
  expect(bar.height - bar.paddingBottom - bar.paddingTop - bar.borderTopWidth).toBeGreaterThanOrEqual(48);
});

test('đồng hồ vẫn chạy khi lưu ghi nhanh thất bại rồi thử lại', async () => {
  const { insert } = mockDashboard([7]);
  insert.mockRejectedValueOnce(new Error('Mất kết nối'));
  await renderDashboard();
  await pressTimer('Bắt đầu phiên');
  await fireEvent.press(screen.getByRole('button', { name: 'Đi bộ 15 phút' }));
  const note = await screen.findByPlaceholderText('Ví dụ: đi bộ quanh công viên');
  await fireEvent.changeText(note, 'Đi bộ quanh sân');
  await advanceSeconds(10);
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu vận động' }));
  expect(await screen.findByText(/Chưa lưu được: Mất kết nối/)).toBeOnTheScreen();
  expect(note).toHaveDisplayValue('Đi bộ quanh sân');
  await advanceSeconds(1);
  await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByText('2 lần ghi')).toBeOnTheScreen();
  expect(insert).toHaveBeenCalledTimes(2);
  expect(insert.mock.calls[1][0]).toEqual(insert.mock.calls[0][0]);
  await fireEvent.press(screen.getByRole('button', { name: /^Trang chủ, tab/ }));
  expect(await screen.findByText('22 / 30 phút')).toBeOnTheScreen();
  expect(screen.getByText('00:00:11')).toBeOnTheScreen();
});

test('phiên nghỉ đang chạy được cách ly khi đổi tài khoản', async () => {
  const { insert } = mockDashboard([]);
  await renderDashboard();
  await pressTimer('Bắt đầu phiên');
  await pressTimer('Đứng nghỉ 5 phút');
  await advanceSeconds(40);
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Thiếu phiên đăng nhập kiểm thử');
  const authChange = jest.mocked(supabase.auth.onAuthStateChange).mock.calls[0][0];
  await act(async () => {
    await authChange('SIGNED_IN', { ...session, user: { ...session.user, id: 'tv1-other' } });
  });
  expect(await screen.findByRole('button', { name: 'Bắt đầu phiên' })).toBeOnTheScreen();
  await advanceSeconds(20);
  await act(async () => { await authChange('SIGNED_IN', session); });
  expect(await screen.findByText('00:04:00')).toBeOnTheScreen();
  expect(insert).not.toHaveBeenCalled();
});

function logNotification(url: string): Notifications.NotificationResponse {
  return {
    actionIdentifier: Notifications.DEFAULT_ACTION_IDENTIFIER,
    notification: {
      date: Date.now(),
      request: {
        identifier: 'nhac-ghi',
        trigger: null,
        content: {
          title: 'Ghi vận động', subtitle: null, body: null, categoryIdentifier: null, sound: null,
          threadIdentifier: null, data: { kind: 'open-log', url },
        },
      },
    },
  };
}

test.each(['breakflow', 'littlesteps'])('chạm thông báo %s mở đúng form và không tự lưu', async scheme => {
  const { insert } = mockDashboard([]);
  const listen = jest.spyOn(Linking, 'addEventListener');
  await renderDashboard();
  const respond = jest.mocked(Notifications.addNotificationResponseReceivedListener).mock.calls[0][0];
  await act(async () => { respond(logNotification(`${scheme}://log?prefillMinutes=15&activityType=walk`)); });
  const url = jest.mocked(ExpoLinking.openURL).mock.calls[0][0];
  expect(url).toBe('littlesteps://log?prefillMinutes=15&activityType=walk');
  // Mô phỏng hệ điều hành chuyển liên kết đã mở về React Navigation.
  const onUrl = listen.mock.calls.find(([event]) => event === 'url')?.[1];
  if (!onUrl) throw new Error('Chưa đăng ký nhận liên kết');
  await act(async () => { onUrl({ url }); });
  expect(await screen.findByDisplayValue('Đi bộ')).toBeOnTheScreen();
  expect(screen.getByLabelText('Thời lượng vận động, đơn vị phút')).toHaveDisplayValue('15');
  expect(insert).not.toHaveBeenCalled();
});

test.each(['thêm', 'sửa'])('mở liên kết khi đang %s vận động phải giữ bản nháp chờ xác nhận', async mode => {
  const { insert } = mockDashboard([8]);
  const listen = jest.spyOn(Linking, 'addEventListener');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await renderDashboard();
  await fireEvent.press(screen.getByRole('button', { name: /^Nhật ký, tab/ }));
  if (mode === 'sửa') {
    await fireEvent.press(screen.getByRole('tab', { name: 'Xem nhật ký' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Sửa' }));
    expect(await screen.findByText('Sửa vận động')).toBeOnTheScreen();
  }
  await fireEvent.changeText(await screen.findByPlaceholderText('Ví dụ: đi bộ quanh công viên'), 'Bản nháp');
  const onUrl = listen.mock.calls.find(([event]) => event === 'url')?.[1];
  if (!onUrl) throw new Error('Chưa đăng ký nhận liên kết');
  await act(async () => { onUrl({ url: 'littlesteps://log?prefillMinutes=5&activityType=stretch' }); });
  expect(screen.getByPlaceholderText('Ví dụ: đi bộ quanh công viên')).toHaveDisplayValue('Bản nháp');
  expect(alert.mock.calls[0][2]).toContainEqual({ text: 'Tiếp tục chỉnh sửa', style: 'cancel' });
  const discard = alert.mock.calls[0][2]?.find(button => button.text === 'Bỏ nội dung');
  expect(discard?.onPress).toBeDefined();
  await act(() => { discard?.onPress?.(); });
  expect(await screen.findByDisplayValue('Vươn vai')).toBeOnTheScreen();
  expect(screen.getByLabelText('Thời lượng vận động, đơn vị phút')).toHaveDisplayValue('5');
  expect(insert).not.toHaveBeenCalled();
});

test('mở app từ thông báo cũ chỉ chuyển liên kết một lần và xóa phản hồi đã xử lý', async () => {
  const { insert } = mockDashboard([]);
  jest.mocked(Notifications.getLastNotificationResponse).mockReturnValueOnce(
    logNotification('breakflow://log?prefillMinutes=5&activityType=stretch'),
  );
  await renderDashboard();
  expect(ExpoLinking.openURL).toHaveBeenCalledWith('littlesteps://log?prefillMinutes=5&activityType=stretch');
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(1);
  await screen.unmount();
  await renderDashboard();
  expect(ExpoLinking.openURL).toHaveBeenCalledTimes(1);
  expect(insert).not.toHaveBeenCalled();
});


test('Ghi nước là tab chính, Xem nhật ký có hai tab Vận động và Tập trung', async () => {
  mockDashboard([]);
  await renderDashboard();
  await fireEvent.press(screen.getByRole('button', { name: /^Nhật ký, tab/ }));
  expect(screen.getByRole('tab', { name: 'Ghi vận động', selected: true })).toBeOnTheScreen();
  expect(screen.queryByRole('tab', { name: 'Tập trung' })).toBeNull();
  await fireEvent.press(screen.getByRole('tab', { name: 'Ghi nước' }));
  expect(await screen.findByRole('tab', { name: 'Ghi nước', selected: true })).toBeOnTheScreen();
  expect(screen.getByLabelText('Lượng nước (ml)')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('tab', { name: 'Xem nhật ký' }));
  expect(await screen.findByRole('tab', { name: 'Vận động', selected: true })).toBeOnTheScreen();
  expect(screen.getByRole('tab', { name: 'Xem nhật ký', selected: true })).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('tab', { name: 'Tập trung' }));
  expect(await screen.findByRole('tab', { name: 'Tập trung', selected: true })).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('tab', { name: 'Ghi vận động' }));
  expect(await screen.findByRole('tab', { name: 'Ghi vận động', selected: true })).toBeOnTheScreen();
  expect(screen.queryByRole('tab', { name: 'Tập trung' })).toBeNull();
});

// [Widget] Chạm dòng "Nước uống" trên Widget mở littlesteps://log?openWaterLog=true.
async function openLink(listen: jest.SpyInstance, url: string) {
  const onUrl = listen.mock.calls.find(([event]) => event === 'url')?.[1];
  if (!onUrl) throw new Error('Chưa đăng ký nhận liên kết');
  await act(async () => { onUrl({ url }); });
}

test('liên kết Widget openWaterLog=true mở thẳng tab Nước uống, rời tab rồi quay lại thì về form ghi', async () => {
  mockDashboard([]);
  const listen = jest.spyOn(Linking, 'addEventListener');
  await renderDashboard();
  await openLink(listen, 'littlesteps://log?openWaterLog=true');
  expect(await screen.findByRole('tab', { name: 'Ghi nước', selected: true })).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole('button', { name: /^Trang chủ, tab/ }));
  await fireEvent.press(screen.getByRole('button', { name: /^Nhật ký, tab/ }));
  expect(await screen.findByRole('tab', { name: 'Ghi vận động', selected: true })).toBeOnTheScreen();

  // Tự đổi tab rồi chạm Widget lần nữa vẫn chuyển đúng tab Nước uống.
  await fireEvent.press(screen.getByRole('button', { name: /^Trang chủ, tab/ }));
  await openLink(listen, 'littlesteps://log?openWaterLog=true');
  expect(await screen.findByRole('tab', { name: 'Ghi nước', selected: true })).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('tab', { name: 'Ghi vận động' }));
  await openLink(listen, 'littlesteps://log?openWaterLog=true');
  expect(await screen.findByRole('tab', { name: 'Ghi nước', selected: true })).toBeOnTheScreen();
});

test('liên kết Widget openWaterLog=true khi đang ghi dở vận động phải hỏi trước khi bỏ nội dung', async () => {
  const { insert } = mockDashboard([]);
  const listen = jest.spyOn(Linking, 'addEventListener');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await renderDashboard();
  await fireEvent.press(screen.getByRole('button', { name: /^Nhật ký, tab/ }));
  await fireEvent.changeText(await screen.findByPlaceholderText('Ví dụ: đi bộ quanh công viên'), 'Bản nháp');
  await openLink(listen, 'littlesteps://log?openWaterLog=true');
  expect(screen.getByPlaceholderText('Ví dụ: đi bộ quanh công viên')).toHaveDisplayValue('Bản nháp');
  expect(alert.mock.calls[0][0]).toBe('Bạn có nội dung chưa lưu');
  const discard = alert.mock.calls[0][2]?.find(button => button.text === 'Bỏ nội dung');
  await act(() => { discard?.onPress?.(); });
  expect(await screen.findByRole('tab', { name: 'Ghi nước', selected: true })).toBeOnTheScreen();
  expect(insert).not.toHaveBeenCalled();
});
