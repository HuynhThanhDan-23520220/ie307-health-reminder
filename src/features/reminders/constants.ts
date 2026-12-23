/**
 * [TV4] Hằng số dùng chung cho Lịch nhắc & Notification Actions (expo-notifications).
 * Đổi giá trị ở đây, không viết cứng chuỗi ID rải rác trong code.
 */
export const REMINDER_CHANNEL_ID = 'breakflow-reminders';
export const REMINDER_CHANNEL_NAME = 'Nhắc vận động giữa giờ';

/** Category chứa 2 nút hành động. Dùng chung cho Android và iOS, phải trùng giữa setup và lúc tạo thông báo. */
export const REMINDER_CATEGORY_ID = 'breakflow-reminder';
export const WATER_REMINDER_CATEGORY_ID = 'breakflow-water-reminder';
export const WATER_DEEP_LINK = 'littlesteps://log?openWaterLog=true';

/** ID của 2 nút (actionIdentifier trong NotificationResponse). */
export const ACTION_DONE = 'done';
export const ACTION_SNOOZE = 'snooze';
export const ACTION_WATER_250 = 'water-250';
export const ACTION_WATER_500 = 'water-500';

/** Tên task nền: chạy khi bấm nút trên thông báo lúc app ở nền hoặc đã tắt (Android). */
export const REMINDER_ACTION_TASK = 'breakflow-reminder-action';

export const SNOOZE_MINUTES = 5;
/** Số phút vận động được ghi khi bấm "Hoàn thành" ngay trên thông báo. */
export const QUICK_DONE_MINUTES = 5;
/** Nút "Nhắc thử" trên màn hình Lịch nhắc. */
export const TEST_REMINDER_SECONDS = 10;

/** Tiền tố ID thông báo trên máy, để tìm/hủy đúng lịch của một schedule. */
export const reminderNotificationId = (scheduleId: string, isoDay: number) => `rem:${scheduleId}:${isoDay}`;
export const snoozeNotificationId = (scheduleId: string) => `snooze:${scheduleId}`;
/** Thông báo kết quả sau khi bấm nút. ID cố định theo thông báo gốc → xử lý lặp chỉ thay thế, không hiện 2 lần. */
export const resultNotificationId = (notificationId: string) => `result:${notificationId}`;

/** Deep link dùng cấu hình sẵn trong src/app/linking.ts của TV1. */
export const LOG_DEEP_LINK = `littlesteps://log?prefillMinutes=${QUICK_DONE_MINUTES}&activityType=stretch`;
