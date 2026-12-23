import { isAuthError, isAuthRetryableFetchError } from '@supabase/supabase-js';
import { supabase, otpSupabase } from '../../../services/supabase';

export type OtpPurpose = 'signup' | 'recovery';

export class AuthOperationError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'AuthOperationError';
  }
}

export function toAuthOperationError(error: unknown): AuthOperationError {
  if (error instanceof AuthOperationError) return error;

  if (isAuthRetryableFetchError(error) || error instanceof TypeError) {
    return new AuthOperationError(
      'connection_error',
      'Không thể kết nối dịch vụ xác thực. Kiểm tra mạng và thử lại.',
    );
  }

  if (isAuthError(error)) {
    const messages: Record<string, string> = {
      invalid_credentials: 'Email hoặc mật khẩu không đúng.',
      email_not_confirmed: 'Bạn cần xác nhận email trước khi đăng nhập.',
      refresh_token_not_found: 'Phiên đã kết thúc. Vui lòng đăng nhập lại.',
      refresh_token_already_used: 'Không thể làm mới phiên. Vui lòng đăng nhập lại.',
      over_request_rate_limit: 'Bạn thao tác quá nhanh. Hãy chờ rồi thử lại.',
      user_banned: 'Tài khoản đang bị khóa.',
      weak_password: 'Mật khẩu chưa đáp ứng chính sách của project Supabase.',
      user_already_exists: 'Email đã được đăng ký. Hãy thử đăng nhập.',
      email_exists: 'Email đã được đăng ký. Hãy thử đăng nhập.',
      email_address_invalid: 'Địa chỉ email không hợp lệ.',
      signup_disabled: 'Project Supabase chưa cho phép đăng ký tài khoản mới.',
      over_email_send_rate_limit: 'Đã vượt quá giới hạn gửi email. Vui lòng thử lại sau.',
      otp_expired: 'Mã OTP không đúng, đã hết hạn hoặc đã được sử dụng. Vui lòng thử lại hoặc yêu cầu mã mới.',
      otp_disabled: 'Xác minh bằng OTP chưa được cấu hình. Vui lòng liên hệ quản trị viên.',
      same_password: 'Mật khẩu mới phải khác mật khẩu hiện tại.',
      session_not_found: 'Phiên khôi phục đã kết thúc. Vui lòng yêu cầu email mới.',
    };
    return new AuthOperationError(
      error.code ?? 'auth_error',
      messages[error.code ?? ''] ?? 'Không thể hoàn tất xác thực. Vui lòng thử lại.',
      error.status,
    );
  }

  return new AuthOperationError('unexpected_error', 'Có lỗi khi xử lý phiên đăng nhập. Vui lòng thử lại.');
}

export async function signIn(email: string, password: string) {
  if (!email.trim() || !password) {
    throw new AuthOperationError('missing_credentials', 'Vui lòng nhập email và mật khẩu.');
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw toAuthOperationError(error);
  return data.session;
}

export async function getSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw toAuthOperationError(error);
  return data.session;
}

export async function signUp(email: string, password: string) {
  if (!email.trim() || !password) {
    throw new AuthOperationError('missing_credentials', 'Vui lòng nhập email và mật khẩu.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    throw new AuthOperationError('invalid_email', 'Địa chỉ email không hợp lệ.');
  }

  const { data, error } = await otpSupabase.auth.signUp({
    email: email.trim(),
    password,
  });
  if (error) throw toAuthOperationError(error);
  if (data.session) {
    await closeOtpSession();
    throw new AuthOperationError('email_confirmation_disabled', 'Xác nhận email chưa được bật. Vui lòng liên hệ quản trị viên.');
  }
  return { requiresEmailConfirmation: true };
}

export async function signOut() {
  // Local sign-out can remove the stored session even if server revocation fails.
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw toAuthOperationError(error);
}

export async function requestPasswordReset(email: string) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    throw new AuthOperationError('invalid_email', 'Vui lòng nhập địa chỉ email hợp lệ.');
  }
  const { error } = await otpSupabase.auth.resetPasswordForEmail(email.trim());
  if (error) throw toAuthOperationError(error);
}

export async function resendOtp(email: string, purpose: OtpPurpose) {
  if (purpose === 'recovery') return requestPasswordReset(email);
  const { error } = await otpSupabase.auth.resend({ email: email.trim(), type: 'signup' });
  if (error) throw toAuthOperationError(error);
}

export async function verifyEmailOtp(email: string, token: string, purpose: OtpPurpose) {
  if (!/^\d{6,10}$/.test(token.trim())) {
    throw new AuthOperationError('invalid_otp', 'Vui lòng nhập mã OTP hợp lệ gồm 6–10 chữ số.');
  }
  const { data, error } = await otpSupabase.auth.verifyOtp({
    email: email.trim(), token: token.trim(), type: purpose === 'signup' ? 'email' : 'recovery',
  });
  if (error) throw toAuthOperationError(error);
  if (!data.session || data.session.user.email?.toLowerCase() !== email.trim().toLowerCase()) {
    await closeOtpSession();
    throw new AuthOperationError('invalid_otp_session', 'Không xác minh được phiên OTP. Vui lòng yêu cầu mã mới.');
  }
  return data.session.user.id;
}

export async function closeOtpSession() {
  // SDK xóa phiên local trước khi thu hồi refresh token. Nếu request thu hồi gặp lỗi,
  // vẫn xác nhận rằng phiên trong bộ nhớ đã kết thúc trước khi cho UI đi tiếp.
  try {
    const { error } = await otpSupabase.auth.signOut({ scope: 'local' });
    if (error) throw error;
  } catch (logoutError) {
    const { data, error } = await otpSupabase.auth.getSession();
    if (error || data.session) throw toAuthOperationError(logoutError);
  }
}

export async function updatePassword(password: string, recoveryUserId: string) {
  if (!password) {
    throw new AuthOperationError('missing_password', 'Vui lòng nhập mật khẩu mới.');
  }
  const { data, error: sessionError } = await otpSupabase.auth.getSession();
  if (sessionError || data.session?.user.id !== recoveryUserId) {
    throw new AuthOperationError('recovery_required', 'Phiên khôi phục đã kết thúc. Vui lòng yêu cầu mã OTP mới.');
  }
  const { error } = await otpSupabase.auth.updateUser({ password });
  if (error) throw toAuthOperationError(error);
}
