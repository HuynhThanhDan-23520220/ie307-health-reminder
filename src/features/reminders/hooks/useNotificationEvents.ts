import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import * as ExpoLinking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import { handleNotificationResponse } from '../services/notification-actions';
import { ensureNotificationSetup } from '../services/notification-setup';
import { flushPendingRecords } from '../services/pending-records';
import { createAutoSync } from '../services/reminder-sync';

/**
 * Đổi deep link `littlesteps://log?...` sang URL đúng với môi trường đang chạy:
 * - Development build / APK: littlesteps://log?...
 * - Expo Go: exp://<máy>/--/log?... (Expo Go không mở được scheme littlesteps://)
 */
function toAppUrl(url: string) {
  const [path, query = ''] = url.replace(/^(?:littlesteps|breakflow):\/\//, '').split('?');
  const queryParams = Object.fromEntries(new URLSearchParams(query).entries());
  return ExpoLinking.createURL(path, { queryParams });
}

async function openFromResponse(response: Notifications.NotificationResponse) {
  // Nút Hoàn thành / Hoãn đã được listener ở index.js xử lý; ở đây chỉ lo việc chạm vào thân thông báo.
  if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
  const url = await handleNotificationResponse(response);
  if (url) await ExpoLinking.openURL(toAppUrl(url));
}

/**
 * Gắn 1 lần ở cấp cao nhất (trong AppNavigator).
 * - Xin quyền, tạo channel/category.
 * - Đồng bộ lịch nhắc từ Supabase khi đăng nhập/mở app và mỗi lần quay lại app.
 * - Mở đúng màn hình khi người dùng chạm vào thông báo (kể cả khi app đang tắt hẳn).
 */
export function useNotificationEvents(userId?: string) {
  useEffect(() => {
    if (Platform.OS === 'web') return undefined; // expo-notifications không hỗ trợ lịch nhắc trên web
    // AppNavigator chỉ hiện sau khi đăng nhập và tạo mới theo từng tài khoản → chạy ở đây là đúng lúc.
    const autoSync = createAutoSync(userId);
    let ready = false;
    let active = true;
    void ensureNotificationSetup().then(() => {
      if (!active) return;
      ready = true;
      void autoSync();
    }).catch(error => {
      console.warn("Không khởi tạo được thông báo trên thiết bị:", error instanceof Error ? error.message : String(error));
    });

    // Lần bấm Hoàn thành lúc app ở nền có thể chưa gửi được → gửi tiếp ngay khi vào lại app.
    const flush = () => void flushPendingRecords().catch(error => console.warn('Chưa gửi được bản ghi chờ:', error));
    flush();

    const appState = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      flush();
      if (ready) void autoSync();
    });

    // [TV3] Lịch nước theo khoảng chỉ đặt trước một số lần → mỗi lần nhận thì bổ sung các lần sau.
    const received = Notifications.addNotificationReceivedListener(({ request }) => {
      if (request.content.data?.reminderType === 'water' && ready) void autoSync();
    });

    // App bị tắt hẳn → người dùng chạm thông báo → app mở lên.
    const initial = Notifications.getLastNotificationResponse();
    if (initial) {
      void openFromResponse(initial).catch(error => console.warn("Không mở được thông báo:", error));
      Notifications.clearLastNotificationResponse();
    }

    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      void openFromResponse(response).catch(error => console.warn("Không mở được thông báo:", error));
    });
    return () => {
      active = false;
      appState.remove();
      received.remove();
      subscription.remove();
    };
  }, [userId]);
}
