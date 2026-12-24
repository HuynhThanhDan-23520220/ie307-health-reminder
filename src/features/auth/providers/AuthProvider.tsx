import { cancelAllReminders } from '../../reminders/services/reminder-scheduler';
import { createContext, useCallback, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { AppState, Platform } from 'react-native';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../../../services/supabase';
import { readProfile } from '../../profile/profile.service';
import * as authService from '../services/auth.service';
import { clearWidgetData } from '../../widget/widget-sync';
type AuthOperation = 'signIn' | 'signUp' | 'signOut' | 'requestPasswordReset' | 'verifyOtp' | 'resendOtp' | 'cancelOtp' | 'updatePassword';
type OtpChallenge = { email: string; purpose: authService.OtpPurpose };

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  isInitializing: boolean;
  isSigningIn: boolean;
  isSigningUp: boolean;
  isSigningOut: boolean;
  isSendingPasswordReset: boolean;
  isVerifyingOtp: boolean;
  isResendingOtp: boolean;
  isCancellingOtp: boolean;
  isUpdatingPassword: boolean;
  passwordRecovery: 'none' | 'editing' | 'complete';
  recoveryEmail: string | null;
  otpChallenge: OtpChallenge | null;
  error: authService.AuthOperationError | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<{ requiresEmailConfirmation: boolean }>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  verifyOtp: (token: string) => Promise<authService.OtpPurpose>;
  resendOtp: () => Promise<void>;
  cancelOtp: () => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  clearError: () => void;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [operation, setOperation] = useState<AuthOperation | null>(null);
  const [passwordRecovery, setPasswordRecovery] = useState<'none' | 'editing' | 'complete'>('none');
  const [recoveryEmail, setRecoveryEmail] = useState<string | null>(null);
  const [otpChallenge, setOtpChallenge] = useState<OtpChallenge | null>(null);
  const recoveryUserId = useRef<string | null>(null);
  const [error, setError] = useState<authService.AuthOperationError | null>(null);
  const pendingOperation = useRef(false);
  const mounted = useRef(false);

  const profileUserId = session?.user.id;
  useEffect(() => {
    if (!profileUserId) return;
    // Đồng bộ tùy chọn sau đăng nhập/khôi phục phiên; không chặn Auth nếu offline
    // hoặc database chưa được nâng cấp. Cache được phân vùng theo UID.
    void readProfile(profileUserId).catch(() => undefined);
  }, [profileUserId]);

  useEffect(() => {
    let active = true;
    let sessionChanged = false;
    // Tài khoản đang hiển thị trên widget, để nhận ra khi đổi sang tài khoản khác.
    let widgetUserId: string | undefined;
    mounted.current = true;

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active || (event === 'INITIAL_SESSION' && sessionChanged)) return;
      if (event !== 'INITIAL_SESSION') sessionChanged = true;
      // Keep this callback synchronous to avoid re-entering the SDK's auth lock.
      // [TV4] Đăng xuất → hủy toàn bộ lời nhắc của tài khoản cũ (tình huống 4).
      if (event === 'SIGNED_OUT' && Platform.OS !== 'web') void cancelAllReminders();
      // [Widget] Đăng xuất hoặc đổi tài khoản → xóa ngay số liệu của tài khoản cũ trên widget.
      const nextUserId = nextSession?.user.id;
      if (event === 'SIGNED_OUT' || (widgetUserId && nextUserId !== widgetUserId)) clearWidgetData();
      widgetUserId = nextUserId;
      setSession(nextSession);
      setError(null);
      setIsInitializing(false);
    });

    void authService.getSession().then((restoredSession) => {
      if (!active || sessionChanged) return;
      widgetUserId = restoredSession?.user.id;
      setSession(restoredSession);
      setIsInitializing(false);
    }).catch((restoreError: unknown) => {
      if (!active || sessionChanged) return;
      setError(authService.toAuthOperationError(restoreError));
      setIsInitializing(false);
    });

    const updateAutoRefresh = (state: string | null | undefined) => {
      if (state === 'active') supabase.auth.startAutoRefresh();
      else supabase.auth.stopAutoRefresh();
    };
    const appStateSubscription = Platform.OS !== 'web'
      ? AppState.addEventListener('change', updateAutoRefresh)
      : undefined;
    if (Platform.OS !== 'web') updateAutoRefresh(AppState.currentState);

    return () => {
      active = false;
      mounted.current = false;
      subscription.unsubscribe();
      appStateSubscription?.remove();
      if (Platform.OS !== 'web') supabase.auth.stopAutoRefresh();
    };
  }, []);

  const runOperation = useCallback(async <T,>(
    name: AuthOperation,
    action: () => Promise<T>,
  ) => {
    if (pendingOperation.current) {
      throw new authService.AuthOperationError('operation_in_progress', 'Vui lòng chờ thao tác xác thực hiện tại hoàn tất.');
    }

    pendingOperation.current = true;
    setOperation(name);
    setError(null);
    try {
      // Auth events are the source of session state, including partial sign-out failures.
      return await action();
    } catch (operationError) {
      const authError = authService.toAuthOperationError(operationError);
      if (mounted.current) setError(authError);
      throw authError;
    } finally {
      pendingOperation.current = false;
      if (mounted.current) setOperation(null);
    }
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    await runOperation('signIn', async () => {
      if (otpChallenge || passwordRecovery !== 'none') {
        throw new authService.AuthOperationError('otp_in_progress', 'Hãy hoàn tất hoặc hủy yêu cầu OTP trước khi đăng nhập.');
      }
      await authService.signIn(email, password);
    });
  }, [runOperation, otpChallenge, passwordRecovery]);
  const signUp = useCallback((email: string, password: string) => (
    runOperation('signUp', async () => {
      if (session || otpChallenge || passwordRecovery !== 'none') throw new authService.AuthOperationError('otp_in_progress', 'Hãy kết thúc phiên hiện tại trước khi đăng ký.');
      const result = await authService.signUp(email, password);
      if (mounted.current) setOtpChallenge({ email: email.trim(), purpose: 'signup' });
      return result;
    })
  ), [runOperation, session, otpChallenge, passwordRecovery]);
  const signOut = useCallback(() => runOperation('signOut', authService.signOut), [runOperation]);
  const requestPasswordReset = useCallback((email: string) => (
    runOperation('requestPasswordReset', async () => {
      if (session || otpChallenge || passwordRecovery !== 'none') throw new authService.AuthOperationError('otp_in_progress', 'Hãy kết thúc phiên hiện tại trước khi khôi phục mật khẩu.');
      await authService.requestPasswordReset(email);
      if (mounted.current) setOtpChallenge({ email: email.trim(), purpose: 'recovery' });
    })
  ), [runOperation, session, otpChallenge, passwordRecovery]);
  const resendOtp = useCallback(() => runOperation('resendOtp', async () => {
    if (!otpChallenge || session) throw new authService.AuthOperationError('otp_required', 'Vui lòng yêu cầu mã OTP trước.');
    await authService.resendOtp(otpChallenge.email, otpChallenge.purpose);
  }), [runOperation, otpChallenge, session]);
  const verifyOtp = useCallback((token: string) => runOperation('verifyOtp', async () => {
    if (!otpChallenge || session) throw new authService.AuthOperationError('otp_required', 'Vui lòng yêu cầu mã OTP trước.');
    const { email, purpose } = otpChallenge;
    const userId = await authService.verifyEmailOtp(email, token, purpose);
    if (purpose === 'signup') {
      await authService.closeOtpSession();
    } else {
      recoveryUserId.current = userId;
      setRecoveryEmail(email);
      setPasswordRecovery('editing');
    }
    setOtpChallenge(null);
    return purpose;
  }), [runOperation, otpChallenge, session]);
  const cancelOtp = useCallback(() => runOperation('cancelOtp', async () => {
    await authService.closeOtpSession();
    recoveryUserId.current = null;
    setPasswordRecovery('none');
    setRecoveryEmail(null);
    setOtpChallenge(null);
  }), [runOperation]);
  const updatePassword = useCallback((password: string) => runOperation('updatePassword', async () => {
    if (passwordRecovery !== 'editing' || session || !recoveryUserId.current) {
      throw new authService.AuthOperationError('recovery_required', 'Vui lòng xác minh mã OTP khôi phục trước khi đổi mật khẩu.');
    }
    await authService.updatePassword(password, recoveryUserId.current);
    // Nếu việc đóng phiên tạm lỗi, giữ trạng thái complete để chỉ thử đóng phiên lại,
    // không gọi updateUser thêm một lần.
    setPasswordRecovery('complete');
    await authService.closeOtpSession();
    recoveryUserId.current = null;
    setPasswordRecovery('none');
    setRecoveryEmail(null);
  }), [runOperation, passwordRecovery, session]);
  const clearError = useCallback(() => setError(null), []);

  const value = useMemo<AuthContextValue>(() => ({
    session,
    user: session?.user ?? null,
    isInitializing,
    isSigningIn: operation === 'signIn',
    isSigningUp: operation === 'signUp',
    isSigningOut: operation === 'signOut',
    isSendingPasswordReset: operation === 'requestPasswordReset',
    isVerifyingOtp: operation === 'verifyOtp',
    isResendingOtp: operation === 'resendOtp',
    isCancellingOtp: operation === 'cancelOtp',
    isUpdatingPassword: operation === 'updatePassword',
    passwordRecovery,
    recoveryEmail,
    otpChallenge,
    error,
    signIn,
    signUp,
    signOut,
    requestPasswordReset,
    verifyOtp,
    resendOtp,
    cancelOtp,
    updatePassword,
    clearError,
  }), [session, isInitializing, operation, passwordRecovery, recoveryEmail, otpChallenge, error, signIn, signUp, signOut, requestPasswordReset, verifyOtp, resendOtp, cancelOtp, updatePassword, clearError]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
