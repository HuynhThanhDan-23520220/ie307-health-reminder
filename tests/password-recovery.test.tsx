import { fireEvent, render, screen } from '@testing-library/react-native';
import { AuthApiError } from '@supabase/supabase-js';
import App from '../App';
import { supabase, otpSupabase } from '../src/services/supabase';

// AppNavigator vẫn dùng linking cho các route nghiệp vụ; OTP không dùng callback URL.
jest.mock('expo-linking', () => ({
  createURL: jest.fn((path: string) => 'littlesteps://' + path),
  getInitialURL: jest.fn(async () => null),
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
}));
jest.mock('../src/services/supabase', () => ({
  supabase: { auth: {
    getSession: jest.fn(), onAuthStateChange: jest.fn(), startAutoRefresh: jest.fn(), stopAutoRefresh: jest.fn(), signInWithPassword: jest.fn(), signOut: jest.fn(),
  } },
  otpSupabase: { auth: {
    resetPasswordForEmail: jest.fn(), verifyOtp: jest.fn(), getSession: jest.fn(), updateUser: jest.fn(), signOut: jest.fn(),
  } },
}));
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

const user = { id: 'recovery-user', email: 'test@example.com', aud: 'authenticated', created_at: '', app_metadata: {}, user_metadata: {} };
const session = { access_token: 'test-access', refresh_token: 'test-refresh', token_type: 'bearer' as const, expires_in: 3600, user };

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(supabase.auth.getSession).mockResolvedValue({ data: { session: null }, error: null });
  jest.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
    data: { subscription: { id: 'test', callback: jest.fn(), unsubscribe: jest.fn() } },
  });
  jest.mocked(otpSupabase.auth.resetPasswordForEmail).mockResolvedValue({ data: {}, error: null });
  jest.mocked(otpSupabase.auth.verifyOtp).mockResolvedValue({ data: { user, session }, error: null });
  jest.mocked(otpSupabase.auth.getSession).mockResolvedValue({ data: { session }, error: null });
  jest.mocked(otpSupabase.auth.updateUser).mockResolvedValue({ data: { user }, error: null });
  jest.mocked(otpSupabase.auth.signOut).mockResolvedValue({ error: null });
});

async function requestCode() {
  await render(<App />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Quên mật khẩu?' }));
  await fireEvent.changeText(screen.getByLabelText('Email'), ' test@example.com ');
  await fireEvent.press(screen.getByRole('button', { name: 'Gửi mã OTP' }));
  expect(await screen.findByLabelText('Mã OTP')).toBeOnTheScreen();
}

async function verifyCode() {
  await fireEvent.changeText(screen.getByLabelText('Mã OTP'), '123456');
  await fireEvent.press(screen.getByRole('button', { name: 'Xác minh mã OTP' }));
}

test('quên mật khẩu kiểm tra email, gửi OTP không kèm redirect, chưa cho đổi mật khẩu', async () => {
  await render(<App />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Quên mật khẩu?' }));
  await fireEvent.changeText(screen.getByLabelText('Email'), 'invalid');
  await fireEvent.press(screen.getByRole('button', { name: 'Gửi mã OTP' }));
  expect(otpSupabase.auth.resetPasswordForEmail).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Email'), ' test@example.com ');
  await fireEvent.press(screen.getByRole('button', { name: 'Gửi mã OTP' }));
  expect(otpSupabase.auth.resetPasswordForEmail).toHaveBeenCalledWith('test@example.com');
  expect(await screen.findByLabelText('Mã OTP')).toBeOnTheScreen();
  expect(screen.getByText(/Nếu test@example.com có tài khoản/)).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: /^Gửi lại mã/ })).toBeDisabled();
  expect(screen.queryByLabelText('Mật khẩu mới')).toBeNull();
  expect(otpSupabase.auth.updateUser).not.toHaveBeenCalled();
});

test('giới hạn gửi email giữ form, không báo đã gửi OTP', async () => {
  jest.mocked(otpSupabase.auth.resetPasswordForEmail).mockResolvedValue({ data: null, error: new AuthApiError('email rate limit exceeded', 429, 'over_email_send_rate_limit') });
  await render(<App />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Quên mật khẩu?' }));
  await fireEvent.changeText(screen.getByLabelText('Email'), 'test@example.com');
  await fireEvent.press(screen.getByRole('button', { name: 'Gửi mã OTP' }));
  expect(await screen.findByText('Đã vượt quá giới hạn gửi email. Vui lòng thử lại sau.')).toBeOnTheScreen();
  expect(screen.queryByLabelText('Mã OTP')).toBeNull();
});

test('OTP recovery đúng mở form, chặn mật khẩu không khớp, đổi xong tự về login', async () => {
  await requestCode();
  await verifyCode();
  expect(otpSupabase.auth.verifyOtp).toHaveBeenCalledWith({ email: 'test@example.com', token: '123456', type: 'recovery' });
  expect(await screen.findByLabelText('Mật khẩu mới')).toBeOnTheScreen();
  expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Mật khẩu mới'), ' new-password ');
  await fireEvent.changeText(screen.getByLabelText('Nhập lại mật khẩu mới'), 'different');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu mật khẩu mới' }));
  expect(otpSupabase.auth.updateUser).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Nhập lại mật khẩu mới'), ' new-password ');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu mật khẩu mới' }));
  expect(otpSupabase.auth.updateUser).toHaveBeenCalledWith({ password: ' new-password ' });
  expect(otpSupabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  expect(await screen.findByText(/Đã đổi mật khẩu thành công/)).toBeOnTheScreen();
  expect(screen.getByLabelText('Email').props.value).toBe('test@example.com');
  expect(screen.getByLabelText('Mật khẩu').props.value).toBe('');
  expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeOnTheScreen();
});

test('OTP hết hạn không cho mở màn đặt lại mật khẩu', async () => {
  jest.mocked(otpSupabase.auth.verifyOtp).mockResolvedValue({ data: { user: null, session: null }, error: new AuthApiError('expired', 403, 'otp_expired') });
  await requestCode();
  await verifyCode();
  expect(await screen.findByText(/Mã OTP không đúng/)).toBeOnTheScreen();
  expect(screen.queryByLabelText('Mật khẩu mới')).toBeNull();
  expect(otpSupabase.auth.updateUser).not.toHaveBeenCalled();
});

test('lỗi đổi mật khẩu giữ form để thử lại, không đóng phiên hoặc báo thành công', async () => {
  jest.mocked(otpSupabase.auth.updateUser).mockRejectedValue(new TypeError('Network request failed'));
  await requestCode();
  await verifyCode();
  await fireEvent.changeText(await screen.findByLabelText('Mật khẩu mới'), 'new-password');
  await fireEvent.changeText(screen.getByLabelText('Nhập lại mật khẩu mới'), 'new-password');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu mật khẩu mới' }));
  expect(await screen.findByText(/Không thể kết nối dịch vụ xác thực/)).toBeOnTheScreen();
  expect(screen.queryByText(/Đã đổi mật khẩu thành công/)).toBeNull();
  expect(screen.getByLabelText('Mật khẩu mới')).toBeOnTheScreen();
  expect(otpSupabase.auth.signOut).not.toHaveBeenCalled();
});

test('hủy sau xác minh OTP đóng phiên tạm và không đổi mật khẩu', async () => {
  await requestCode();
  await verifyCode();
  await fireEvent.press(await screen.findByRole('button', { name: 'Hủy và quay lại đăng nhập' }));
  expect(otpSupabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  expect(otpSupabase.auth.updateUser).not.toHaveBeenCalled();
  expect(await screen.findByRole('button', { name: 'Đăng nhập' })).toBeOnTheScreen();
});

test('phiên OTP sai tài khoản hoặc đã hết hạn không được dùng để cập nhật mật khẩu', async () => {
  jest.mocked(otpSupabase.auth.getSession).mockResolvedValue({ data: { session: { ...session, user: { ...user, id: 'another-user' } } }, error: null });
  await requestCode();
  await verifyCode();
  await fireEvent.changeText(await screen.findByLabelText('Mật khẩu mới'), 'new-password');
  await fireEvent.changeText(screen.getByLabelText('Nhập lại mật khẩu mới'), 'new-password');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu mật khẩu mới' }));
  expect(await screen.findByText(/Phiên khôi phục đã kết thúc/)).toBeOnTheScreen();
  expect(otpSupabase.auth.updateUser).not.toHaveBeenCalled();
});
