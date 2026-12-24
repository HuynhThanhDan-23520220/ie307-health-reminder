import { supabase } from '../src/services/supabase';
import { loadWidgetSnapshot, type WidgetSnapshot } from '../src/features/widget/widget-data';
import { getLittleStepsWidget } from '../src/features/widget/widget-native';
import {
  clearWidgetData,
  invalidatePendingWidgetRefresh,
  requestWidgetRefresh,
  resetWidgetSyncForTests,
  WIDGET_REFRESH_DEBOUNCE_MS,
} from '../src/features/widget/widget-sync';

jest.mock('../src/services/supabase', () => ({ supabase: { auth: { getSession: jest.fn() } } }));
jest.mock('../src/features/widget/widget-data', () => ({ loadWidgetSnapshot: jest.fn() }));
jest.mock('../src/features/widget/widget-native', () => ({ getLittleStepsWidget: jest.fn() }));

const widget = { updateSnapshot: jest.fn(), reload: jest.fn() };
const NOW = new Date('2026-12-23T07:00:00Z');
const snapshot: WidgetSnapshot = {
  userId: 'user-1', dateKey: '2026-12-23', validUntil: new Date('2026-12-23T17:00:00Z').getTime(),
  activityMinutes: 25, activityGoal: 30, waterMl: 1250, waterGoal: 2000, updatedAt: NOW.getTime(),
};

function signedIn(userId: string | null) {
  jest.mocked(supabase.auth.getSession).mockResolvedValue(
    { data: { session: userId ? { user: { id: userId } } : null }, error: null } as never);
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  resetWidgetSyncForTests();
  jest.mocked(getLittleStepsWidget).mockReturnValue(widget as never);
  jest.mocked(loadWidgetSnapshot).mockResolvedValue(snapshot);
  signedIn('user-1');
});
afterEach(() => jest.useRealTimers());

async function settle(promise: Promise<unknown>) {
  await jest.advanceTimersByTimeAsync(WIDGET_REFRESH_DEBOUNCE_MS);
  await promise;
}

test('gom nhiều lần ghi liên tiếp thành một lần đọc và một lần cập nhật widget', async () => {
  const all = Promise.all([requestWidgetRefresh(), requestWidgetRefresh(), requestWidgetRefresh()]);
  await settle(all);
  expect(loadWidgetSnapshot).toHaveBeenCalledTimes(1);
  expect(loadWidgetSnapshot).toHaveBeenCalledWith('user-1');
  expect(widget.updateSnapshot).toHaveBeenCalledTimes(1);
  expect(widget.updateSnapshot.mock.calls[0][0]).toMatchObject({
    signedIn: true,
    activity: { valueText: '25/30 phút' },
    water: { valueText: '1.250/2.000 ml' },
  });
});

test('chưa đăng nhập: widget về trạng thái mời đăng nhập, không đọc dữ liệu', async () => {
  signedIn(null);
  await settle(requestWidgetRefresh());
  expect(loadWidgetSnapshot).not.toHaveBeenCalled();
  expect(widget.updateSnapshot.mock.calls[0][0]).toMatchObject({ signedIn: false });
});

test('lỗi mạng: giữ nguyên widget, không ném lỗi ra thao tác chính', async () => {
  jest.mocked(loadWidgetSnapshot).mockRejectedValue(new Error('offline'));
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  await expect(settle(requestWidgetRefresh())).resolves.toBeUndefined();
  expect(widget.updateSnapshot).not.toHaveBeenCalled();
  warn.mockRestore();
});

test('đăng xuất trong lúc đang đọc dữ liệu thì bỏ kết quả cũ', async () => {
  let release!: (value: WidgetSnapshot) => void;
  jest.mocked(loadWidgetSnapshot).mockReturnValue(new Promise(resolve => { release = resolve; }));
  const pending = requestWidgetRefresh();
  await jest.advanceTimersByTimeAsync(WIDGET_REFRESH_DEBOUNCE_MS);
  invalidatePendingWidgetRefresh();
  release(snapshot);
  await pending;
  expect(widget.updateSnapshot).not.toHaveBeenCalled();
});

test('đổi tài khoản trong lúc đang đọc dữ liệu thì không hiện số liệu của tài khoản cũ', async () => {
  jest.mocked(supabase.auth.getSession)
    .mockResolvedValueOnce({ data: { session: { user: { id: 'user-1' } } }, error: null } as never)
    .mockResolvedValueOnce({ data: { session: { user: { id: 'user-2' } } }, error: null } as never);
  await settle(requestWidgetRefresh());
  expect(widget.updateSnapshot).not.toHaveBeenCalled();
});

test('sang ngày mới thì tự đọc lại số liệu đúng một lần', async () => {
  const nextDay = { ...snapshot, dateKey: '2026-12-24', validUntil: snapshot.validUntil + 24 * 3600 * 1000 };
  jest.mocked(loadWidgetSnapshot).mockResolvedValueOnce(snapshot).mockResolvedValueOnce(nextDay);
  await settle(requestWidgetRefresh());
  expect(loadWidgetSnapshot).toHaveBeenCalledTimes(1);
  await jest.advanceTimersByTimeAsync(11 * 3600 * 1000); // qua nửa đêm giờ Việt Nam
  expect(loadWidgetSnapshot).toHaveBeenCalledTimes(2);
});

test('số liệu trả về đã quá hạn thì không hẹn đọc lại liên tục', async () => {
  jest.mocked(loadWidgetSnapshot).mockResolvedValue({ ...snapshot, validUntil: NOW.getTime() - 1 });
  await settle(requestWidgetRefresh());
  await jest.advanceTimersByTimeAsync(60 * 1000);
  expect(loadWidgetSnapshot).toHaveBeenCalledTimes(1);
});

test('Expo Go / web không có widget: bỏ qua ngay, không gọi mạng', async () => {
  jest.mocked(getLittleStepsWidget).mockReturnValue(null);
  await expect(requestWidgetRefresh()).resolves.toBeUndefined();
  expect(supabase.auth.getSession).not.toHaveBeenCalled();
});

describe('clearWidgetData (đăng xuất / đổi tài khoản)', () => {
  test('đưa widget về trạng thái mời đăng nhập ngay, không gọi mạng', () => {
    clearWidgetData();
    expect(supabase.auth.getSession).not.toHaveBeenCalled();
    expect(widget.updateSnapshot).toHaveBeenCalledTimes(1);
    expect(widget.updateSnapshot.mock.calls[0][0]).toMatchObject({ signedIn: false });
    expect(JSON.stringify(widget.updateSnapshot.mock.calls[0][0])).not.toMatch(/1\.250|25\/30/);
  });

  test('số liệu đang đọc dở của tài khoản cũ không ghi đè lên widget đã xóa', async () => {
    let release!: (value: WidgetSnapshot) => void;
    jest.mocked(loadWidgetSnapshot).mockReturnValue(new Promise(resolve => { release = resolve; }));
    const pending = requestWidgetRefresh();
    await jest.advanceTimersByTimeAsync(WIDGET_REFRESH_DEBOUNCE_MS);
    clearWidgetData();
    release(snapshot);
    await pending;
    expect(widget.updateSnapshot).toHaveBeenCalledTimes(1);
    expect(widget.updateSnapshot.mock.calls[0][0]).toMatchObject({ signedIn: false });
  });

  test('hủy lịch đọc lại lúc nửa đêm của tài khoản cũ', async () => {
    await settle(requestWidgetRefresh());
    clearWidgetData();
    await jest.advanceTimersByTimeAsync(24 * 3600 * 1000);
    expect(loadWidgetSnapshot).toHaveBeenCalledTimes(1);
  });

  test('lỗi native khi xóa không chặn đăng xuất; không có widget thì bỏ qua', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    widget.updateSnapshot.mockImplementationOnce(() => { throw new Error('native'); });
    expect(() => clearWidgetData()).not.toThrow();
    warn.mockRestore();
    jest.mocked(getLittleStepsWidget).mockReturnValue(null);
    expect(() => clearWidgetData()).not.toThrow();
  });
});
