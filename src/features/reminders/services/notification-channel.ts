import { isRunningInExpoGo } from 'expo';
import { Platform } from 'react-native';
import { REMINDER_CHANNEL_ID, REMINDER_SOUND, RESULT_CHANNEL_ID } from '../constants';

// Expo Go Android SDK 58: API tạo/đọc channel riêng có thể lỗi native
// (expo/expo#53907). Không truyền channelId để Expo Notifications tự chọn kênh mặc định.
// Development build/APK giữ nguyên channel LittleSteps.
export function getReminderChannelId(): string | undefined {
  return Platform.OS === 'android' && isRunningInExpoGo()
    ? undefined
    : REMINDER_CHANNEL_ID;
}

/** Kênh cho thông báo kết quả, tiếng ngắn mặc định. */
export function getResultChannelId(): string | undefined {
  return getReminderChannelId() && RESULT_CHANNEL_ID;
}

/** Expo Go không chứa file chuông của app nên phải dùng tiếng mặc định. */
export function getReminderSound(): string {
  return isRunningInExpoGo() ? 'default' : REMINDER_SOUND;
}

export function reminderChannelOptions(): { channelId?: string } {
  const channelId = getReminderChannelId();
  return channelId ? { channelId } : {};
}
