import AsyncStorage from '@react-native-async-storage/async-storage';
import type * as Notifications from 'expo-notifications';
import { activityRepo } from '../src/features/activity-log/activityRepo';
import { saveGoals } from '../src/features/goals/goals.service';
import { updateProfile } from '../src/features/profile/profile.service';
import { ACTION_DONE, ACTION_WATER_250 } from '../src/features/reminders/constants';
import { handleNotificationResponse } from '../src/features/reminders/services/notification-actions';
import { waterRepo } from '../src/features/water-log/waterRepo';
import { requestWidgetRefresh } from '../src/features/widget/widget-sync';
import { supabase } from '../src/services/supabase';

/** Kiểm tra mọi thao tác ghi dữ liệu ảnh hưởng widget đều yêu cầu cập nhật widget khi (và chỉ khi) thành công. */
jest.mock('../src/features/widget/widget-sync', () => ({ requestWidgetRefresh: jest.fn(async () => undefined) }));
jest.mock('../src/services/supabase', () => ({ supabase: { from: jest.fn(), auth: { getSession: jest.fn() } } }));
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: jest.fn(async (_algo: string, value: string) =>
    // jest.mock không cho dùng biến import bên ngoài, nên nạp crypto tại chỗ.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('crypto').createHash('sha256').update(value).digest('hex')),
}));

type Table = ReturnType<typeof supabase.from>;
const ok = { data: [{ id: 'row' }], error: null };
const at = new Date('2026-12-23T01:00:00Z');

/** Chuỗi truy vấn giả: mọi hàm trả về chính nó, await thì nhận `result`. */
function chain(result: unknown) {
  const builder: Record<string, unknown> = {};
  for (const name of ['insert', 'update', 'delete', 'select', 'eq']) builder[name] = jest.fn(() => builder);
  builder.then = (resolve: (value: unknown) => void) => resolve(result);
  return builder as unknown as Table;
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

describe('nhật ký vận động', () => {
  test('thêm, sửa, xóa thành công đều cập nhật widget', async () => {
    jest.mocked(supabase.from).mockReturnValue(chain(ok));
    await activityRepo.create({ durationMinutes: 10, occurredAt: at, note: '' }, 'req-1');
    await activityRepo.update('row', { durationMinutes: 15, occurredAt: at, note: '' });
    await activityRepo.remove('row');
    expect(requestWidgetRefresh).toHaveBeenCalledTimes(3);
  });

  test('gửi lại trùng request_id (đã lưu trước đó, cùng dữ liệu) vẫn cập nhật widget', async () => {
    const saved = { duration_minutes: 10, occurred_at: at.toISOString(), note: null, activity_type: 'other', source: 'manual' };
    jest.mocked(supabase.from)
      .mockReturnValueOnce(chain({ error: { code: '23505' } }))
      .mockReturnValueOnce(Object.assign(chain(null), { maybeSingle: async () => ({ data: saved, error: null }) }));
    await activityRepo.create({ durationMinutes: 10, occurredAt: at, note: '' }, 'req-1');
    expect(requestWidgetRefresh).toHaveBeenCalledTimes(1);
  });

  test('trùng request_id nhưng khác dữ liệu thì báo lỗi, không cập nhật widget', async () => {
    const other = { duration_minutes: 99, occurred_at: at.toISOString(), note: null, activity_type: 'other', source: 'manual' };
    jest.mocked(supabase.from)
      .mockReturnValueOnce(chain({ error: { code: '23505' } }))
      .mockReturnValueOnce(Object.assign(chain(null), { maybeSingle: async () => ({ data: other, error: null }) }));
    await expect(activityRepo.create({ durationMinutes: 10, occurredAt: at, note: '' }, 'req-1')).rejects.toBeTruthy();
    expect(requestWidgetRefresh).not.toHaveBeenCalled();
  });

  test('lỗi khi lưu thì không cập nhật widget', async () => {
    jest.mocked(supabase.from).mockReturnValue(chain({ data: null, error: { message: 'offline' } }));
    await expect(activityRepo.create({ durationMinutes: 10, occurredAt: at, note: '' }, 'req-1')).rejects.toBeTruthy();
    await expect(activityRepo.remove('row')).rejects.toBeTruthy();
    expect(requestWidgetRefresh).not.toHaveBeenCalled();
  });
});

describe('nhật ký nước', () => {
  test('thêm, sửa, xóa thành công đều cập nhật widget', async () => {
    jest.mocked(supabase.from).mockReturnValue(chain(ok));
    await waterRepo.create({ amountMl: 250, occurredAt: at }, 'req-1');
    await waterRepo.update('row', { amountMl: 300, occurredAt: at });
    await waterRepo.remove('row');
    expect(requestWidgetRefresh).toHaveBeenCalledTimes(3);
  });

  test('lỗi khi lưu thì không cập nhật widget', async () => {
    jest.mocked(supabase.from).mockReturnValue(chain({ data: null, error: { message: 'offline' } }));
    await expect(waterRepo.create({ amountMl: 250, occurredAt: at }, 'req-1')).rejects.toBeTruthy();
    expect(requestWidgetRefresh).not.toHaveBeenCalled();
  });
});

test('lưu mục tiêu thành công thì cập nhật widget', async () => {
  const goal = { user_id: 'u', daily_target_minutes: 30, daily_water_target_ml: 2000, created_at: '', updated_at: '' };
  jest.mocked(supabase.from).mockReturnValue(chain({ data: [goal], error: null }));
  await saveGoals('u', { daily_target_minutes: '30', daily_water_target_ml: '2000' } as never, true);
  expect(requestWidgetRefresh).toHaveBeenCalledTimes(1);
});

test('đổi hồ sơ (múi giờ) thành công thì cập nhật widget', async () => {
  const profile = {
    user_id: 'u', display_name: null, avatar_url: null, birth_date: null, time_zone: 'Asia/Ho_Chi_Minh',
    focus_duration_minutes: 45, break_duration_minutes: 5, snooze_minutes: 5, quiet_hours: [], created_at: '', updated_at: '',
  };
  jest.mocked(supabase.from).mockReturnValue(chain({ data: [profile], error: null }));
  await updateProfile('u', {
    display_name: '', birth_date: '', time_zone: 'Asia/Ho_Chi_Minh',
    focus_duration_minutes: '45', break_duration_minutes: '5', snooze_minutes: '5',
    quiet_hours: [],
  });
  expect(requestWidgetRefresh).toHaveBeenCalledTimes(1);
});

describe('nút trên thông báo (có thể chạy ngầm khi app đã tắt)', () => {
  function response(actionIdentifier: string, reminderType?: string) {
    return {
      actionIdentifier,
      notification: {
        date: 1_765_000_000_000,
        request: {
          identifier: `rem:sched-${actionIdentifier}:1`,
          content: { data: { kind: 'reminder', scheduleId: 'sched', userId: 'u', ...(reminderType ? { reminderType } : {}) } },
          trigger: null,
        },
      },
    } as unknown as Notifications.NotificationResponse;
  }

  beforeEach(() => {
    jest.mocked(supabase.auth.getSession).mockResolvedValue({ data: { session: { user: { id: 'u' } } }, error: null } as never);
  });

  test('Hoàn thành: chờ widget cập nhật xong rồi mới kết thúc', async () => {
    let finished = false;
    jest.mocked(requestWidgetRefresh).mockImplementationOnce(async () => {
      await new Promise(resolve => setTimeout(resolve, 5));
      finished = true;
    });
    jest.mocked(supabase.from).mockReturnValue(chain({ error: null }));
    await handleNotificationResponse(response(ACTION_DONE));
    expect(requestWidgetRefresh).toHaveBeenCalled();
    expect(finished).toBe(true);
  });

  test('+250 ml: ghi nước rồi cập nhật widget', async () => {
    jest.mocked(supabase.from).mockReturnValue(chain({ error: null }));
    await handleNotificationResponse(response(ACTION_WATER_250, 'water'));
    expect(supabase.from).toHaveBeenCalledWith('water_logs');
    expect(requestWidgetRefresh).toHaveBeenCalled();
  });

  test('lưu lỗi thì không cập nhật widget', async () => {
    jest.mocked(supabase.from).mockReturnValue(chain({ error: { message: 'offline' } }));
    await handleNotificationResponse(response(ACTION_DONE));
    expect(requestWidgetRefresh).not.toHaveBeenCalled();
  });
});
