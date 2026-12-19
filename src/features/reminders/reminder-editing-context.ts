import { createContext } from 'react';

/**
 * [TV4] Báo cho AppNavigator biết màn Lịch nhắc đang mở khung "Sửa lịch nhắc".
 * Khi đang sửa mà người dùng bấm sang tab khác, AppNavigator hỏi trước khi rời
 * (giống cách tab Nhật ký làm với ActivityEditingContext).
 * - editing: true khi khung sửa đang mở.
 * - discard: đóng khung sửa, bỏ thay đổi chưa lưu.
 */
export const ReminderEditingContext = createContext<(editing: boolean, discard?: () => void) => void>(() => {});
