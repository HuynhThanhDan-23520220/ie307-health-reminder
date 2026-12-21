import * as Notifications from 'expo-notifications';
import {
  REMINDER_CATEGORY_ID,
  SNOOZE_MINUTES,
  snoozeNotificationId,
} from '../src/features/reminders/constants';
import {
  applySchedule,
  cancelAllReminders,
  nextOccurrence,
  scheduleSnooze,
  scheduleTestReminder,
  toExpoWeekday,
} from '../src/features/reminders/services/reminder-scheduler';

jest.mock('expo-crypto', () => {
  let sequence = 0;
  return { randomUUID: () => `test-uuid-${++sequence}` };
});

beforeEach(() => {
  jest.clearAllMocks();
});

describe('nextOccurrence', () => {
  test('giữ nguyên ngày hôm nay nếu giờ nhắc chưa tới', () => {
    // Thứ Hai 07/12/2026 lúc 08:00
    const now = new Date(2026, 11, 7, 8, 0, 0);
    const next = new Date(nextOccurrence('09:30:00', 1, now));

    expect(next.getFullYear()).toBe(2026);
    expect(next.getMonth()).toBe(11);
    expect(next.getDate()).toBe(7);
    expect(next.getHours()).toBe(9);
    expect(next.getMinutes()).toBe(30);
  });

  test('đẩy sang tuần sau (+7 ngày) nếu giờ nhắc hôm nay đã qua', () => {
    // Thứ Hai 07/12/2026 lúc 10:00 -> giờ nhắc 09:00 đã qua
    const now = new Date(2026, 11, 7, 10, 0, 0);
    const next = new Date(nextOccurrence('09:00:00', 1, now));

    expect(next.getDate()).toBe(14);
    expect(next.getHours()).toBe(9);
    expect(next.getMinutes()).toBe(0);
  });

  test('xử lý đúng Chủ nhật (isoDay = 7) khi now.getDay() === 0', () => {
    // Chủ nhật 06/12/2026 lúc 10:00
    const sunday = new Date(2026, 11, 6, 10, 0, 0);
    const next = new Date(nextOccurrence('12:00:00', 7, sunday));

    expect(next.getDate()).toBe(6);
    expect(next.getHours()).toBe(12);
  });
});

describe('toExpoWeekday', () => {
  test('đổi isoDay (1 = Thứ Hai) sang weekday của expo-notifications (1 = Chủ nhật)', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(toExpoWeekday)).toEqual([2, 3, 4, 5, 6, 7, 1]);
  });
});

describe('applySchedule & scheduleSnooze (tình huống 3 & 7)', () => {
  test('mỗi lần nhắc thử có mã riêng và vẫn đặt sau 10 giây', async () => {
    await scheduleTestReminder('user-1');
    await scheduleTestReminder('user-1');
    const [first, second] = jest.mocked(Notifications.scheduleNotificationAsync).mock.calls.map(([request]) => request);
    expect(first.identifier).not.toBe(second.identifier);
    expect(first.content.data?.scheduleId).not.toBe(second.content.data?.scheduleId);
    expect(first.trigger).toMatchObject({ type: 'timeInterval', seconds: 10 });
    expect(second.trigger).toMatchObject({ type: 'timeInterval', seconds: 10 });
  });

  test('đổi/bật lịch nhắc hủy toàn bộ lịch cũ trước rồi mới đặt trigger WEEKLY theo số ngày chọn', async () => {
    await applySchedule({
      id: 'sched-1',
      user_id: 'user-1',
      local_time: '09:15:00',
      days_of_week: [1, 3, 7],
      enabled: true,
    });

    // 7 ngày + 1 lịch hoãn
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(8);
    expect(Notifications.dismissNotificationAsync).toHaveBeenCalledTimes(8);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(3);

    const lastCancelOrder = Math.max(
      ...jest.mocked(Notifications.cancelScheduledNotificationAsync).mock.invocationCallOrder,
    );
    const firstCreateOrder = jest.mocked(Notifications.scheduleNotificationAsync).mock.invocationCallOrder[0];
    expect(lastCancelOrder).toBeLessThan(firstCreateOrder);

    const requests = jest.mocked(Notifications.scheduleNotificationAsync).mock.calls.map((c) => c[0]);
    expect(requests.map((r) => r.identifier)).toEqual(['rem:sched-1:1', 'rem:sched-1:3', 'rem:sched-1:7']);
    expect(requests.map((r) => r.trigger)).toEqual([
      expect.objectContaining({ type: 'weekly', weekday: 2, hour: 9, minute: 15 }),
      expect.objectContaining({ type: 'weekly', weekday: 4, hour: 9, minute: 15 }),
      expect.objectContaining({ type: 'weekly', weekday: 1, hour: 9, minute: 15 }),
    ]);
    // Thông báo phải gắn category để hiện 2 nút Hoàn thành / Hoãn.
    expect(requests[0].content).toMatchObject({ categoryIdentifier: REMINDER_CATEGORY_ID });
  });

  test('tắt lịch nhắc (enabled = false) chỉ hủy lịch cũ và không tạo thông báo mới', async () => {
    await applySchedule({
      id: 'sched-1',
      user_id: 'user-1',
      local_time: '09:00:00',
      days_of_week: [1, 2, 3],
      enabled: false,
    });

    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(8);
    expect(Notifications.dismissNotificationAsync).toHaveBeenCalledTimes(8);
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  test('scheduleSnooze dùng ID cố định theo schedule và trigger DATE (không lặp) sau 5 phút', async () => {
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    try {
      await scheduleSnooze('sched-1', 'user-1');

      expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          identifier: snoozeNotificationId('sched-1'),
          trigger: expect.objectContaining({
            type: 'date',
            date: 1_700_000_000_000 + SNOOZE_MINUTES * 60 * 1000,
          }),
        }),
      );
    } finally {
      nowSpy.mockRestore();
    }
  });

  test('cancelAllReminders hủy mọi lịch đã đặt và gỡ thông báo đang hiện', async () => {
    await cancelAllReminders();

    expect(Notifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1);
    expect(Notifications.dismissAllNotificationsAsync).toHaveBeenCalledTimes(1);
  });
});
