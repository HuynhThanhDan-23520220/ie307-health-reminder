import { act, render } from '@testing-library/react-native';
import { useEffect } from 'react';
import type { Session } from '@supabase/supabase-js';
import { AuthApiError } from '@supabase/supabase-js';
import { AuthProvider } from '../src/features/auth/providers/AuthProvider';
import { useAuth } from '../src/features/auth/hooks/useAuth';
import { supabase, otpSupabase } from '../src/services/supabase';
import { toAuthOperationError } from '../src/features/auth/services/auth.service';
import { clearWidgetData } from '../src/features/widget/widget-sync';

jest.mock('../src/features/widget/widget-sync', () => ({ clearWidgetData: jest.fn() }));

jest.mock('expo-linking', () => ({
  createURL: jest.fn((path: string) => 'littlesteps://' + path),
  getInitialURL: jest.fn(async () => null),
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
}));

jest.mock('../src/services/supabase', () => ({
  supabase: {
    auth: {
      getSession: jest.fn(),
      onAuthStateChange: jest.fn(),
      signInWithPassword: jest.fn(),
      signOut: jest.fn(),
      startAutoRefresh: jest.fn(),
      stopAutoRefresh: jest.fn(),
    },
  },
  otpSupabase: { auth: { signUp: jest.fn(), signOut: jest.fn(), verifyOtp: jest.fn(), resend: jest.fn(), resetPasswordForEmail: jest.fn(), getSession: jest.fn(), updateUser: jest.fn() } },
}));

const session: Session = {
  access_token: 'test-access',
  refresh_token: 'test-refresh',
  token_type: 'bearer',
  expires_in: 3600,
  user: { id: 'test-user', aud: 'authenticated', created_at: '', app_metadata: {}, user_metadata: {} },
};

let auth: ReturnType<typeof useAuth>;
const unsubscribe = jest.fn();

function Probe() {
  const value = useAuth();
  useEffect(() => { auth = value; }, [value]);
  return null;
}

function emit(event: Parameters<Parameters<typeof supabase.auth.onAuthStateChange>[0]>[0], nextSession: Session | null) {
  const callback = jest.mocked(supabase.auth.onAuthStateChange).mock.calls[0][0];
  return callback(event, nextSession);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(supabase.auth.onAuthStateChange).mockReturnValue({
    data: { subscription: { id: 'test', callback: jest.fn(), unsubscribe } },
  });
  jest.mocked(supabase.auth.getSession).mockResolvedValue({ data: { session: null }, error: null });
  jest.mocked(otpSupabase.auth.signOut).mockResolvedValue({ error: null });
  jest.mocked(otpSupabase.auth.getSession).mockResolvedValue({ data: { session: null }, error: null });
});

test('kết quả khôi phục cũ không ghi đè phiên vừa đăng nhập; hủy subscription khi tháo Provider', async () => {
  let resolveRestore!: (value: Awaited<ReturnType<typeof supabase.auth.getSession>>) => void;
  jest.mocked(supabase.auth.getSession).mockReturnValue(new Promise((resolve) => { resolveRestore = resolve; }));

  const view = await render(<AuthProvider><Probe /></AuthProvider>);
  expect(auth.isInitializing).toBe(true);

  await act(() => { emit('SIGNED_IN', session); });
  await act(async () => { resolveRestore({ data: { session: null }, error: null }); });

  expect(auth.session).toEqual(session);
  expect(auth.isInitializing).toBe(false);
  await view.unmount();
  expect(unsubscribe).toHaveBeenCalledTimes(1);
});

test('chặn thao tác đồng thời và giữ nguyên mật khẩu khi gửi đăng nhập', async () => {
  let resolveSignIn!: (value: Awaited<ReturnType<typeof supabase.auth.signInWithPassword>>) => void;
  jest.mocked(supabase.auth.signInWithPassword).mockReturnValue(new Promise((resolve) => { resolveSignIn = resolve; }));
  await render(<AuthProvider><Probe /></AuthProvider>);

  let signingIn!: Promise<void>;
  await act(() => { signingIn = auth.signIn(' test@example.com ', ' password '); });
  expect(auth.isSigningIn).toBe(true);
  await expect(auth.signOut()).rejects.toMatchObject({ code: 'operation_in_progress' });
  expect(supabase.auth.signOut).not.toHaveBeenCalled();
  expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'test@example.com', password: ' password ' });

  await act(async () => {
    emit('SIGNED_IN', session);
    resolveSignIn({ data: { user: session.user, session }, error: null });
    await signingIn;
  });
  expect(auth.isSigningIn).toBe(false);
  expect(auth.user?.id).toBe(session.user.id);
});

test('giữ trạng thái đã đăng xuất nếu SDK xóa phiên rồi báo lỗi mạng', async () => {
  await render(<AuthProvider><Probe /></AuthProvider>);
  await act(() => { emit('SIGNED_IN', session); });
  jest.mocked(supabase.auth.signOut).mockImplementation(async () => {
    emit('SIGNED_OUT', null);
    throw new TypeError('Network request failed');
  });

  await act(async () => {
    await expect(auth.signOut()).rejects.toMatchObject({ code: 'connection_error' });
  });

  expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  expect(auth.session).toBeNull();
  expect(auth.error?.code).toBe('connection_error');
  expect(auth.isSigningOut).toBe(false);
});

test('đăng ký cần xác nhận email chưa tạo phiên đăng nhập', async () => {
  jest.mocked(otpSupabase.auth.signUp).mockResolvedValue({ data: { user: session.user, session: null }, error: null });
  await render(<AuthProvider><Probe /></AuthProvider>);
  await act(async () => {
    await expect(auth.signUp(' new@example.com ', 'new-password')).resolves.toEqual({ requiresEmailConfirmation: true });
  });
  expect(otpSupabase.auth.signUp).toHaveBeenCalledWith({ email: 'new@example.com', password: 'new-password' });
  expect(auth.otpChallenge).toEqual({ email: 'new@example.com', purpose: 'signup' });
  expect(auth.session).toBeNull();
  expect(auth.isSigningUp).toBe(false);
});

test('không cho đổi mật khẩu qua Context nếu chưa vào luồng khôi phục', async () => {
  await render(<AuthProvider><Probe /></AuthProvider>);
  await act(() => { emit('SIGNED_IN', session); });
  await act(async () => {
    await expect(auth.updatePassword('new-password')).rejects.toMatchObject({ code: 'recovery_required' });
  });
  expect(auth.passwordRecovery).toBe('none');
});

test('phản hồi đăng ký giả lập không tạo phiên và không bị phân biệt với yêu cầu xác nhận', async () => {
  jest.mocked(otpSupabase.auth.signUp).mockResolvedValue({ data: { user: { ...session.user, identities: [] }, session: null }, error: null });
  await render(<AuthProvider><Probe /></AuthProvider>);
  await act(async () => {
    await expect(auth.signUp('existing@example.com', 'new-password')).resolves.toEqual({ requiresEmailConfirmation: true });
  });
  expect(auth.session).toBeNull();
});

test('Confirm Email tắt: không tự đăng nhập bằng phiên được tạo từ signup', async () => {
  jest.mocked(otpSupabase.auth.signUp).mockResolvedValue({ data: { user: session.user, session }, error: null });
  await render(<AuthProvider><Probe /></AuthProvider>);
  await act(async () => {
    await expect(auth.signUp('new@example.com', 'new-password')).rejects.toMatchObject({ code: 'email_confirmation_disabled' });
  });
  expect(otpSupabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  expect(auth.session).toBeNull();
  expect(auth.otpChallenge).toBeNull();
});

test('chỉ cho gửi lại OTP của email đã yêu cầu, và signup dùng resend thay vì tạo tài khoản lại', async () => {
  jest.mocked(otpSupabase.auth.signUp).mockResolvedValue({ data: { user: session.user, session: null }, error: null });
  jest.mocked(otpSupabase.auth.resend).mockResolvedValue({ data: { user: null, session: null }, error: null });
  await render(<AuthProvider><Probe /></AuthProvider>);
  await act(async () => { await expect(auth.resendOtp()).rejects.toMatchObject({ code: 'otp_required' }); });
  await act(async () => { await auth.signUp('new@example.com', 'new-password'); });
  await act(async () => { await auth.resendOtp(); });
  expect(otpSupabase.auth.resend).toHaveBeenCalledWith({ email: 'new@example.com', type: 'signup' });
  expect(otpSupabase.auth.signUp).toHaveBeenCalledTimes(1);
});

test('gửi lại mã recovery gọi resetPasswordForEmail, không dùng resend signup', async () => {
  jest.mocked(otpSupabase.auth.resetPasswordForEmail).mockResolvedValue({ data: {}, error: null });
  await render(<AuthProvider><Probe /></AuthProvider>);
  await act(async () => { await auth.requestPasswordReset(' reset@example.com '); });
  await act(async () => { await auth.resendOtp(); });
  expect(otpSupabase.auth.resetPasswordForEmail).toHaveBeenNthCalledWith(1, 'reset@example.com');
  expect(otpSupabase.auth.resetPasswordForEmail).toHaveBeenNthCalledWith(2, 'reset@example.com');
  expect(otpSupabase.auth.resend).not.toHaveBeenCalled();
  expect(auth.otpChallenge).toEqual({ email: 'reset@example.com', purpose: 'recovery' });
});

test('lỗi quá giới hạn gửi email dùng thông báo chung', () => {
  expect(toAuthOperationError(new AuthApiError('email rate limit exceeded', 429, 'over_email_send_rate_limit'))).toMatchObject({
    code: 'over_email_send_rate_limit', status: 429, message: 'Đã vượt quá giới hạn gửi email. Vui lòng thử lại sau.',
  });
});

describe('[Widget] xóa dữ liệu widget theo phiên đăng nhập', () => {
  const other: Session = { ...session, user: { ...session.user, id: 'other-user' } };

  test('đăng xuất thì xóa widget; làm mới token cùng tài khoản thì giữ nguyên', async () => {
    jest.mocked(supabase.auth.getSession).mockResolvedValue({ data: { session }, error: null });
    await render(<AuthProvider><Probe /></AuthProvider>);
    await act(() => { emit('TOKEN_REFRESHED', session); });
    expect(clearWidgetData).not.toHaveBeenCalled();
    await act(() => { emit('SIGNED_OUT', null); });
    expect(clearWidgetData).toHaveBeenCalledTimes(1);
  });

  test('đổi sang tài khoản khác thì xóa số liệu của tài khoản cũ', async () => {
    await render(<AuthProvider><Probe /></AuthProvider>);
    await act(() => { emit('SIGNED_IN', session); });
    expect(clearWidgetData).not.toHaveBeenCalled();
    await act(() => { emit('SIGNED_IN', other); });
    expect(clearWidgetData).toHaveBeenCalledTimes(1);
  });
});
