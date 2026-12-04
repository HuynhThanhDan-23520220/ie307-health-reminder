import notifee, { EventType } from '@notifee/react-native';
import { act, render } from '@testing-library/react-native';
import {
  ACTION_DONE,
  ACTION_SNOOZE,
  LOG_DEEP_LINK,
  SNOOZE_MINUTES,
} from '../src/features/reminders/constants';
import { AuthProvider } from '../src/features/auth/providers/AuthProvider';
import { handleNotificationEvent } from '../src/features/reminders/services/notification-actions';
import { supabase } from '../src/services/supabase';

jest.mock('expo-linking', () => ({
  createURL: jest.fn(() => 'breakflow://auth/reset-password'),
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

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(supabase.auth.getSession).mockResolvedValue({
    data: { session },
    error: null,
  });
});

test('bấm Hoàn thành trên thông báo ghi 1 hoạt động 5 phút và bấm lặp với mã 23505 dùng cùng request_id', async () => {
  const insert = jest
    .fn()
    .mockResolvedValueOnce({ error: null })
    .mockResolvedValueOnce({ error: { code: '23505', message: 'duplicate key value' } });

  jest.mocked(supabase.from).mockReturnValue({
    insert,
  } as unknown as ReturnType<typeof supabase.from>);

  const event = {
    type: EventType.ACTION_PRESS,
    detail: {
      pressAction: { id: ACTION_DONE },
      notification: {
        id: 'rem:sched-1:5',
        data: { kind: 'reminder', scheduleId: 'sched-1', userId: session.user.id },
      },
    },
  };

  await handleNotificationEvent(event);
  await handleNotificationEvent(event);

  expect(insert).toHaveBeenCalledTimes(2);
  expect(insert.mock.calls[0][0].duration_minutes).toBe(5);
  expect(insert.mock.calls[0][0].request_id).toBe(insert.mock.calls[1][0].request_id);
  expect(notifee.cancelDisplayedNotification).toHaveBeenCalledWith('rem:sched-1:5');
  expect(notifee.displayNotification).toHaveBeenCalledWith(
    expect.objectContaining({
      title: 'Đã ghi nhận +5 phút vận động 🎉',
    }),
  );
});

test('bấm Hoãn 5 phút chỉ gỡ thông báo đang hiện, đặt nhắc lại 1 lần, giữ lịch lặp gốc và không ghi Nhật ký', async () => {
  const insert = jest.fn();
  jest.mocked(supabase.from).mockReturnValue({
    insert,
  } as unknown as ReturnType<typeof supabase.from>);

  const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);

  await handleNotificationEvent({
    type: EventType.ACTION_PRESS,
    detail: {
      pressAction: { id: ACTION_SNOOZE },
      notification: {
        id: 'rem:sched-1:5',
        data: { kind: 'reminder', scheduleId: 'sched-1', userId: session.user.id },
      },
    },
  });

  expect(insert).not.toHaveBeenCalled();
  expect(notifee.cancelDisplayedNotification).toHaveBeenCalledWith('rem:sched-1:5');
  expect(notifee.cancelTriggerNotifications).not.toHaveBeenCalled();
  expect(notifee.cancelAllNotifications).not.toHaveBeenCalled();
  expect(notifee.createTriggerNotification).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'snooze:sched-1' }),
    expect.objectContaining({
      timestamp: 1_700_000_000_000 + SNOOZE_MINUTES * 60 * 1000,
    }),
  );
  const triggerArg = jest.mocked(notifee.createTriggerNotification).mock.calls[0][1];
  expect('repeatFrequency' in triggerArg).toBe(false);
  nowSpy.mockRestore();
});

test('chạm thân thông báo trả về deep link mở Nhật ký', async () => {
  const url = await handleNotificationEvent({
    type: EventType.PRESS,
    detail: {
      notification: {
        id: 'rem:sched-1:5',
        data: { kind: 'reminder', scheduleId: 'sched-1', userId: session.user.id },
      },
    },
  });

  expect(url).toBe(LOG_DEEP_LINK);
});

test('đăng xuất hủy toàn bộ lời nhắc của tài khoản cũ', async () => {
  await render(<AuthProvider>{null}</AuthProvider>);
  const authCallback = jest.mocked(supabase.auth.onAuthStateChange).mock.calls[0][0];

  await act(async () => {
    authCallback('SIGNED_OUT', null);
  });

  expect(notifee.cancelAllNotifications).toHaveBeenCalledTimes(1);
});
