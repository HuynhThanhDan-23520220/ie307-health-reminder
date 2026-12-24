/**
 * [TV4] Hằng số dùng chung cho Lịch nhắc & Notification Actions (expo-notifications).
 * Đổi giá trị ở đây, không viết cứng chuỗi ID rải rác trong code.
 */
/**
 * Android khóa âm thanh của channel ngay khi tạo, muốn đổi chuông phải dùng ID mới.
 * Đổi file chuông lần nữa thì tăng số v2 → v3 và thêm ID cũ vào OLD_CHANNEL_IDS.
 */
export const REMINDER_CHANNEL_ID = 'littlesteps-reminders-v2';
export const OLD_CHANNEL_IDS = ['breakflow-reminders'];
/** Kênh riêng cho thông báo kết quả ("Đã ghi nhận..."), để không phát lại chuông dài. */
export const RESULT_CHANNEL_ID = 'littlesteps-results';
export const RESULT_CHANNEL_NAME = 'Kết quả ghi nhận';
/** Chuông riêng ~22 giây (iOS giới hạn 30 giây). Khai báo trong app.json → plugin expo-notifications. */
export const REMINDER_SOUND = 'littlesteps_chime.wav';
export const REMINDER_CHANNEL_NAME = 'Nhắc vận động giữa giờ';

/** Category chứa 2 nút hành động. Dùng chung cho Android và iOS, phải trùng giữa setup và lúc tạo thông báo. */
export const REMINDER_CATEGORY_ID = 'breakflow-reminder';
export const WATER_REMINDER_CATEGORY_ID = 'breakflow-water-reminder';
/** Thẻ phiên tập trung nằm ở Trang chủ. */
export const HOME_DEEP_LINK = 'littlesteps://home';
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
/** Chưa bấm gì thì nhắc lại sau 2 và 4 phút, rồi thôi. */
export const REPEAT_AFTER_MINUTES = [2, 4];
/** iOS giữ tối đa 64 thông báo chờ mỗi app; chừa 4 chỗ cho phiên tập trung và lượt hoãn mới. */
export const MAX_PENDING_NOTIFICATIONS = 60;
/** Số mốc nhắc gần nhất được đặt sẵn lần nhắc lại. */
export const MAX_REPEATED_OCCURRENCES = 5;
/** Nút "Nhắc thử" trên màn hình Lịch nhắc. */
export const TEST_REMINDER_SECONDS = 10;

/** Tiền tố ID thông báo trên máy, để tìm/hủy đúng lịch của một schedule. */
export const reminderNotificationId = (scheduleId: string, isoDay: number) => `rem:${scheduleId}:${isoDay}`;
export const snoozeNotificationId = (scheduleId: string) => `snooze:${scheduleId}`;
/** Lần nhắc lại thứ `order` của mốc nhắc `occurrence` (ms). */
export const repeatNotificationId = (scheduleId: string, occurrence: number, order: number) => `nag:${scheduleId}:${occurrence}:${order}`;
/** Thông báo kết quả sau khi bấm nút. ID cố định theo thông báo gốc → xử lý lặp chỉ thay thế, không hiện 2 lần. */
export const resultNotificationId = (notificationId: string) => `result:${notificationId}`;

/** Deep link dùng cấu hình sẵn trong src/app/linking.ts của TV1. */
export const LOG_DEEP_LINK = `littlesteps://log?prefillMinutes=${QUICK_DONE_MINUTES}&activityType=stretch`;
