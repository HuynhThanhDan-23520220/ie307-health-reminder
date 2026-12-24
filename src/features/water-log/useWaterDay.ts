import { useCallback, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import * as Notifications from 'expo-notifications';
import { readWaterDay } from './waterRepo';

export function useWaterDay(userId: string, offset = 0) {
  const [data, setData] = useState<Awaited<ReturnType<typeof readWaterDay>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const version = useRef(0);
  const loadedOffset = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const reload = useCallback(function load() {
    const current = ++version.current;
    clearTimeout(timer.current);
    // Giữ thanh tiến độ hiện tại trong lúc làm mới cùng một ngày để animation đi từ mức cũ lên mức mới.
    if (loadedOffset.current !== offset) {
      loadedOffset.current = offset;
      setData(null);
    }
    setLoading(true);
    setError('');
    void readWaterDay(userId, offset).then(result => {
      if (current !== version.current) return;
      setData(result);
      if (offset === 0) timer.current = setTimeout(load, Math.max(1, result.end.getTime() - Date.now()));
    }).catch(() => {
      if (current === version.current) setError('Không tải được nhật ký nước. Kiểm tra kết nối và thử lại.');
    }).finally(() => { if (current === version.current) setLoading(false); });
  }, [userId, offset]);
  useFocusEffect(useCallback(() => {
    reload();
    const app = AppState.addEventListener('change', state => { if (state === 'active') reload(); });
    const notifications = Platform.OS !== 'web' ? Notifications.addNotificationReceivedListener(({ request }) => {
      if (request.content.data?.kind === 'info' && request.content.data?.waterSaved === true) reload();
    }) : undefined;
    return () => { version.current++; clearTimeout(timer.current); app.remove(); notifications?.remove(); };
  }, [reload]));
  return { data, loading, error, reload };
}
