import notifee, { RepeatFrequency } from '@notifee/react-native';
import { SNOOZE_MINUTES, snoozeNotificationId } from '../src/features/reminders/constants';
import {
  applySchedule,
  nextOccurrence,
  scheduleSnooze,
} from '../src/features/reminders/services/reminder-scheduler';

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

describe('applySchedule & scheduleSnooze (tình huống 3 & 7)', () => {
  test('đổi/bật lịch nhắc hủy toàn bộ lịch cũ trước rồi mới đặt trigger WEEKLY theo số ngày chọn', async () => {
    await applySchedule({
      id: 'sched-1',
      user_id: 'user-1',
      local_time: '09:00:00',
      days_of_week: [1, 3, 5],
      enabled: true,
    });

    expect(notifee.cancelTriggerNotifications).toHaveBeenCalledTimes(1);
    expect(notifee.cancelDisplayedNotifications).toHaveBeenCalledTimes(1);
    expect(notifee.createTriggerNotification).toHaveBeenCalledTimes(3);

    const cancelOrder = jest.mocked(notifee.cancelTriggerNotifications).mock.invocationCallOrder[0];
    const firstCreateOrder = jest.mocked(notifee.createTriggerNotification).mock.invocationCallOrder[0];
    expect(cancelOrder).toBeLessThan(firstCreateOrder);

    const triggerArg = jest.mocked(notifee.createTriggerNotification).mock.calls[0][1];
    expect(triggerArg).toMatchObject({ repeatFrequency: RepeatFrequency.WEEKLY });
  });

  test('tắt lịch nhắc (enabled = false) chỉ hủy lịch cũ và không tạo thông báo mới', async () => {
    await applySchedule({
      id: 'sched-1',
      user_id: 'user-1',
      local_time: '09:00:00',
      days_of_week: [1, 2, 3],
      enabled: false,
    });

    expect(notifee.cancelTriggerNotifications).toHaveBeenCalledTimes(1);
    expect(notifee.cancelDisplayedNotifications).toHaveBeenCalledTimes(1);
    expect(notifee.createTriggerNotification).not.toHaveBeenCalled();
  });

  test('scheduleSnooze dùng ID cố định theo schedule để tránh nhân đôi thông báo', async () => {
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    try {
      await scheduleSnooze('sched-1', 'user-1');

      expect(notifee.createTriggerNotification).toHaveBeenCalledWith(
        expect.objectContaining({ id: snoozeNotificationId('sched-1') }),
        expect.objectContaining({ timestamp: 1_700_000_000_000 + SNOOZE_MINUTES * 60 * 1000 }),
      );
    } finally {
      nowSpy.mockRestore();
    }
  });
});
