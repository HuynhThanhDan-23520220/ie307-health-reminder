import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { DeskSessionCard } from '../src/features/dashboard/components/DeskSessionCard';
import { focusAlertFor } from '../src/features/focus-session/focus-notifications';
import { beginRest, finishWork, newSession } from '../src/features/focus-session/focusTimer';
import { syncAllSchedules } from '../src/features/reminders/services/reminder-scheduler';
import { LayoutProvider } from '../src/theme';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-crypto', () => { let n = 0; return { randomUUID: () => `req-${++n}` }; });
jest.mock('../src/services/supabase', () => ({
  supabase: { from: jest.fn(() => ({ insert: jest.fn().mockResolvedValue({ error: null }) })) },
}));

const MIN = 60_000;
const KEY = 'breakflow:desk-break:u';
let pending: Map<string, Notifications.NotificationRequestInput>;
const at = (id: string) => (pending.get(id)?.trigger as { date: number } | undefined)?.date;
const card = () => render(<LayoutProvider><DeskSessionCard userId="u" onSaved={jest.fn()} /></LayoutProvider>);
const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  pending = new Map();
  jest.mocked(Notifications.scheduleNotificationAsync).mockImplementation(async (r) => { pending.set(r.identifier!, r); return r.identifier!; });
  jest.mocked(Notifications.cancelScheduledNotificationAsync).mockImplementation(async (id) => { pending.delete(id); });
  jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockImplementation(async () => [...pending.values()] as never);
});

test('tính đúng thời điểm báo theo cấu hình hồ sơ, không báo khi đã qua giờ hoặc đã kết thúc', () => {
  const work = newSession(0, 25, 10);
  expect(focusAlertFor('u', work, 1)).toMatchObject({ identifier: 'focus:work:u', at: 25 * MIN });
  expect(focusAlertFor('u', work, 25 * MIN)).toBeNull();
  const rest = beginRest(work, 25 * MIN);
  expect(focusAlertFor('u', rest, 25 * MIN)).toMatchObject({ identifier: 'focus:rest:u', at: 35 * MIN });
  expect(focusAlertFor('u', finishWork(work, MIN), MIN)).toBeNull();
  expect(focusAlertFor('u', null, 0)).toBeNull();
});

test('bắt đầu → nghỉ → hủy nghỉ → kết thúc: luôn chỉ có đúng thông báo của trạng thái hiện tại', async () => {
  await AsyncStorage.setItem('littlesteps:profile-preferences:u', JSON.stringify({ focus_duration_minutes: 25, break_duration_minutes: 10, snooze_minutes: 5 }));
  await card();
  const before = Date.now();
  await press('Bắt đầu phiên');
  await waitFor(() => expect([...pending.keys()]).toEqual(['focus:work:u']));
  expect(at('focus:work:u')).toBeGreaterThanOrEqual(before + 25 * MIN);

  await press('Đứng nghỉ 10 phút');
  await waitFor(() => expect([...pending.keys()]).toEqual(['focus:rest:u']));

  await press('Kết thúc nghỉ');
  await press('Hủy lượt nghỉ');
  await waitFor(() => expect([...pending.keys()]).toEqual(['focus:work:u']));

  await press('Kết thúc phiên');
  await waitFor(() => expect(pending.size).toBe(0));
});

test('mở lại app sau khi bị đóng: giữ đúng giờ báo cũ, không tính lại từ đầu', async () => {
  const session = newSession(Date.now() - 10 * MIN, 45, 5);
  await AsyncStorage.setItem(KEY, JSON.stringify(session));
  await card();
  await waitFor(() => expect(at('focus:work:u')).toBe(session.start + 45 * MIN));
});

test('mở lại app sau khi đã quá giờ: không báo trễ, thẻ nhắc đứng dậy nghỉ', async () => {
  await AsyncStorage.setItem(KEY, JSON.stringify(newSession(Date.now() - 50 * MIN, 45, 5)));
  await card();
  expect(await screen.findByText('Đã đủ 45 phút lượt này. Đứng dậy nghỉ nhé!')).toBeOnTheScreen();
  expect(pending.size).toBe(0);
});

test('đồng bộ lịch nhắc không xóa thông báo của phiên tập trung', async () => {
  await card();
  await press('Bắt đầu phiên');
  await waitFor(() => expect(pending.size).toBe(1));
  await act(async () => { await syncAllSchedules([]); });
  expect([...pending.keys()]).toEqual(['focus:work:u']);
});

test('lỗi thông báo không làm hỏng đồng hồ', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.mocked(Notifications.scheduleNotificationAsync).mockRejectedValue(new Error('native'));
  await card();
  await press('Bắt đầu phiên');
  expect(await screen.findByRole('button', { name: 'Kết thúc phiên' })).toBeOnTheScreen();
  await waitFor(() => expect(warn).toHaveBeenCalled());
  warn.mockRestore();
});
