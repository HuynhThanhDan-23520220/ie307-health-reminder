import { journalQuery } from './journalQuery';
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppButton } from '../src/components';
import { activityRepo } from '../src/features/activity-log/activityRepo';
import ActivityListScreen from '../src/features/activity-log/screens/ActivityListScreen';
import AddActivityScreen from '../src/features/activity-log/screens/AddActivityScreen';
import { deleteReminder, updateReminder } from '../src/features/reminders/services/reminder-api';
import { supabase } from '../src/services/supabase';
import { LayoutProvider } from '../src/theme';

jest.mock('expo-crypto', () => {
  let seq = 0;
  return {
    ...jest.requireActual('expo-crypto'),
    randomUUID: () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`,
  };
});

jest.mock('../src/services/supabase', () => ({
  supabase: {
    from: jest.fn(),
  },
}));

jest.mock('../src/features/auth/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'journal-user' } }),
}));

function mockListQuery(resolvePage: () => Promise<{ data: unknown; error: unknown }>) {
  jest.mocked(supabase.from).mockImplementation(table => ({
    select: () => table === 'profiles'
      ? { eq: () => ({ maybeSingle: async () => ({ data: { time_zone: 'Asia/Ho_Chi_Minh' }, error: null }) }) }
      : journalQuery(resolvePage),
  }) as unknown as ReturnType<typeof supabase.from>);
}

beforeEach(() => {
  jest.clearAllMocks();
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('ActivityListScreen — Loading, Empty, Error và Retry', () => {
  test('hiển thị Loading trước, sau đó hiện Empty state khi danh sách rỗng', async () => {
    let resolveList!: (value: { data: unknown[]; error: null }) => void;
    mockListQuery(() => new Promise((resolve) => { resolveList = resolve; }));

    await render(
      <LayoutProvider>
        <ActivityListScreen />
      </LayoutProvider>,
    );

    expect(screen.queryByText(/Hôm nay bạn chưa ghi vận động nào/)).toBeNull();

    await act(async () => {
      resolveList({ data: [], error: null });
    });

    expect(await screen.findByText(/Hôm nay bạn chưa ghi vận động nào/)).toBeOnTheScreen();
  });

  test('kết quả kéo làm mới ngày đến muộn không ghi đè tuần vừa chọn', async () => {
    let finishRefresh!: () => void;
    const daily = { items: [], label: '2026-12-24', zone: 'Asia/Ho_Chi_Minh' };
    const weekly = {
      ...daily, label: '2026-12-21 – 2026-12-27',
      items: [{
        id: 'walk-1', durationMinutes: 15, note: 'Đi bộ hôm qua',
        occurredAt: '2026-12-23T03:00:00Z', activityType: 'walk' as const, source: 'manual' as const,
      }],
    };
    const list = jest.spyOn(activityRepo, 'listPeriod')
      .mockResolvedValueOnce(daily)
      .mockImplementationOnce(() => new Promise(resolve => { finishRefresh = () => resolve(daily); }))
      .mockResolvedValueOnce(weekly);
    await render(<LayoutProvider><ActivityListScreen /></LayoutProvider>);
    await fireEvent(await screen.findByTestId('activity-history'), 'refresh');
    expect(list).toHaveBeenCalledTimes(2);
    await fireEvent.press(screen.getByRole('button', { name: 'Tuần' }));
    expect(await screen.findByText('Đi bộ hôm qua')).toBeOnTheScreen();
    await act(async () => { finishRefresh(); });
    expect(screen.getByText('Đi bộ hôm qua')).toBeOnTheScreen();
    expect(screen.getByText('1 lần ghi')).toBeOnTheScreen();
  });

  test('hiển thị lỗi khi tải thất bại và phục hồi danh sách khi bấm Thử lại', async () => {
    jest.useFakeTimers();
    const order = jest
      .fn()
      .mockResolvedValueOnce({ data: null, error: new Error('Mất kết nối mạng') })
      .mockResolvedValueOnce({
        data: [
          {
            id: 'act-1',
            activity_type: 'walk',
            source: 'notification',
            duration_minutes: 20,
            occurred_at: '2026-12-05T08:30:00.000Z',
            note: 'Đi bộ quanh sân',
          },
        ],
        error: null,
      });
    mockListQuery(order);

    await render(
      <LayoutProvider>
        <ActivityListScreen />
      </LayoutProvider>,
    );

    expect(await screen.findByText('Mất kết nối mạng')).toBeOnTheScreen();
    expect(screen.queryByText('0 lần ghi')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));

    expect(await screen.findByText('Đi bộ quanh sân')).toBeOnTheScreen();
    expect(screen.getAllByText('Đi bộ')).toHaveLength(2); // Bộ lọc và bản ghi
    expect(screen.getByText('Nguồn: Thông báo')).toBeOnTheScreen();
    expect(screen.getByText('1 lần ghi')).toBeOnTheScreen();
    expect(screen.getAllByText('20 phút')).toHaveLength(2);
    expect(screen.queryByText('Mất kết nối mạng')).toBeNull();
  });
});

describe('AddActivityScreen & activityRepo — Tình huống 2 & 6 (Mất mạng + Idempotency)', () => {
  test('mất mạng khi lưu giữ nguyên dữ liệu form, giữ nguyên request_id khi bấm Thử lại', async () => {
    jest.useFakeTimers();
    const insert = jest
      .fn()
      .mockResolvedValueOnce({ error: { message: 'Network request failed' } })
      .mockResolvedValueOnce({ error: null });
    jest.mocked(supabase.from).mockReturnValue({
      insert,
    } as unknown as ReturnType<typeof supabase.from>);

    const onDone = jest.fn();
    await render(
      <LayoutProvider>
        <AddActivityScreen prefillMinutes={15} prefillType="walk" onDone={onDone} />
      </LayoutProvider>,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Lưu vận động' }));

    expect(await screen.findByText(/Chưa lưu được: Network request failed/)).toBeOnTheScreen();
    expect(screen.getByLabelText('Thời lượng vận động, đơn vị phút')).toHaveDisplayValue('15');
    expect(onDone).not.toHaveBeenCalled();

    // AppButton chống bấm lặp trong 600 ms
    await act(() => jest.advanceTimersByTimeAsync(601));
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));

    expect(insert).toHaveBeenCalledTimes(2);
    expect(insert.mock.calls[0][0]).toMatchObject({ activity_type: 'walk', source: 'manual' });
    expect(insert.mock.calls[1][0]).toEqual(insert.mock.calls[0][0]);
    expect(insert.mock.calls[0][0].request_id).toBe(insert.mock.calls[1][0].request_id);
    expect(onDone).toHaveBeenCalledWith(15);
  });

  test('activityRepo.create chỉ chấp nhận 23505 khi bản ghi trùng khớp', async () => {
    const input = { durationMinutes: 10, occurredAt: new Date(), note: 'Giãn cơ' };

    const existing = {
      duration_minutes: 10, occurred_at: input.occurredAt.toISOString(), note: input.note,
      activity_type: 'other', source: 'manual',
    };
    const maybeSingle = jest.fn()
      .mockResolvedValueOnce({ data: existing, error: null })
      .mockResolvedValueOnce({ data: { ...existing, duration_minutes: 15 }, error: null });
    const eq = jest.fn(() => ({ maybeSingle }));
    jest.mocked(supabase.from).mockReturnValue({
      insert: jest.fn().mockResolvedValue({ error: { code: '23505', message: 'duplicate' } }),
      select: () => ({ eq }),
    } as unknown as ReturnType<typeof supabase.from>);
    await expect(activityRepo.create(input, 'req-1')).resolves.toBeUndefined();
    expect(eq).toHaveBeenCalledWith('request_id', 'req-1');
    await expect(activityRepo.create(input, 'req-1')).rejects.toThrow('Mã yêu cầu');

    jest.mocked(supabase.from).mockReturnValue({
      insert: jest.fn().mockResolvedValue({ error: { code: '42501', message: 'forbidden' } }),
    } as unknown as ReturnType<typeof supabase.from>);
    await expect(activityRepo.create(input, 'req-1')).rejects.toMatchObject({ code: '42501' });
  });

  test('activityRepo.update cho phép sửa loại nhưng không sửa nguồn', async () => {
    const select = jest.fn().mockResolvedValue({ data: [{ id: 'act-1' }], error: null });
    const eq = jest.fn(() => ({ select }));
    const update = jest.fn(() => ({ eq }));
    jest.mocked(supabase.from).mockReturnValue({ update } as unknown as ReturnType<typeof supabase.from>);
    const occurredAt = new Date('2026-12-05T08:30:00.000Z');
    await activityRepo.update('act-1', { durationMinutes: 15, occurredAt, note: '', activityType: 'standing' });
    expect(update).toHaveBeenCalledWith({ duration_minutes: 15, occurred_at: occurredAt.toISOString(), note: null, activity_type: 'standing' });
    expect(eq).toHaveBeenCalledWith('id', 'act-1');
  });

  test('AppButton khóa bấm lặp trong 600 ms (tình huống 6)', async () => {
    jest.useFakeTimers();
    const onPress = jest.fn();

    await render(
      <LayoutProvider>
        <AppButton title="Lưu nhanh" onPress={onPress} />
      </LayoutProvider>,
    );

    const btn = screen.getByRole('button', { name: 'Lưu nhanh' });
    await fireEvent.press(btn);
    await fireEvent.press(btn);
    expect(onPress).toHaveBeenCalledTimes(1);

    await act(() => jest.advanceTimersByTimeAsync(601));
    await fireEvent.press(btn);
    expect(onPress).toHaveBeenCalledTimes(2);
  });
});

describe('Kiểm tra quyền sở hữu khi RLS lọc trả mảng rỗng [] (Tình huống 5)', () => {
  test('không báo thành công giả khi sửa/xóa bản ghi thuộc tài khoản khác', async () => {
    const emptySelect = jest.fn().mockResolvedValue({ data: [], error: null });
    const eq = jest.fn(() => ({ select: emptySelect }));
    jest.mocked(supabase.from).mockReturnValue({
      update: jest.fn(() => ({ eq })),
      delete: jest.fn(() => ({ eq })),
    } as unknown as ReturnType<typeof supabase.from>);

    const validInput = { durationMinutes: 15, occurredAt: new Date(), note: '' };

    await expect(activityRepo.update('other-act', validInput)).rejects.toThrow(
      'Không tìm thấy hoạt động để sửa.',
    );
    await expect(activityRepo.remove('other-act')).rejects.toThrow(
      'Không tìm thấy hoạt động để xóa.',
    );
    await expect(updateReminder('other-rem', { enabled: false })).rejects.toThrow(
      'Không tìm thấy lịch nhắc hoặc bạn không có quyền sửa.',
    );
    await expect(deleteReminder('other-rem')).rejects.toThrow(
      'Không tìm thấy lịch nhắc hoặc bạn không có quyền xóa.',
    );
  });
});
