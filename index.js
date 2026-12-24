import { registerRootComponent } from 'expo';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import App from './App';
import { REMINDER_ACTION_TASK } from './src/features/reminders/constants';
import { handleNotificationResponse } from './src/features/reminders/services/notification-actions';
import { registerForegroundPresentation } from './src/features/reminders/services/notification-setup';
import { getLittleStepsWidget } from './src/features/widget/widget-native';

/**
 * [TV4] PHẢI đăng ký ở file entry, NGOÀI mọi component, TRƯỚC registerRootComponent,
 * để chạy được cả khi app được hệ điều hành đánh thức ngầm (không có giao diện).
 */
if (Platform.OS !== 'web') {
  // Banner vẫn hiện khi app đang mở.
  registerForegroundPresentation();

  // Android: bấm nút trên thông báo lúc app ở nền hoặc đã tắt → hệ điều hành chạy task này.
  TaskManager.defineTask(REMINDER_ACTION_TASK, async ({ data, error }) => {
    if (error || !data || typeof data !== 'object' || !('actionIdentifier' in data)) return;
    await handleNotificationResponse(data);
  });
  Notifications.registerTaskAsync(REMINDER_ACTION_TASK).catch(() => {
    // Expo Go / web có thể không hỗ trợ task nền; listener bên dưới vẫn xử lý khi app còn chạy.
  });

  // App đang chạy (foreground hoặc nền) và iOS: bấm nút được giao tới listener này.
  // Đăng ký ở đây (không phải trong component) để nhận cả response iOS giao lại khi đánh thức app ngầm.
  Notifications.addNotificationResponseReceivedListener((response) => {
    if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) {
      void handleNotificationResponse(response);
    }
  });

  // [Widget] Đăng ký giao diện widget màn hình chính với hệ điều hành ngay khi app khởi động,
  // kể cả khi app được đánh thức ngầm. Expo Go không có widget: hàm tự bỏ qua, không lỗi.
  getLittleStepsWidget();
}

registerRootComponent(App);
