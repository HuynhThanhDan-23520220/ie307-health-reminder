import * as Notifications from 'expo-notifications';
import {
  MAX_PENDING_NOTIFICATIONS,
  MAX_REPEATED_OCCURRENCES,
  REMINDER_CATEGORY_ID,
  REPEAT_AFTER_MINUTES,
  WATER_REMINDER_CATEGORY_ID,
  repeatNotificationId,
} from '../constants';
import { isQuietAt, type QuietHour } from '../../profile/quietHours';
import { readCachedProfilePreferences } from '../../profile/profile.service';
import { getReminderSound, reminderChannelOptions } from './notification-channel';

/* ------------------------------------------------------------------------------------------------
 * [TV4] NHẮC LẠI khi người dùng chưa phản hồi (góp ý của thầy: nhắc 1 lần dễ bị lỡ).
 *
 * Mỗi mốc nhắc có thêm 2 thông báo phụ sau 2 và 4 phút. Hệ điều hành không cho app biết "người dùng đã
 * bỏ qua", nên phải ĐẶT SẴN 2 thông báo phụ rồi HỦY chúng ngay khi người dùng bấm vào thông báo.
 *
 * iOS chỉ giữ 64 thông báo chờ cho mỗi app, mà lịch hằng tuần đã dùng tới 56. Vì vậy chỉ đặt sẵn cho vài
 * mốc GẦN NHẤT, và tính lại mỗi khi mở app, sửa lịch hoặc bấm nút trên thông báo.
 * ---------------------------------------------------------------------------------------------- */

type Data = Record<string, unknown>;

/** Task nền Android có thể gửi `data` dạng chuỗi JSON (`dataString`) nên đọc cả 2 kiểu. */
export function readData(content: Notifications.NotificationContent): Data {
  const raw = content as Notifications.NotificationContent & { dataString?: string };
  if (raw.data && typeof raw.data === 'object') return raw.data as Data;
  if (typeof raw.dataString === 'string') {
    try {
      return JSON.parse(raw.dataString) as Data;
    } catch {
      return {};
    }
  }
  return {};
}

/**
 * Mốc thời gian (ms) gần nhất trong tương lai rơi vào `isoDay` lúc `localTime`.
 * isoDay: 1 = Thứ Hai ... 7 = Chủ nhật (giống cột days_of_week).
 */
export function nextOccurrence(localTime: string, isoDay: number, now = new Date()): number {
  const [h, m, s = '0'] = localTime.split(':');
  const target = new Date(now);
  target.setHours(Number(h), Number(m), Math.floor(Number(s)), 0);

  const todayIso = now.getDay() === 0 ? 7 : now.getDay(); // JS: 0 = Chủ nhật
  let addDays = (isoDay - todayIso + 7) % 7;
  if (addDays === 0 && target.getTime() <= now.getTime()) addDays = 7; // giờ hôm nay đã qua
  target.setDate(target.getDate() + addDays);
  return target.getTime();
}

/**
 * Thông báo này thuộc MỐC NHẮC nào (ms)? Thông báo gốc và 2 lần nhắc lại của nó cho cùng một kết quả,
 * nhờ đó bấm Hoàn thành ở cái nào cũng chỉ được tính 1 lần.
 * Lịch tuần có thể đến trễ vài phút nên suy ra từ giờ đã đặt (`minute`), không dùng thẳng giờ nhận.
 */
export function occurrenceOf(data: Data, deliveredAt: number): number | null {
  if (typeof data.occurrence === 'number') return data.occurrence;
  if (typeof data.minute !== 'number') return null;
  const at = new Date(deliveredAt);
  at.setHours(Math.floor(data.minute / 60), data.minute % 60, 0, 0);
  // Lịch tuần mới có ngày thực tế; cả mốc đến trễ qua nửa đêm vẫn thuộc
  // đúng lượt lịch. Notification cũ chưa có isoDay dùng cách suy ra cũ.
  if (typeof data.isoDay === 'number' && Number.isInteger(data.isoDay) && data.isoDay >= 1 && data.isoDay <= 7) {
    const todayIso = at.getDay() || 7;
    at.setDate(at.getDate() - (todayIso - data.isoDay + 7) % 7);
    if (at.getTime() > deliveredAt) at.setDate(at.getDate() - 7);
  } else if (at.getTime() > deliveredAt) at.setDate(at.getDate() - 1);
  return at.getTime();
}

const REPEAT_ID = /^nag:(.+):(\d+):\d+$/;
function parseRepeatId(identifier: string) {
  const match = REPEAT_ID.exec(identifier);
  return match ? { scheduleId: match[1], occurrence: Number(match[2]) } : null;
}

type Upcoming = { scheduleId: string; at: number; data: Data; title: string | null; body: string | null };

/** Mốc nhắc kế tiếp của một thông báo đang chờ (lịch tuần, lượt hoãn, nhắc thử). */
function toUpcoming(request: Notifications.NotificationRequest, now: number): Upcoming | null {
  const data = readData(request.content ?? ({} as Notifications.NotificationContent));
  if (data.kind !== 'reminder' || typeof data.scheduleId !== 'string') return null;
  let at: number;
  if (typeof data.occurrence === 'number') at = data.occurrence;
  else if (typeof data.minute === 'number') {
    const isoDay = typeof data.isoDay === 'number' ? data.isoDay : Number(request.identifier.split(':')[2]);
    if (!Number.isInteger(isoDay) || isoDay < 1 || isoDay > 7) return null;
    at = nextOccurrence(`${Math.floor(data.minute / 60)}:${data.minute % 60}`, isoDay, new Date(now));
  } else return null;
  return at > now ? { scheduleId: data.scheduleId, at, data, title: request.content.title, body: request.content.body } : null;
}

/** Tính lại các lần nhắc lại từ những gì đang chờ trên máy. Chỉ gọi bên trong hàng đợi của reminder-scheduler. */
export async function refreshRepeatsNow() {
  const now = Date.now();
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  // Đọc tùy chọn hiện tại theo UID, không dùng cấu hình cũ gắn vào notification.
  const hoursByUser = new Map<string, readonly QuietHour[]>();
  for (const request of pending) {
    const data = readData(request.content ?? ({} as Notifications.NotificationContent));
    if (typeof data.userId === 'string' && !hoursByUser.has(data.userId)) {
      hoursByUser.set(data.userId, (await readCachedProfilePreferences(data.userId)).quiet_hours);
    }
  }
  const quietAt = (data: Data, at: number) => !String(data.scheduleId).startsWith('test-')
    && isQuietAt(new Date(at), hoursByUser.get(String(data.userId)) ?? []);
  const repeats = pending.filter((n) => parseRepeatId(n.identifier));
  const others = pending.filter((n) => !parseRepeatId(n.identifier));
  const upcoming = others
    .map((n) => toUpcoming(n, now))
    .filter((x): x is Upcoming => x !== null)
    .sort((a, b) => a.at - b.at);

  // Mốc đã tới giờ, người dùng chưa phản hồi: các lần nhắc lại còn chờ phải được giữ nguyên.
  const liveSchedules = new Set(others.map((n) => readData(n.content ?? ({} as Notifications.NotificationContent)).scheduleId));
  const started = new Set(repeats.filter((n) => {
    const { scheduleId, occurrence } = parseRepeatId(n.identifier)!;
    const order = Number(n.identifier.split(':').at(-1));
    const data = readData(n.content ?? ({} as Notifications.NotificationContent));
    if (quietAt(data, occurrence + REPEAT_AFTER_MINUTES[order - 1] * 60_000)) return false;
    return occurrence <= now && (scheduleId.startsWith('test-') || liveSchedules.has(scheduleId));
  }).map((n) => n.identifier));

  const slots = MAX_PENDING_NOTIFICATIONS - others.length - started.size;
  const count = Math.max(0, Math.min(MAX_REPEATED_OCCURRENCES, Math.floor(slots / REPEAT_AFTER_MINUTES.length)));
  const wanted = upcoming.slice(0, count).flatMap((item) => {
    const following = upcoming.find((x) => x.scheduleId === item.scheduleId && x.at > item.at)?.at ?? Infinity;
    return REPEAT_AFTER_MINUTES.map((minutes, index) => ({ item, date: item.at + minutes * 60_000, order: index + 1 }))
      .filter(({ date }) => {
        const quiet = quietAt(item.data, date);
        // Không nhắc lại trong giờ yên lặng, cũng không chồng lên mốc kế tiếp của cùng lịch.
        return !quiet && date < following;
      });
  });

  const wantedIds = new Set(wanted.map(({ item, order }) => repeatNotificationId(item.scheduleId, item.at, order)));
  const outdated = repeats.map((n) => n.identifier).filter((id) => !wantedIds.has(id) && !started.has(id));
  await Promise.all(outdated.map((id) => Notifications.cancelScheduledNotificationAsync(id)));
  for (const { item, date, order } of wanted) {
    await Notifications.scheduleNotificationAsync({
      identifier: repeatNotificationId(item.scheduleId, item.at, order),
      content: {
        title: `Nhắc lại lần ${order}: ${item.data.reminderType === 'water' ? 'uống nước nhé 💧' : 'nghỉ một chút nhé 🧘'}`,
        body: item.body,
        data: { ...item.data, occurrence: item.at },
        categoryIdentifier: item.data.reminderType === 'water' ? WATER_REMINDER_CATEGORY_ID : REMINDER_CATEGORY_ID,
        sound: getReminderSound(),
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, ...reminderChannelOptions() },
    });
  }
}

/** Người dùng đã phản hồi: hủy các lần nhắc lại còn chờ và gỡ những thông báo khác của cùng mốc nhắc. */
export async function stopRepeatsNow(scheduleId: string, occurrence: number | null, tappedId: string) {
  const limit = occurrence ?? Date.now();
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  const waiting = pending.map((n) => n.identifier).filter((id) => {
    const repeat = parseRepeatId(id);
    return repeat?.scheduleId === scheduleId && repeat.occurrence <= limit;
  });
  await Promise.all(waiting.map((id) => Notifications.cancelScheduledNotificationAsync(id)));
  if (occurrence === null) return;
  const shown = (await Notifications.getPresentedNotificationsAsync()).filter((n) => {
    if (n.request.identifier === tappedId) return false;
    const data = readData(n.request.content ?? ({} as Notifications.NotificationContent));
    return data.kind === 'reminder' && data.scheduleId === scheduleId && occurrenceOf(data, n.date) === occurrence;
  });
  await Promise.all(shown.map((n) => Notifications.dismissNotificationAsync(n.request.identifier)));
}
