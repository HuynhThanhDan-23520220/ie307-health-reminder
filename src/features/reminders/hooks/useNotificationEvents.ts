import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import * as ExpoLinking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import { handleNotificationResponse } from '../services/notification-actions';
import { ensureNotificationSetup } from '../services/notification-setup';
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

/** Gắn 1 lần ở cấp cao nhất, đồng bộ lịch từ server và mở đúng màn khi chạm thông báo. */
export function useNotificationEvents() {
  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    const autoSync = createAutoSync();
    let ready = false;
    let active = true;
    void ensureNotificationSetup().then(() => {
      if (!active) return;
      ready = true;
      void autoSync();
    }).catch(error => {
      console.warn('Không khởi tạo được thông báo trên thiết bị:', error instanceof Error ? error.message : String(error));
    });

    const appState = AppState.addEventListener('change', state => {
      if (state === 'active' && ready) void autoSync();
    });
    const received = Notifications.addNotificationReceivedListener(({ request }) => {
      if (request.content.data?.reminderType === 'water' && ready) void autoSync();
    });

    const initial = Notifications.getLastNotificationResponse();
    if (initial) {
      void openFromResponse(initial).catch(error => console.warn('Không mở được thông báo:', error));
      Notifications.clearLastNotificationResponse();
    }
    const subscription = Notifications.addNotificationResponseReceivedListener(response => {
      void openFromResponse(response).catch(error => console.warn('Không mở được thông báo:', error));
    });

    return () => {
      active = false;
      appState.remove();
      received.remove();
      subscription.remove();
    };
  }, []);
}
