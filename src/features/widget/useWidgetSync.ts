import { useEffect } from 'react';
import { AppState } from 'react-native';
import { requestWidgetRefresh } from './widget-sync';

/**
 * Giữ widget khớp với tài khoản đang đăng nhập:
 * - khi mở app / đăng nhập / đổi tài khoản;
 * - mỗi lần app quay lại từ nền (dữ liệu có thể đã đổi trên máy khác).
 * Các thao tác ghi trong app tự gọi cập nhật ở tầng repo/service.
 */
export function useWidgetSync(userId: string | undefined) {
  useEffect(() => {
    void requestWidgetRefresh();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void requestWidgetRefresh();
    });
    return () => subscription.remove();
  }, [userId]);
}
