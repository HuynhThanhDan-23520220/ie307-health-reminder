import { act, renderHook, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import * as Linking from 'expo-linking';
import { AppState, Platform } from 'react-native';
import { useNotificationEvents } from '../src/features/reminders/hooks/useNotificationEvents';
import { handleNotificationResponse } from '../src/features/reminders/services/notification-actions';
import { ensureNotificationSetup } from '../src/features/reminders/services/notification-setup';
import { ACTION_DONE } from '../src/features/reminders/constants';

jest.mock('expo-linking', () => ({
  createURL: jest.fn(() => 'littlesteps://log?prefillMinutes=5'),
  openURL: jest.fn(async () => true),
}));
jest.mock('../src/features/reminders/services/notification-actions', () => ({
  handleNotificationResponse: jest.fn(),
}));
jest.mock('../src/features/reminders/services/notification-setup', () => ({
  ensureNotificationSetup: jest.fn(async () => ({ granted: true, exactAlarm: true })),
}));

const mockFlush = jest.fn(async () => undefined);
jest.mock('../src/features/reminders/services/pending-records', () => ({
  flushPendingRecords: () => mockFlush(),
}));
const mockAutoSync = jest.fn(async () => undefined);
jest.mock('../src/features/reminders/services/reminder-sync', () => ({
  createAutoSync: () => () => mockAutoSync(),
}));

const response = (actionIdentifier: string) => ({ actionIdentifier }) as Notifications.NotificationResponse;

beforeEach(() => {
  jest.clearAllMocks();
});

afterEach(() => {
  jest.restoreAllMocks();
});

test('mở liên kết từ thông báo lúc khởi động và xóa phản hồi đã nhận', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const initial = response(Notifications.DEFAULT_ACTION_IDENTIFIER);
  jest.mocked(Notifications.getLastNotificationResponse).mockReturnValueOnce(initial);
  jest.mocked(handleNotificationResponse).mockResolvedValueOnce('littlesteps://log?prefillMinutes=5');
  const { unmount } = await renderHook(() => useNotificationEvents());
  await waitFor(() => expect(Linking.openURL).toHaveBeenCalledTimes(1));
  expect(ensureNotificationSetup).toHaveBeenCalledTimes(1);
  expect(handleNotificationResponse).toHaveBeenCalledWith(initial);
  expect(Linking.createURL).toHaveBeenCalledWith('log', { queryParams: { prefillMinutes: '5' } });
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(1);
  const subscription = jest.mocked(Notifications.addNotificationResponseReceivedListener).mock.results[0].value;
  await unmount();
  expect(subscription.remove).toHaveBeenCalledTimes(1);
});

test('chạm thông báo khi app đang mở và bỏ qua nút thao tác ở listener này', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  jest.mocked(handleNotificationResponse).mockResolvedValueOnce('breakflow://log?prefillMinutes=5');
  await renderHook(() => useNotificationEvents());
  const listener = jest.mocked(Notifications.addNotificationResponseReceivedListener).mock.calls[0][0];
  await act(async () => { listener(response(ACTION_DONE)); });
  expect(handleNotificationResponse).not.toHaveBeenCalled();
  await act(async () => { listener(response(Notifications.DEFAULT_ACTION_IDENTIFIER)); });
  await waitFor(() => expect(Linking.openURL).toHaveBeenCalledTimes(1));
  expect(Linking.createURL).toHaveBeenCalledWith('log', { queryParams: { prefillMinutes: '5' } });
});

test('web không đăng ký thông báo', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  await renderHook(() => useNotificationEvents());
  expect(ensureNotificationSetup).not.toHaveBeenCalled();
  expect(Notifications.addNotificationResponseReceivedListener).not.toHaveBeenCalled();
});


test('Android: lỗi khởi tạo channel không tạo unhandled rejection khi mở app', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.mocked(ensureNotificationSetup).mockRejectedValueOnce(new Error('setNotificationChannelAsync: NullPointerException'));
  await renderHook(() => useNotificationEvents());
  await waitFor(() => expect(warn).toHaveBeenCalledWith(
    expect.stringContaining('Không khởi tạo được thông báo'),
    expect.stringContaining('NullPointerException'),
  ));
  expect(Notifications.addNotificationResponseReceivedListener).toHaveBeenCalledTimes(1);
});

test('tự đồng bộ sau khi vào app và mỗi lần app quay lại foreground, dừng khi rời app', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  const remove = jest.fn();
  const listen = jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove } as never);
  const { unmount } = await renderHook(() => useNotificationEvents());
  await waitFor(() => expect(mockAutoSync).toHaveBeenCalledTimes(1));
  const onChange = listen.mock.calls[0][1];
  expect(mockFlush).toHaveBeenCalledTimes(1);
  onChange('background');
  expect(mockAutoSync).toHaveBeenCalledTimes(1);
  onChange('active');
  expect(mockFlush).toHaveBeenCalledTimes(2);
  expect(mockAutoSync).toHaveBeenCalledTimes(2);
  await unmount();
  expect(remove).toHaveBeenCalledTimes(1);
});

test('không đồng bộ nếu chưa khởi tạo được kênh/nút thông báo', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.mocked(ensureNotificationSetup).mockRejectedValueOnce(new Error('channel'));
  await renderHook(() => useNotificationEvents());
  await waitFor(() => expect(console.warn).toHaveBeenCalled());
  expect(mockAutoSync).not.toHaveBeenCalled();
});
