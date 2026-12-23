import * as Notifications from 'expo-notifications';
import { listReminders, type ReminderSchedule } from '../src/features/reminders/services/reminder-api';
import { applySchedule, cancelAllReminders } from '../src/features/reminders/services/reminder-scheduler';
import { AUTO_SYNC_INTERVAL_MS, createAutoSync, syncRemindersFromServer } from '../src/features/reminders/services/reminder-sync';

jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid' }));
jest.mock('../src/services/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('../src/features/reminders/services/reminder-api', () => ({ listReminders: jest.fn() }));

const lich = (id: string, extra: Partial<ReminderSchedule> = {}): ReminderSchedule =>
  ({ id, user_id: 'u', local_time: '09:00:00', days_of_week: [1], enabled: true, ...extra });

// Bộ thông báo giả lập trên máy: đặt/hủy thật sự thay đổi danh sách.
let device: Set<string>;
const ids = () => [...device].sort();

beforeEach(() => {
  jest.clearAllMocks();
  device = new Set();
  jest.mocked(Notifications.scheduleNotificationAsync).mockImplementation(async (r) => { device.add(r.identifier!); return r.identifier!; });
  jest.mocked(Notifications.cancelScheduledNotificationAsync).mockImplementation(async (id) => { device.delete(id); });
  jest.mocked(Notifications.cancelAllScheduledNotificationsAsync).mockImplementation(async () => { device.clear(); });
  jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockImplementation(async () =>
    [...device].map((identifier) => ({ identifier })) as Notifications.NotificationRequest[]);
});

test('thêm lịch mới, hủy lịch đã xóa, giữ lượt hoãn, nhắc thử và thông báo của phiên tập trung', async () => {
  device = new Set(['rem:a:1', 'rem:xoa:1', 'snooze:a', 'snooze:xoa', 'rem:test-1:0', 'focus:u']);
  jest.mocked(listReminders).mockResolvedValue([lich('a'), lich('b')]);
  expect((await syncRemindersFromServer()).error).toBeNull();
  expect(ids()).toEqual(['focus:u', 'rem:a:1', 'rem:b:1', 'rem:test-1:0', 'snooze:a']);
  expect(Notifications.cancelAllScheduledNotificationsAsync).not.toHaveBeenCalled();
  expect(Notifications.dismissNotificationAsync).not.toHaveBeenCalled();
});

test('lịch bị tắt từ máy khác thì hủy cả lịch tuần lẫn lượt hoãn', async () => {
  device = new Set(['rem:a:1', 'snooze:a']);
  jest.mocked(listReminders).mockResolvedValue([lich('a', { enabled: false })]);
  await syncRemindersFromServer();
  expect(ids()).toEqual([]);
});

test('mất mạng: không động vào lịch đang có trên máy', async () => {
  device = new Set(['rem:a:1']);
  jest.mocked(listReminders).mockRejectedValue(new Error('Network request failed'));
  await expect(syncRemindersFromServer()).rejects.toThrow('Network');
  expect(ids()).toEqual(['rem:a:1']);
});

test('sửa lịch trong lúc đang tải: bỏ danh sách cũ và tải lại', async () => {
  jest.mocked(listReminders)
    .mockImplementationOnce(async () => { void applySchedule(lich('a', { enabled: false })); return [lich('a')]; })
    .mockResolvedValueOnce([lich('a', { enabled: false })]);
  await syncRemindersFromServer();
  expect(listReminders).toHaveBeenCalledTimes(2);
  expect(ids()).toEqual([]);
});

test('đăng xuất trong lúc đang tải: không đặt lại lịch của tài khoản cũ', async () => {
  jest.mocked(listReminders).mockImplementationOnce(async () => { void cancelAllReminders(); return [lich('a')]; });
  await syncRemindersFromServer();
  expect(ids()).toEqual([]);
});

test('đăng xuất khi đang đặt dở: dừng lại và dọn sạch', async () => {
  jest.mocked(listReminders).mockResolvedValue([lich('a', { days_of_week: [1, 2, 3] })]);
  let logout: Promise<void> | undefined;
  jest.mocked(Notifications.scheduleNotificationAsync).mockImplementation(async (r) => {
    device.add(r.identifier!);
    logout ??= cancelAllReminders();
    return r.identifier!;
  });
  await syncRemindersFromServer();
  await logout;
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
  expect(ids()).toEqual([]);
});

test('đồng bộ ngầm: giãn cách 1 phút sau khi thành công, lỗi thì lần sau thử lại ngay', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
  try {
    const autoSync = createAutoSync();
    jest.mocked(listReminders).mockRejectedValueOnce(new Error('offline')).mockResolvedValue([]);
    await autoSync();
    expect(warn).toHaveBeenCalledTimes(1);
    await autoSync();
    await autoSync();
    expect(listReminders).toHaveBeenCalledTimes(2);
    now.mockReturnValue(1_000_000 + AUTO_SYNC_INTERVAL_MS);
    await autoSync();
    expect(listReminders).toHaveBeenCalledTimes(3);
  } finally { warn.mockRestore(); now.mockRestore(); }
});
