import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AuthApiError } from '@supabase/supabase-js';
import App from '../App';
import { supabase, otpSupabase } from '../src/services/supabase';
import { readCachedProfilePreferences } from '../src/features/profile/profile.service';

jest.mock('expo-linking', () => ({
  createURL: jest.fn((path: string) => 'littlesteps://' + path),
  getInitialURL: jest.fn(async () => null),
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
}));

// Đồng bộ ngầm có test riêng (reminder-sync, notification-events); tắt ở đây để log gọn.
jest.mock('../src/features/reminders/services/reminder-sync', () => ({
  ...jest.requireActual('../src/features/reminders/services/reminder-sync'),
  createAutoSync: () => async () => undefined,
}));

jest.mock('../src/services/supabase', () => ({
  supabase: {
    from: jest.fn(),
    auth: {
      getSession: jest.fn(),
      onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
      signInWithPassword: jest.fn(),
      signOut: jest.fn(),
      startAutoRefresh: jest.fn(),
      stopAutoRefresh: jest.fn(),
    },
  },
  otpSupabase: { auth: { signUp: jest.fn(), verifyOtp: jest.fn(), signOut: jest.fn(), getSession: jest.fn(), resend: jest.fn() } },
}));

jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(supabase.auth.getSession).mockResolvedValue({ data: { session: null }, error: null });
  jest.mocked(otpSupabase.auth.signOut).mockResolvedValue({ error: null });
});

test('App mở form đăng nhập LittleSteps và gửi đăng nhập bằng dữ liệu đã nhập', async () => {
  const user = { id: 'test-user', aud: 'authenticated', created_at: '', app_metadata: {}, user_metadata: {} };
  jest.mocked(supabase.auth.signInWithPassword).mockResolvedValue({
    data: { user, session: { access_token: 'test-access', refresh_token: 'test-refresh', token_type: 'bearer', expires_in: 3600, user } }, error: null,
  });
  await render(<App />);
  expect(screen.getByLabelText('LittleSteps')).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText('Email'), 'test@example.com');
  await fireEvent.changeText(screen.getByLabelText('Mật khẩu'), 'password');
  await fireEvent.press(screen.getByRole('button', { name: 'Đăng nhập' }));
  expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'test@example.com', password: 'password' });
});

test('mỗi ô mật khẩu được ẩn riêng và trở về mặc định khi chuyển biểu mẫu', async () => {
  await render(<App />);
  const password = () => screen.getByLabelText('Mật khẩu');
  expect(password().props.secureTextEntry).toBe(true);
  await fireEvent.changeText(password(), 'test-password');
  await fireEvent.press(screen.getByRole('button', { name: 'Hiện mật khẩu' }));
  expect(password().props.secureTextEntry).toBe(false);
  await fireEvent.press(screen.getByRole('button', { name: 'Tạo tài khoản' }));
  expect(password().props.value).toBe('');
  expect(password().props.secureTextEntry).toBe(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Hiện mật khẩu' }));
  expect(screen.getByLabelText('Nhập lại mật khẩu').props.secureTextEntry).toBe(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Ẩn mật khẩu' }));
  expect(password().props.secureTextEntry).toBe(true);
});

test('form đăng ký chặn mật khẩu khác nhau, xác minh OTP rồi về đăng nhập, không vào Trang chủ', async () => {
  const user = { id: 'new-user', email: 'new@example.com', aud: 'authenticated', created_at: '', app_metadata: {}, user_metadata: {} };
  jest.mocked(otpSupabase.auth.signUp).mockResolvedValue({ data: { user, session: null }, error: null });
  jest.mocked(otpSupabase.auth.verifyOtp).mockResolvedValue({ data: { user, session: { access_token: 'test-access', refresh_token: 'test-refresh', token_type: 'bearer', expires_in: 3600, user } }, error: null });
  await render(<App />);
  await fireEvent.press(screen.getByRole('button', { name: 'Tạo tài khoản' }));
  await fireEvent.changeText(screen.getByLabelText('Email'), 'new@example.com');
  await fireEvent.changeText(screen.getByLabelText('Mật khẩu'), 'new-password');
  await fireEvent.changeText(screen.getByLabelText('Nhập lại mật khẩu'), 'different');
  await fireEvent.press(screen.getByRole('button', { name: 'Đăng ký' }));
  expect(screen.getByText('Hai mật khẩu không khớp.')).toBeOnTheScreen();
  expect(otpSupabase.auth.signUp).not.toHaveBeenCalled();

  await fireEvent.changeText(screen.getByLabelText('Nhập lại mật khẩu'), 'new-password');
  await act(async () => { await fireEvent.press(screen.getByRole('button', { name: 'Đăng ký' })); });
  expect(otpSupabase.auth.signUp).toHaveBeenCalledWith({ email: 'new@example.com', password: 'new-password' });
  expect(screen.getByText(/Nếu new@example.com đủ điều kiện đăng ký, bạn sẽ nhận được mã OTP/)).toBeOnTheScreen();
  expect(screen.queryByText('Đã có phiên đăng nhập')).toBeNull();
  expect(screen.getByRole('header', { name: 'Xác nhận email' })).toBeOnTheScreen();
  expect(screen.queryByLabelText('Nhập lại mật khẩu')).toBeNull();
  expect(screen.queryByLabelText('Mật khẩu')).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Mã OTP'), '123456');
  await fireEvent.press(screen.getByRole('button', { name: 'Xác minh mã OTP' }));
  expect(otpSupabase.auth.verifyOtp).toHaveBeenCalledWith({ email: 'new@example.com', token: '123456', type: 'email' });
  expect(otpSupabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  expect(await screen.findByText('Đăng ký tài khoản thành công. Vui lòng đăng nhập.')).toBeOnTheScreen();
  expect(screen.getByLabelText('Email').props.value).toBe('new@example.com');
  expect(screen.getByLabelText('Mật khẩu').props.value).toBe('');
  expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeOnTheScreen();
});

test('đăng ký bằng email đã xác nhận nhận phản hồi giả lập và hiển thị thông báo trung lập', async () => {
  const user = { id: 'obfuscated-user', aud: 'authenticated', created_at: '', app_metadata: {}, user_metadata: {}, identities: [] };
  jest.mocked(otpSupabase.auth.signUp).mockResolvedValue({ data: { user, session: null }, error: null });
  await render(<App />);
  await fireEvent.press(screen.getByRole('button', { name: 'Tạo tài khoản' }));
  await fireEvent.changeText(screen.getByLabelText('Email'), 'existing@example.com');
  await fireEvent.changeText(screen.getByLabelText('Mật khẩu'), 'new-password');
  await fireEvent.changeText(screen.getByLabelText('Nhập lại mật khẩu'), 'new-password');
  await fireEvent.press(screen.getByRole('button', { name: 'Đăng ký' }));
  expect(await screen.findByText(/Nếu existing@example.com đủ điều kiện đăng ký, bạn sẽ nhận được mã OTP/)).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Quay lại đăng nhập' })).toBeOnTheScreen();
  expect(screen.queryByText('Đã có phiên đăng nhập')).toBeNull();
});

test('OTP sai hoặc hết hạn giữ màn nhập mã; quay lại đăng nhập không tự tạo phiên', async () => {
  const user = { id: 'new-user', email: 'new@example.com', aud: 'authenticated', created_at: '', app_metadata: {}, user_metadata: {} };
  jest.mocked(otpSupabase.auth.signUp).mockResolvedValue({ data: { user, session: null }, error: null });
  jest.mocked(otpSupabase.auth.verifyOtp).mockResolvedValue({ data: { user: null, session: null }, error: new AuthApiError('expired', 403, 'otp_expired') });
  await render(<App />);
  await fireEvent.press(screen.getByRole('button', { name: 'Tạo tài khoản' }));
  await fireEvent.changeText(screen.getByLabelText('Email'), 'new@example.com');
  await fireEvent.changeText(screen.getByLabelText('Mật khẩu'), 'new-password');
  await fireEvent.changeText(screen.getByLabelText('Nhập lại mật khẩu'), 'new-password');
  await fireEvent.press(screen.getByRole('button', { name: 'Đăng ký' }));
  await fireEvent.changeText(await screen.findByLabelText('Mã OTP'), '123456');
  await fireEvent.press(screen.getByRole('button', { name: 'Xác minh mã OTP' }));
  expect(await screen.findByText(/Mã OTP không đúng/)).toBeOnTheScreen();
  expect(screen.getByLabelText('Mã OTP')).toBeOnTheScreen();
  expect(screen.queryByText(/Đăng ký tài khoản thành công/)).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Quay lại đăng nhập' }));
  expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeOnTheScreen();
  expect(screen.queryByLabelText('Mật khẩu mới')).toBeNull();
  expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled();
});

test('mở tab Tài khoản, đọc hồ sơ theo UID và về form đăng nhập khi đăng xuất', async () => {
  const user = { id: 'profile-test-user', email: 'test@example.com', aud: 'authenticated', created_at: '', app_metadata: {}, user_metadata: {} };
  jest.mocked(supabase.auth.getSession).mockResolvedValue({
    data: { session: { access_token: 'test-access', refresh_token: 'test-refresh', token_type: 'bearer', expires_in: 3600, user } }, error: null,
  });
  const profile = { user_id: user.id, display_name: 'Hồ sơ thử', birth_date: null, avatar_url: null,
    time_zone: 'Asia/Ho_Chi_Minh', focus_duration_minutes: 45, break_duration_minutes: 5, snooze_minutes: 5, quiet_hours: [],
    created_at: '', updated_at: '' };
  const eq = jest.fn().mockResolvedValue({ data: [profile], error: null });
  const select = jest.fn(() => ({ eq }));
  const updateSelect = jest.fn().mockResolvedValue({ data: [{ ...profile, display_name: 'Tên mới', snooze_minutes: 10 }], error: null });
  const updateEq = jest.fn(() => ({ select: updateSelect }));
  const update = jest.fn(() => ({ eq: updateEq }));
  (supabase.from as jest.Mock).mockReturnValue({ select, update });
  jest.mocked(supabase.auth.signOut).mockImplementation(async () => {
    jest.mocked(supabase.auth.onAuthStateChange).mock.calls[0][0]('SIGNED_OUT', null);
    return { error: null };
  });

  await render(<App />);
  await fireEvent.press(await screen.findByRole('button', { name: /^Tài khoản, tab/ }));
  expect(supabase.from).toHaveBeenCalledWith('profiles');
  expect(eq).toHaveBeenCalledWith('user_id', user.id);
  expect(await screen.findByText('Hồ sơ thử')).toBeOnTheScreen();
  expect(screen.getByText('Asia/Ho_Chi_Minh')).toBeOnTheScreen();
  expect(screen.queryByText(/profile-test-user/)).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Chỉnh sửa hồ sơ' }));
  await fireEvent.changeText(screen.getByLabelText('Tên hiển thị'), 'Tên mới');
  await fireEvent.changeText(screen.getByLabelText('Thời gian hoãn (phút)'), '0');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu hồ sơ' }));
  expect(await screen.findByText('Nhập số nguyên từ 1 đến 1440 phút.')).toBeOnTheScreen();
  expect(update).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Thời gian hoãn (phút)'), '10');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu hồ sơ' }));
  expect(await screen.findByText('Đã lưu hồ sơ thành công.')).toBeOnTheScreen();
  expect(update).toHaveBeenCalledWith({ display_name: 'Tên mới', birth_date: null, time_zone: 'Asia/Ho_Chi_Minh',
    focus_duration_minutes: 45, break_duration_minutes: 5, snooze_minutes: 10, quiet_hours: [] });
  expect(updateEq).toHaveBeenCalledWith('user_id', user.id);
  expect(screen.getByText('Tên mới')).toBeOnTheScreen();
  expect(await readCachedProfilePreferences(user.id)).toEqual({ focus_duration_minutes: 45, break_duration_minutes: 5, snooze_minutes: 10, quiet_hours: [] });
  expect(await readCachedProfilePreferences('another-user')).toEqual({ focus_duration_minutes: 45, break_duration_minutes: 5, snooze_minutes: 5, quiet_hours: [] });
  await fireEvent.press(screen.getByRole('button', { name: 'Đăng xuất' }));
  expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  expect(screen.queryByText(/Hồ sơ thử/)).toBeNull();
  expect(screen.getByLabelText('Email')).toBeOnTheScreen();
});

test('lưu nhiều giờ yên lặng từ tùy chọn nhắc nhở, cache theo UID và đồng bộ lịch', async () => {
  const user = { id: 'quiet-profile-user', email: 'test@example.com', aud: 'authenticated', created_at: '', app_metadata: {}, user_metadata: {} };
  jest.mocked(supabase.auth.getSession).mockResolvedValue({
    data: { session: { access_token: 'test-access', refresh_token: 'test-refresh', token_type: 'bearer', expires_in: 3600, user } }, error: null,
  });
  const night = { name: 'Nghỉ đêm', start_time: '22:00', end_time: '06:00', enabled: true };
  let profile = { user_id: user.id, display_name: 'Kiểm thử giờ yên lặng', birth_date: null, avatar_url: null,
    time_zone: 'Asia/Ho_Chi_Minh', focus_duration_minutes: 45, break_duration_minutes: 5, snooze_minutes: 5,
    quiet_hours: [night], created_at: '', updated_at: '' };
  const eq = jest.fn(async () => ({ data: [profile], error: null }));
  const order = jest.fn(async () => ({ data: [], error: null }));
  const update = jest.fn((payload) => {
    profile = { ...profile, ...payload };
    return { eq: () => ({ select: async () => ({ data: [profile], error: null }) }) };
  });
  (supabase.from as jest.Mock).mockImplementation((table) => table === 'profiles'
    ? { select: () => ({ eq }), update } : { select: () => ({ order }) });
  await render(<App />);
  await fireEvent.press(await screen.findByRole('button', { name: /^Tài khoản, tab/ }));
  expect(await screen.findByText('Nghỉ đêm')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Chỉnh sửa hồ sơ' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Thêm giờ yên lặng' }));
  await fireEvent.changeText(screen.getByLabelText('Tên khung giờ 2'), 'Nghỉ trưa');
  await fireEvent(screen.getByLabelText('Bật giờ yên lặng 1'), 'valueChange', false);
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu hồ sơ' }));
  expect(await screen.findByText('Đã lưu hồ sơ thành công.')).toBeOnTheScreen();
  const expected = [{ ...night, enabled: false }, { name: 'Nghỉ trưa', start_time: '12:00', end_time: '13:00', enabled: true }];
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ quiet_hours: expected }));
  expect((await readCachedProfilePreferences(user.id)).quiet_hours).toEqual(expected);
  expect(order).toHaveBeenCalled();
  expect(await screen.findByText('Nghỉ trưa')).toBeOnTheScreen();
});
