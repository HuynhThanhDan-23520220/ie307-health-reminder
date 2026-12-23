import * as Notifications from 'expo-notifications';
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import { Platform } from 'react-native';
import {
  ACTION_DONE,
  ACTION_SNOOZE,
  ACTION_WATER_250,
  ACTION_WATER_500,
  REMINDER_CATEGORY_ID,
  OLD_CHANNEL_IDS,
  REMINDER_CHANNEL_NAME,
  REMINDER_SOUND,
  RESULT_CHANNEL_NAME,
  WATER_REMINDER_CATEGORY_ID,
} from '../constants';
import { getReminderChannelId, getResultChannelId } from './notification-channel';

export type NotificationReadiness = {
  /** Người dùng cho phép hiện thông báo. */
  granted: boolean;
  /** Android 12+: được phép đặt báo thức chính xác (đúng giờ, kể cả khi máy ngủ). iOS luôn true. */
  exactAlarm: boolean;
};

/**
 * Cách hiển thị thông báo khi app ĐANG MỞ. Mặc định expo-notifications ẩn thông báo lúc app ở foreground,
 * nên phải khai báo để banner vẫn hiện (người dùng vẫn bấm được 2 nút).
 * Gọi ở index.js, ngoài mọi component.
 */
export function registerForegroundPresentation() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

async function isExactAlarmAllowed() {
  if (Platform.OS !== 'android') return true;
  try {
    return (await Notifications.getExactAlarmPermissionsAsync()).granted;
  } catch {
    return true; // Bản thư viện/thiết bị không hỗ trợ kiểm tra → không hiện cảnh báo.
  }
}

/**
 * Gọi khi mở app (và trước khi đặt lịch). Gọi lại nhiều lần vẫn an toàn.
 * - Xin quyền thông báo (Android 13+ / iOS).
 * - Android: tạo channel.
 * - Cả 2 nền tảng: đăng ký category chứa 2 nút Hoàn thành / Hoãn.
 */
let setupInFlight: Promise<NotificationReadiness> | null = null;

export function ensureNotificationSetup(): Promise<NotificationReadiness> {
  if (!setupInFlight) {
    setupInFlight = performNotificationSetup().finally(() => { setupInFlight = null; });
  }
  return setupInFlight;
}

async function performNotificationSetup(): Promise<NotificationReadiness> {
  const channelId = getReminderChannelId();
  if (Platform.OS === 'android' && channelId) {
    await Notifications.setNotificationChannelAsync(channelId, {
      name: REMINDER_CHANNEL_NAME,
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 400, 200, 400, 200, 400],
      sound: REMINDER_SOUND,
    });
    await Notifications.setNotificationChannelAsync(getResultChannelId()!, {
      name: RESULT_CHANNEL_NAME,
      importance: AndroidImportance.DEFAULT,
    });
    // Kênh cũ dùng tiếng mặc định; xóa để Cài đặt của máy không hiện 2 kênh nhắc.
    await Promise.all(OLD_CHANNEL_IDS.map((id) => Notifications.deleteNotificationChannelAsync(id).catch(() => undefined)));
  }

  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && permission.canAskAgain) {
    permission = await Notifications.requestPermissionsAsync();
  }
  const granted =
    permission.granted ||
    permission.ios?.status === IosAuthorizationStatus.PROVISIONAL;

  await Notifications.setNotificationCategoryAsync(REMINDER_CATEGORY_ID, [
    // opensAppToForeground: false → bấm nút xử lý ngầm, không mở app.
    { identifier: ACTION_DONE, buttonTitle: '✅ Hoàn thành', options: { opensAppToForeground: false } },
    { identifier: ACTION_SNOOZE, buttonTitle: '⏰ Hoãn', options: { opensAppToForeground: false } },
  ]);
  await Notifications.setNotificationCategoryAsync(WATER_REMINDER_CATEGORY_ID, [
    { identifier: ACTION_WATER_250, buttonTitle: '250 ml', options: { opensAppToForeground: false } },
    { identifier: ACTION_WATER_500, buttonTitle: '500 ml', options: { opensAppToForeground: false } },
    { identifier: ACTION_SNOOZE, buttonTitle: '⏰ Hoãn', options: { opensAppToForeground: false } },
  ]);

  return { granted, exactAlarm: await isExactAlarmAllowed() };
}

/** Mở trang cài đặt "Báo thức & lời nhắc" của Android để người dùng bật exact alarm. */
export async function openExactAlarmSettings() {
  if (Platform.OS !== 'android') return;
  await Notifications.requestExactAlarmPermissionsAsync();
}
