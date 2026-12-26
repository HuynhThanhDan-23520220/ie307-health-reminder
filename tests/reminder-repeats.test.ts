import AsyncStorage from '@react-native-async-storage/async-storage';
import { isRunningInExpoGo } from 'expo';
import * as Notifications from 'expo-notifications';
import { ACTION_DONE, ACTION_SNOOZE, MAX_PENDING_NOTIFICATIONS } from '../src/features/reminders/constants';
import { handleNotificationResponse } from '../src/features/reminders/services/notification-actions';
import type { ReminderSchedule } from '../src/features/reminders/services/reminder-api';
import { applySchedule, cancelSchedule, scheduleTestReminder, syncAllSchedules } from '../src/features/reminders/services/reminder-scheduler';
import { supabase } from '../src/services/supabase';

jest.mock('expo', () => ({ ...jest.requireActual('expo'), isRunningInExpoGo: jest.fn(() => false) }));
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: jest.fn(async (_a: string, v: string) => require('crypto').createHash('sha256').update(v).digest('hex')),
  randomUUID: () => 'uuid',
}));
jest.mock('../src/services/supabase', () => ({ supabase: { auth: { getSession: jest.fn() }, from: jest.fn() } }));

const MIN = 60_000;
const NOW = new Date(2026, 11, 23, 8, 0).getTime(); // Thứ Tư
const NINE = new Date(2026, 11, 23, 9, 0).getTime();
const lich = (extra: Partial<ReminderSchedule> = {}): ReminderSchedule =>
  ({ id: 'a', user_id: 'u', local_time: '09:00:00', days_of_week: [3], enabled: true, ...extra });

// Điện thoại giả lập: có thông báo đang chờ, thông báo đang hiện và đồng hồ.
let pending: Map<string, Notifications.NotificationRequestInput>;
let shown: Map<string, Notifications.Notification>;
let insert: jest.Mock;
let clock: jest.SpyInstance;
const nags = () => [...pending.keys()].filter((id) => id.startsWith('nag:')).sort();
const dateOf = (id: string) => (pending.get(id)!.trigger as { date: number }).date;

/** Tới giờ: thông báo hiện ra; loại 1 lần thì rời danh sách chờ. */
function deliver(id: string, at: number) {
  clock.mockReturnValue(at);
  const request = pending.get(id)!;
  const notification = { date: at, request: { ...request, identifier: id } } as unknown as Notifications.Notification;
  if ((request.trigger as { type: string }).type !== 'weekly') pending.delete(id);
  shown.set(id, notification);
  return (actionIdentifier: string) => handleNotificationResponse({ actionIdentifier, notification } as Notifications.NotificationResponse);
}

beforeEach(async () => {
  jest.clearAllMocks();
  jest.mocked(isRunningInExpoGo).mockReturnValue(false);
  await AsyncStorage.clear();
  pending = new Map(); shown = new Map();
  clock = jest.spyOn(Date, 'now').mockReturnValue(NOW);
  jest.mocked(Notifications.scheduleNotificationAsync).mockImplementation(async (r) => { if (r.trigger && 'type' in r.trigger) pending.set(r.identifier!, r); return r.identifier!; });
  jest.mocked(Notifications.cancelScheduledNotificationAsync).mockImplementation(async (id) => { pending.delete(id); });
  jest.mocked(Notifications.dismissNotificationAsync).mockImplementation(async (id) => { shown.delete(id); });
  jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockImplementation(async () => [...pending.values()] as never);
  jest.mocked(Notifications.getPresentedNotificationsAsync).mockImplementation(async () => [...shown.values()]);
  insert = jest.fn().mockResolvedValue({ error: null });
  jest.mocked(supabase.from).mockReturnValue({ insert } as never);
  jest.mocked(supabase.auth.getSession).mockResolvedValue({ data: { session: { user: { id: 'u' } } }, error: null } as never);
});
afterEach(() => clock.mockRestore());

test('mỗi mốc có 2 lần nhắc lại sau 2 và 4 phút, dùng chuông riêng', async () => {
  await applySchedule(lich());
  expect(nags()).toEqual([`nag:a:${NINE}:1`, `nag:a:${NINE}:2`]);
  expect(nags().map(dateOf)).toEqual([NINE + 2 * MIN, NINE + 4 * MIN]);
  expect(pending.get('rem:a:3')!.content.sound).toBe('littlesteps_chime.wav');
  expect(pending.get(nags()[0])!.content.sound).toBe('littlesteps_chime.wav');
});

test('Expo Go dùng tiếng mặc định', async () => {
  jest.mocked(isRunningInExpoGo).mockReturnValue(true);
  await applySchedule(lich());
  expect(pending.get(nags()[0])!.content.sound).toBe('default');
});

test('bấm Hoàn thành ở thông báo gốc thì không nhắc lại nữa và đặt sẵn cho tuần sau', async () => {
  await applySchedule(lich());
  await deliver('rem:a:3', NINE)(ACTION_DONE);
  expect(insert).toHaveBeenCalledTimes(1);
  const nextWeek = new Date(2026, 11, 30, 9, 0).getTime();
  expect(nags()).toEqual([`nag:a:${nextWeek}:1`, `nag:a:${nextWeek}:2`]);
  expect(pending.has('rem:a:3')).toBe(true);
});

test('bấm ở lần nhắc lại: gỡ cả thông báo gốc, hủy lần còn lại, chỉ ghi 1 lần', async () => {
  await applySchedule(lich());
  const first = deliver('rem:a:3', NINE + 20_000); // đến trễ 20 giây
  const second = deliver(`nag:a:${NINE}:1`, NINE + 2 * MIN);
  await second(ACTION_DONE);
  expect(shown.size).toBe(0);
  expect(pending.has(`nag:a:${NINE}:2`)).toBe(false);
  await first(ACTION_DONE);
  await AsyncStorage.clear(); // mất dấu "đã xử lý" → DB vẫn chặn vì cùng request_id
  await first(ACTION_DONE);
  expect(insert).toHaveBeenCalledTimes(2);
  expect(insert.mock.calls[0][0].request_id).toBe(insert.mock.calls[1][0].request_id);
});

test('mở app hoặc đồng bộ giữa chừng không làm mất lần nhắc lại đang chờ', async () => {
  await applySchedule(lich());
  deliver('rem:a:3', NINE);
  clock.mockReturnValue(NINE + MIN);
  await syncAllSchedules([lich()]);
  expect(nags()).toEqual(expect.arrayContaining([`nag:a:${NINE}:1`, `nag:a:${NINE}:2`]));
});

test('bấm Hoãn: dừng nhắc lại mốc cũ, lượt hoãn cũng được nhắc lại', async () => {
  await applySchedule(lich());
  await deliver('rem:a:3', NINE)(ACTION_SNOOZE);
  const snoozed = NINE + 5 * MIN;
  expect(nags().filter((id) => id.includes(`:${NINE}:`))).toEqual([]);
  expect(dateOf('snooze:a')).toBe(snoozed);
  expect(nags()).toEqual(expect.arrayContaining([`nag:a:${snoozed}:1`, `nag:a:${snoozed}:2`]));
});

test('chạm vào thân thông báo cũng dừng nhắc lại', async () => {
  await applySchedule(lich());
  await deliver('rem:a:3', NINE)(Notifications.DEFAULT_ACTION_IDENTIFIER);
  expect(nags().filter((id) => id.includes(`:${NINE}:`))).toEqual([]);
});

test('mất mạng khi bấm Hoàn thành vẫn dừng nhắc lại', async () => {
  insert.mockResolvedValue({ error: { code: 'NETWORK' } });
  await applySchedule(lich());
  await deliver('rem:a:3', NINE)(ACTION_DONE);
  expect(nags().filter((id) => id.includes(`:${NINE}:`))).toEqual([]);
});

test('không nhắc lại trong giờ yên lặng', async () => {
  await AsyncStorage.setItem('littlesteps:profile-preferences:u', JSON.stringify({ focus_duration_minutes: 45, break_duration_minutes: 5, snooze_minutes: 5, quiet_hours: [{ name: 'Nghỉ', start_time: '09:03', end_time: '10:00', enabled: true }] }));
  await applySchedule(lich());
  expect(nags()).toEqual([`nag:a:${NINE}:1`]);
});

test('lịch dày: chỉ đặt sẵn mốc gần nhất, không vượt giới hạn của iOS', async () => {
  // 8 mốc × 7 ngày = 56 lịch tuần → còn chỗ cho 2 mốc.
  await applySchedule(lich({ schedule_type: 'interval', end_time: '16:00:00', interval_minutes: 60, days_of_week: [1, 2, 3, 4, 5, 6, 7] }));
  expect(pending.size).toBe(MAX_PENDING_NOTIFICATIONS);
  expect(nags()).toEqual([1, 2].map((n) => `nag:a:${NINE}:${n}`).concat([1, 2].map((n) => `nag:a:${NINE + 60 * MIN}:${n}`)));
});

test('xóa hoặc tắt lịch thì hủy luôn các lần nhắc lại', async () => {
  await applySchedule(lich());
  await cancelSchedule('a');
  expect(pending.size).toBe(0);
  await applySchedule(lich());
  deliver('rem:a:3', NINE);
  await syncAllSchedules([lich({ enabled: false })]);
  expect(pending.size).toBe(0);
});

test('nhắc thử cũng nhắc lại, để demo nhanh', async () => {
  await scheduleTestReminder('u');
  const at = NOW + 10_000;
  expect(nags()).toEqual([`nag:test-uuid:${at}:1`, `nag:test-uuid:${at}:2`]);
  deliver('rem:test-uuid:0', at);
  await syncAllSchedules([]);
  expect(nags()).toHaveLength(2);
});

test('nhắc nước theo khoảng (đặt dần từng đợt) cũng được nhắc lại, bấm 250 ml thì dừng', async () => {
  const water = lich({ reminder_type: 'water', schedule_type: 'interval', local_time: '09:00:00', end_time: '22:00:00', interval_minutes: 20, days_of_week: [1, 2, 3, 4, 5, 6, 7] });
  await syncAllSchedules([water]);
  expect(pending.size).toBe(MAX_PENDING_NOTIFICATIONS);
  expect(nags().slice(0, 2)).toEqual([`nag:a:${NINE}:1`, `nag:a:${NINE}:2`]);
  await deliver(`rem:a:at:${NINE}`, NINE)('water-250');
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({ amount_ml: 250, occurred_at: new Date(NINE).toISOString() }));
  expect(nags().filter((id) => id.includes(`:${NINE}:`))).toEqual([]);
});

test('hai lịch nước theo khoảng chia nhau chỗ trống, không báo hết chỗ', async () => {
  const water = lich({ reminder_type: 'water', schedule_type: 'interval', end_time: '22:00:00', interval_minutes: 20, days_of_week: [1, 2, 3, 4, 5, 6, 7] });
  await syncAllSchedules([water, { ...water, id: 'b' }]);
  const count = (id: string) => [...pending.keys()].filter((key) => key.startsWith(`rem:${id}:`)).length;
  expect([count('a'), count('b')]).toEqual([28, 28]);
});

test('đổi giờ yên lặng hủy mốc tuần và nhắc lại đã đặt, dời lượt hoãn đang chờ', async () => {
  await applySchedule(lich());
  clock.mockReturnValue(NINE - MIN);
  await deliver('rem:a:3', NINE)(ACTION_SNOOZE);
  const quiet = [{ name: 'Nghỉ', start_time: '09:00', end_time: '10:00', enabled: true }];
  await AsyncStorage.setItem('littlesteps:profile-preferences:u', JSON.stringify({
    focus_duration_minutes: 45, break_duration_minutes: 5, snooze_minutes: 5, quiet_hours: quiet,
  }));
  await syncAllSchedules([lich()]);
  expect(pending.has('rem:a:3')).toBe(false);
  expect(dateOf('snooze:a')).toBe(new Date(2026, 11, 23, 10, 0).getTime());
  expect(nags().every(id => dateOf(id) >= new Date(2026, 11, 23, 10, 0).getTime())).toBe(true);
  await AsyncStorage.clear();
  await syncAllSchedules([lich()]);
  expect(pending.has('rem:a:3')).toBe(true);
});

test('nhắc lại sau nửa đêm dùng đúng ngày và đồng bộ khi đổi lịch', async () => {
  const midnight = new Date(2026, 11, 28, 0, 0).getTime(); // Thứ Hai sau Chủ nhật
  clock.mockReturnValue(midnight - MIN);
  const overnight = lich({ local_time: '23:00', end_time: '01:00', schedule_type: 'interval', interval_minutes: 30, days_of_week: [7] });
  await syncAllSchedules([overnight]);
  expect(pending.get('rem:a:1:0')?.trigger).toMatchObject({ weekday: 2, hour: 0, minute: 0 });
  expect(dateOf(`nag:a:${midnight}:1`)).toBe(midnight + 2 * MIN);
  expect(dateOf(`nag:a:${midnight}:2`)).toBe(midnight + 4 * MIN);
  const first = deliver('rem:a:1:0', midnight);
  const repeat = deliver(`nag:a:${midnight}:1`, midnight + 2 * MIN);
  await repeat(ACTION_DONE);
  await first(ACTION_DONE);
  expect(insert).toHaveBeenCalledTimes(1);
  expect(pending.has(`nag:a:${midnight}:2`)).toBe(false);
  await syncAllSchedules([lich({ days_of_week: [7] })]);
  expect([...pending.keys()].filter(id => id.startsWith('rem:'))).toEqual(['rem:a:7']);
});
