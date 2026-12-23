import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import {
  ACTION_DONE,
  ACTION_SNOOZE,
  ACTION_WATER_250,
  ACTION_WATER_500,
  LOG_DEEP_LINK,
  WATER_DEEP_LINK,
  SNOOZE_MINUTES,
} from '../src/features/reminders/constants';
import { AuthProvider } from '../src/features/auth/providers/AuthProvider';
import { handleNotificationResponse } from '../src/features/reminders/services/notification-actions';
import { supabase } from '../src/services/supabase';

jest.mock('expo-linking', () => ({
  createURL: jest.fn(() => 'littlesteps://auth/reset-password'),
  getInitialURL: jest.fn(async () => null),
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
}));

jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: jest.fn(async (_algo: string, value: string) =>
    require('crypto').createHash('sha256').update(value).digest('hex'),
  ),
}));

jest.mock('../src/services/supabase', () => ({
  supabase: {
    auth: {
      getSession: jest.fn(),
      onAuthStateChange: jest.fn(() => ({
        data: { subscription: { id: 'sub', callback: jest.fn(), unsubscribe: jest.fn() } },
      })),
      startAutoRefresh: jest.fn(),
      stopAutoRefresh: jest.fn(),
    },
    from: jest.fn(),
  },
}));

const session = {
  access_token: 'access',
  refresh_token: 'refresh',
  token_type: 'bearer' as const,
  expires_in: 3600,
  user: {
    id: 'notif-user-1',
    aud: 'authenticated',
    created_at: '',
    app_metadata: {},
    user_metadata: {},
  },
};

/** Tạo NotificationResponse giống expo-notifications giao cho listener/task. */
function makeResponse(
  actionIdentifier: string,
  date = 1_765_000_000_000,
  notificationId = 'rem:sched-1:5',
): Notifications.NotificationResponse {
  return {
    actionIdentifier,
    notification: {
      date,
      request: {
        identifier: notificationId,
        content: {
          title: 'Đến giờ giải lao rồi! 🧘',
          body: 'Đứng dậy vươn vai hoặc đi bộ vài phút nhé.',
          data: { kind: 'reminder', scheduleId: 'sched-1', userId: session.user.id },
        },
        trigger: null,
      },
    },
  } as unknown as Notifications.NotificationResponse;
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  jest.mocked(supabase.auth.getSession).mockResolvedValue({
    data: { session },
    error: null,
  });
});

test('thông báo nước không ghi nhầm hoạt động vận động', async () => {
  const response = makeResponse(ACTION_DONE);
  response.notification.request.content.data = { ...response.notification.request.content.data, reminderType: 'water' };
  expect(await handleNotificationResponse(response)).toBe(WATER_DEEP_LINK);
  expect(supabase.from).not.toHaveBeenCalled();
});

test('nút 250 ml ghi water_logs đúng nguồn, cùng thông báo không ghi thêm khi chọn 500 ml', async () => {
  const insert = jest.fn().mockResolvedValue({ error: null });
  jest.mocked(supabase.from).mockReturnValue({ insert } as unknown as ReturnType<typeof supabase.from>);
  const response = makeResponse(ACTION_WATER_250);
  response.notification.request.content.data = { ...response.notification.request.content.data, reminderType: 'water' };
  await handleNotificationResponse(response);
  await handleNotificationResponse({ ...response, actionIdentifier: ACTION_WATER_500 });
  expect(supabase.from).toHaveBeenCalledWith('water_logs');
  expect(supabase.from).not.toHaveBeenCalledWith('activities');
  expect(insert).toHaveBeenCalledTimes(1);
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({ amount_ml: 250, source: 'notification' }));
});

test('hai lượt hoãn khác nhau cùng lịch trong một ngày có request_id khác nhau', async () => {
  const insert = jest.fn().mockResolvedValue({ error: null });
  jest.mocked(supabase.from).mockReturnValue({ insert } as unknown as ReturnType<typeof supabase.from>);
  await handleNotificationResponse(makeResponse(ACTION_DONE, 1765000000000, 'snooze:sched-1'));
  await handleNotificationResponse(makeResponse(ACTION_DONE, 1765003600000, 'snooze:sched-1'));
  expect(insert).toHaveBeenCalledTimes(2);
  expect(insert.mock.calls[0][0].request_id).not.toBe(insert.mock.calls[1][0].request_id);
});

test('hai lượt nhắc thử khác nhau đều ghi 5 phút, giao lại cùng lượt không ghi thêm', async () => {
  const insert = jest.fn().mockResolvedValue({ error: null });
  jest.mocked(supabase.from).mockReturnValue({
    insert,
  } as unknown as ReturnType<typeof supabase.from>);

  const first = makeResponse(ACTION_DONE, 1_765_000_000_000, 'rem:test-first:0');
  const second = makeResponse(ACTION_DONE, 1_765_000_010_000, 'rem:test-second:0');
  await handleNotificationResponse(first);
  await handleNotificationResponse(second);
  await handleNotificationResponse(first);

  expect(insert).toHaveBeenCalledTimes(2);
  expect(insert.mock.calls[0][0].duration_minutes).toBe(5);
  expect(insert.mock.calls[0][0]).toMatchObject({ activity_type: 'stretch', source: 'notification' });
  expect(insert.mock.calls[1][0].duration_minutes).toBe(5);
  expect(insert.mock.calls[0][0].request_id).not.toBe(insert.mock.calls[1][0].request_id);
});

test('bấm Hoàn thành trên thông báo ghi 1 hoạt động 5 phút và bấm lặp với mã 23505 dùng cùng request_id', async () => {
  const insert = jest
    .fn()
    .mockResolvedValueOnce({ error: null })
    .mockResolvedValueOnce({ error: { code: '23505', message: 'duplicate key value' } });

  jest.mocked(supabase.from).mockReturnValue({
    insert,
  } as unknown as ReturnType<typeof supabase.from>);

  await handleNotificationResponse(makeResponse(ACTION_DONE));
  // Giả lập dấu "đã xử lý" bị mất (vd. 2 tiến trình chạy song song) → vẫn chặn trùng ở tầng DB.
  await AsyncStorage.clear();
  await handleNotificationResponse(makeResponse(ACTION_DONE));

  expect(insert).toHaveBeenCalledTimes(2);
  expect(insert.mock.calls[0][0].duration_minutes).toBe(5);
  expect(insert.mock.calls[0][0].request_id).toBe(insert.mock.calls[1][0].request_id);
  expect(Notifications.dismissNotificationAsync).toHaveBeenCalledWith('rem:sched-1:5');
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
    expect.objectContaining({
      identifier: 'result:rem:sched-1:5',
      content: expect.objectContaining({ title: 'Đã ghi nhận +5 phút vận động 🎉' }),
    }),
  );
});

test('cùng 1 lần bấm Hoàn thành được giao 2 lần (task nền + listener) chỉ ghi Nhật ký 1 lần', async () => {
  const insert = jest.fn().mockResolvedValue({ error: null });
  jest.mocked(supabase.from).mockReturnValue({
    insert,
  } as unknown as ReturnType<typeof supabase.from>);

  await handleNotificationResponse(makeResponse(ACTION_DONE));
  await handleNotificationResponse(makeResponse(ACTION_DONE));

  expect(insert).toHaveBeenCalledTimes(1);
});

test('Hoàn thành lúc mất mạng không báo thành công sai và cho phép bấm lại', async () => {
  const insert = jest
    .fn()
    .mockResolvedValueOnce({ error: { code: 'NETWORK', message: 'Network request failed' } })
    .mockResolvedValueOnce({ error: null });
  jest.mocked(supabase.from).mockReturnValue({
    insert,
  } as unknown as ReturnType<typeof supabase.from>);

  await handleNotificationResponse(makeResponse(ACTION_DONE));
  expect(Notifications.scheduleNotificationAsync).toHaveBeenLastCalledWith(
    expect.objectContaining({ content: expect.objectContaining({ title: 'Chưa lưu được hoạt động' }) }),
  );

  await handleNotificationResponse(makeResponse(ACTION_DONE));
  expect(insert).toHaveBeenCalledTimes(2);
});

test('bấm Hoãn 5 phút chỉ gỡ thông báo đang hiện, đặt nhắc lại 1 lần, giữ lịch lặp gốc và không ghi Nhật ký', async () => {
  const insert = jest.fn();
  jest.mocked(supabase.from).mockReturnValue({
    insert,
  } as unknown as ReturnType<typeof supabase.from>);

  const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);

  await handleNotificationResponse(makeResponse(ACTION_SNOOZE));

  expect(insert).not.toHaveBeenCalled();
  expect(Notifications.dismissNotificationAsync).toHaveBeenCalledWith('rem:sched-1:5');
  expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalled();
  expect(Notifications.cancelAllScheduledNotificationsAsync).not.toHaveBeenCalled();
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
    expect.objectContaining({
      identifier: 'snooze:sched-1',
      trigger: expect.objectContaining({
        type: 'date',
        date: 1_700_000_000_000 + SNOOZE_MINUTES * 60 * 1000,
      }),
    }),
  );
  nowSpy.mockRestore();
});

test('đọc được data dạng chuỗi JSON (dataString) mà task nền Android gửi tới', async () => {
  const response = makeResponse(ACTION_SNOOZE);
  const content = response.notification.request.content as unknown as Record<string, unknown>;
  content.dataString = JSON.stringify(content.data);
  delete content.data;

  await handleNotificationResponse(response);

  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
    expect.objectContaining({ identifier: 'snooze:sched-1' }),
  );
});

test('chạm thân thông báo trả về deep link mở Nhật ký', async () => {
  const url = await handleNotificationResponse(makeResponse(Notifications.DEFAULT_ACTION_IDENTIFIER));

  expect(url).toBe(LOG_DEEP_LINK);
});

test('đăng xuất hủy toàn bộ lời nhắc của tài khoản cũ', async () => {
  await render(<AuthProvider>{null}</AuthProvider>);
  const authCallback = jest.mocked(supabase.auth.onAuthStateChange).mock.calls[0][0];

  await act(async () => {
    authCallback('SIGNED_OUT', null);
  });

  expect(Notifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.dismissAllNotificationsAsync).toHaveBeenCalledTimes(1);
});
