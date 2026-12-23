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

function mockListQuery(resolver: () => Promise<{ data: unknown; error: unknown }>) {
  const order = jest.fn(resolver);
  const lt = jest.fn(() => ({ order }));
  const gte = jest.fn(() => ({ lt }));
  const select = jest.fn(() => ({ gte }));
  jest.mocked(supabase.from).mockReturnValue({
    select,
  } as unknown as ReturnType<typeof supabase.from>);
  return order;
}

beforeEach(() => {
  jest.clearAllMocks();
});

afterEach(() => {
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
    const lt = jest.fn(() => ({ order }));
    const gte = jest.fn(() => ({ lt }));
    const select = jest.fn(() => ({ gte }));
    jest.mocked(supabase.from).mockReturnValue({
      select,
    } as unknown as ReturnType<typeof supabase.from>);

    await render(
      <LayoutProvider>
        <ActivityListScreen />
      </LayoutProvider>,
    );

    expect(await screen.findByText('Mất kết nối mạng')).toBeOnTheScreen();
    expect(screen.queryByText('0 lần ghi')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));

    expect(await screen.findByText('Đi bộ quanh sân')).toBeOnTheScreen();
    expect(screen.getByText('Đi bộ')).toBeOnTheScreen();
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

  test('activityRepo.create bỏ qua lỗi trùng khóa 23505 nhưng vẫn ném các lỗi khác', async () => {
    const input = { durationMinutes: 10, occurredAt: new Date(), note: 'Giãn cơ' };

    jest.mocked(supabase.from).mockReturnValue({
      insert: jest.fn().mockResolvedValue({ error: { code: '23505', message: 'duplicate' } }),
    } as unknown as ReturnType<typeof supabase.from>);
    await expect(activityRepo.create(input, 'req-1')).resolves.toBeUndefined();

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
