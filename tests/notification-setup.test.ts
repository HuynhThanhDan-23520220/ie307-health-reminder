import { isRunningInExpoGo } from 'expo';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { ACTION_DONE, ACTION_SNOOZE, REMINDER_CATEGORY_ID, REMINDER_CHANNEL_ID } from '../src/features/reminders/constants';
import {
  ensureNotificationSetup,
  openExactAlarmSettings,
  registerForegroundPresentation,
} from '../src/features/reminders/services/notification-setup';

jest.mock('expo', () => ({ ...jest.requireActual('expo'), isRunningInExpoGo: jest.fn(() => false) }));

beforeEach(() => {
  jest.mocked(isRunningInExpoGo).mockReturnValue(false);
  jest.clearAllMocks();
});

afterEach(() => {
  jest.restoreAllMocks();
});

test('Android xin quyền khi cần, tạo channel và đăng ký hai thao tác', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValueOnce({
    granted: false, canAskAgain: true,
  } as Notifications.NotificationPermissionsStatus);
  const result = await ensureNotificationSetup();
  expect(result).toEqual({ granted: true, exactAlarm: true });
  expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(REMINDER_CHANNEL_ID, expect.objectContaining({ sound: 'littlesteps_chime.wav' }));
  // Kênh kết quả tách riêng, không dùng chuông dài; kênh cũ được dọn.
  expect(jest.mocked(Notifications.setNotificationChannelAsync).mock.calls[1]).toEqual(['littlesteps-results', expect.not.objectContaining({ sound: expect.anything() })]);
  expect(Notifications.deleteNotificationChannelAsync).toHaveBeenCalledWith('breakflow-reminders');
  expect(Notifications.setNotificationCategoryAsync).toHaveBeenCalledWith(
    REMINDER_CATEGORY_ID,
    expect.arrayContaining([
      expect.objectContaining({ identifier: ACTION_DONE }),
      expect.objectContaining({ identifier: ACTION_SNOOZE }),
    ]),
  );
});

test('không hỏi lại khi bị từ chối vĩnh viễn và báo trạng thái báo thức chính xác', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValueOnce({
    granted: false, canAskAgain: false,
  } as Notifications.NotificationPermissionsStatus);
  jest.mocked(Notifications.getExactAlarmPermissionsAsync).mockResolvedValueOnce({
    granted: false,
  } as Awaited<ReturnType<typeof Notifications.getExactAlarmPermissionsAsync>>);
  expect(await ensureNotificationSetup()).toEqual({ granted: false, exactAlarm: false });
  expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  await openExactAlarmSettings();
  expect(Notifications.requestExactAlarmPermissionsAsync).toHaveBeenCalledTimes(1);
});

test('iOS chấp nhận quyền provisional và bỏ qua cài đặt báo thức Android', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValueOnce({
    granted: false, canAskAgain: false, ios: { status: Notifications.IosAuthorizationStatus.PROVISIONAL },
  } as Notifications.NotificationPermissionsStatus);
  expect(await ensureNotificationSetup()).toEqual({ granted: true, exactAlarm: true });
  await openExactAlarmSettings();
  expect(Notifications.setNotificationChannelAsync).not.toHaveBeenCalled();
  expect(Notifications.getExactAlarmPermissionsAsync).not.toHaveBeenCalled();
  expect(Notifications.requestExactAlarmPermissionsAsync).not.toHaveBeenCalled();
});

test('vẫn trả kết quả khi Android không hỗ trợ kiểm tra báo thức chính xác', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.mocked(Notifications.getExactAlarmPermissionsAsync).mockRejectedValueOnce(new Error('Không hỗ trợ'));
  expect(await ensureNotificationSetup()).toEqual({ granted: true, exactAlarm: true });
});

test('đăng ký hiển thị banner khi ứng dụng đang mở', async () => {
  registerForegroundPresentation();
  const handler = jest.mocked(Notifications.setNotificationHandler).mock.calls[0][0];
  const behavior = await handler!.handleNotification({} as Notifications.Notification);
  expect(behavior).toEqual(expect.objectContaining({ shouldShowBanner: true, shouldShowList: true }));
});


test('gọi khởi tạo đồng thời chỉ tạo channel và category một lần; có thể thử lại sau lỗi', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.mocked(Notifications.setNotificationChannelAsync).mockRejectedValueOnce(new Error('Native failure'));
  const first = ensureNotificationSetup();
  const second = ensureNotificationSetup();
  expect(second).toBe(first);
  await expect(first).rejects.toThrow('Native failure');
  expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledTimes(1);
  await expect(ensureNotificationSetup()).resolves.toEqual({ granted: true, exactAlarm: true });
  expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledTimes(3);
});


test('Expo Go Android bỏ qua API channel lỗi native nhưng vẫn đăng ký category và xin quyền', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.mocked(isRunningInExpoGo).mockReturnValue(true);
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValueOnce({
    granted: false, canAskAgain: true,
  } as Notifications.NotificationPermissionsStatus);
  expect(await ensureNotificationSetup()).toEqual({ granted: true, exactAlarm: true });
  expect(Notifications.setNotificationChannelAsync).not.toHaveBeenCalled();
  expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.setNotificationCategoryAsync).toHaveBeenCalledTimes(2);
});
