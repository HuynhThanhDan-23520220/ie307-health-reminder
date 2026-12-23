import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { AppButton, AppCard, AppInput, AppText, ScreenContainer } from '../../../components';
import { Meadow } from '../../../components/common/Meadow';
import { supabase } from '../../../services/supabase';
import { COLORS, RADIUS, SPACING } from '../../../theme';
import LogOut from 'lucide-react-native/icons/log-out';
import UserRound from 'lucide-react-native/icons/user-round';
import { AuthField } from '../components/AuthField';
import { AuthIllustration } from '../components/AuthIllustration';
import { useAuth } from '../hooks/useAuth';
import { toAuthOperationError } from '../services/auth.service';

const SIGNUP_SUCCESS = 'Đăng ký tài khoản thành công. Vui lòng đăng nhập.';
const RESET_SUCCESS = 'Đã đổi mật khẩu thành công. Vui lòng đăng nhập bằng mật khẩu mới.';
const OTP_RESENT = 'Nếu yêu cầu hợp lệ, bạn sẽ nhận được mã OTP mới. Hãy kiểm tra cả thư rác.';

function Feedback({ message }: { message?: string }) {
  if (!message) return null;
  const success = [SIGNUP_SUCCESS, RESET_SUCCESS, OTP_RESENT].includes(message);
  return (
    <AppText
      accessibilityLiveRegion="polite"
      variant="bodySmall"
      color={success ? COLORS.primary : COLORS.danger}
      style={[styles.feedback, { backgroundColor: success ? COLORS.primaryLight : COLORS.dangerLight }]}
    >
      {message}
    </AppText>
  );
}

type ProfileView = { display_name: string | null; time_zone: string | null };

function ProfileCard({ userId }: { userId: string }) {
  const [result, setResult] = useState<ProfileView | string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const mounted = useRef(false);
  const pending = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function readProfile() {
    if (pending.current) return;
    pending.current = true;
    setIsLoading(true);
    setResult(null);
    try {
      const { data, error } = await supabase.from('profiles')
        .select('user_id,display_name,time_zone,created_at')
        .eq('user_id', userId);
      if (error) throw new Error(`${error.code}: ${error.message}`);
      if (mounted.current) {
        setResult(data[0] ?? 'Chưa tìm thấy hồ sơ của bạn.');
      }
    } catch {
      if (mounted.current) setResult('Không đọc được hồ sơ. Vui lòng thử lại.');
    } finally {
      pending.current = false;
      if (mounted.current) setIsLoading(false);
    }
  }

  return (
    <AppCard style={styles.section}>
      <AppText variant="subtitle" weight="bold" accessibilityRole="header">Thông tin cá nhân</AppText>
      <View accessibilityLiveRegion="polite">
        {isLoading ? (
          <AppText>Đang đọc hồ sơ…</AppText>
        ) : typeof result === 'string' ? (
          <Feedback message={result} />
        ) : result ? (
          <View style={styles.section}>
            <View>
              <AppText variant="bodySmall" color={COLORS.textMuted}>Tên hiển thị</AppText>
              <AppText selectable weight="600">{result.display_name || 'Chưa đặt tên'}</AppText>
            </View>
            <View>
              <AppText variant="bodySmall" color={COLORS.textMuted}>Múi giờ</AppText>
              <AppText selectable weight="600">{result.time_zone || 'Chưa thiết lập'}</AppText>
            </View>
          </View>
        ) : (
          <AppText color={COLORS.textSecondary}>Đọc hồ sơ để xem tên hiển thị và múi giờ của bạn.</AppText>
        )}
      </View>
      <AppButton
        title="Đọc hồ sơ"
        icon={UserRound}
        variant="accent"
        debounceMs={0}
        disabled={isLoading}
        onPress={() => { void readProfile(); }}
      />
    </AppCard>
  );
}

export function AuthTestScreen() {
  const { user } = useAuth();
  // Khi chuyển tài khoản, tạo lại biểu mẫu để xóa mật khẩu và hồ sơ cũ.
  return <AuthTestForm key={user?.id ?? 'signed-out'} />;
}

function PasswordRecoveryForm({ onReturn }: { onReturn: (message: string) => void }) {
  const { recoveryEmail, passwordRecovery, isUpdatingPassword, isCancellingOtp, error, updatePassword, cancelOtp, clearError } = useAuth();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [message, setMessage] = useState('');
  const busy = isUpdatingPassword || isCancellingOtp;

  async function save() {
    clearError();
    setMessage('');
    if (password !== confirmation) {
      setMessage('Hai mật khẩu không khớp.');
      return;
    }
    try {
      await updatePassword(password);
      setPassword('');
      setConfirmation('');
      onReturn(RESET_SUCCESS);
    } catch (saveError) {
      setMessage(toAuthOperationError(saveError).message);
    }
  }

  async function leave() {
    setMessage('');
    try {
      await cancelOtp();
      onReturn(passwordRecovery === 'complete' ? RESET_SUCCESS : '');
    } catch (logoutError) {
      setMessage(toAuthOperationError(logoutError).message);
    }
  }

  return (
    <ScreenContainer>
      <AuthIllustration mode="reset" />
      <View style={styles.form}>
        <AppText accessibilityRole="header" variant="heading" weight="bold">Đặt lại mật khẩu</AppText>
        <AppText variant="bodySmall" color={COLORS.textSecondary}>Email: {recoveryEmail}</AppText>
        {passwordRecovery === 'complete' ? (
          <AppText color={COLORS.success} weight="600">
            Đã đổi mật khẩu thành công. Hãy quay lại đăng nhập bằng mật khẩu mới.
          </AppText>
        ) : (
          <>
            <AuthField
              accessibilityLabel="Mật khẩu mới"
              placeholder="••••••••"
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              value={password}
              onChangeText={setPassword}
              editable={!busy}
            />
            <AuthField
              accessibilityLabel="Nhập lại mật khẩu mới"
              placeholder="••••••••"
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              value={confirmation}
              onChangeText={setConfirmation}
              editable={!busy}
            />
            <AppButton
              title="Lưu mật khẩu mới"
              variant="primary"
              debounceMs={0}
              disabled={busy}
              onPress={() => { void save(); }}
            />
          </>
        )}
        <AppButton
          title={passwordRecovery === 'complete' ? 'Quay lại đăng nhập' : 'Hủy và quay lại đăng nhập'}
          variant="outline"
          debounceMs={0}
          disabled={busy}
          onPress={() => { void leave(); }}
        />
        {busy && <AppText variant="bodySmall" color={COLORS.textSecondary}>Đang gửi yêu cầu…</AppText>}
        <Feedback message={message || error?.message} />
      </View>
    </ScreenContainer>
  );
}

function EmailOtpForm({ onReturn }: { onReturn: (message: string) => void }) {
  const { otpChallenge, verifyOtp, resendOtp, cancelOtp, isVerifyingOtp, isResendingOtp, isCancellingOtp, error, clearError } = useAuth();
  const [token, setToken] = useState('');
  const [message, setMessage] = useState('');
  // Thời gian chờ trên giao diện để hạn chế bấm liên tục; Supabase vẫn thực thi rate limit.
  const [remaining, setRemaining] = useState(60);
  const [resendAvailableAt, setResendAvailableAt] = useState(() => Date.now() + 60_000);
  const busy = isVerifyingOtp || isResendingOtp || isCancellingOtp;
  useEffect(() => {
    // Dựa trên thời gian thực để khi iOS trở lại từ app Mail, không phải đếm lại
    // thời gian JS bị tạm dừng trong nền.
    const update = () => setRemaining(Math.max(0, Math.ceil((resendAvailableAt - Date.now()) / 1000)));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [resendAvailableAt]);

  if (!otpChallenge) return null;
  const { email, purpose } = otpChallenge;

  async function confirm() {
    setMessage('');
    clearError();
    try {
      const verifiedPurpose = await verifyOtp(token);
      setToken('');
      if (verifiedPurpose === 'signup') onReturn(SIGNUP_SUCCESS);
    } catch (verifyError) {
      setMessage(toAuthOperationError(verifyError).message);
    }
  }

  async function resend() {
    setMessage('');
    clearError();
    try {
      await resendOtp();
      setToken('');
      setRemaining(60);
      setResendAvailableAt(Date.now() + 60_000);
      setMessage(OTP_RESENT);
    } catch (resendError) {
      setMessage(toAuthOperationError(resendError).message);
    }
  }

  async function cancel() {
    setMessage('');
    clearError();
    try {
      await cancelOtp();
      onReturn('');
    } catch (cancelError) {
      setMessage(toAuthOperationError(cancelError).message);
    }
  }

  return (
    <ScreenContainer>
      <AuthIllustration mode="email" />
      <View style={styles.form}>
        <AppText variant="heading" weight="bold" accessibilityRole="header">
          {purpose === 'signup' ? 'Xác nhận email' : 'Xác minh mã khôi phục'}
        </AppText>
        <AppCard tone="mint">
          <AppText selectable>
            {purpose === 'signup'
              ? `Nếu ${email} đủ điều kiện đăng ký, bạn sẽ nhận được mã OTP. Hãy kiểm tra hộp thư và thư rác. Nếu đã có tài khoản, hãy đăng nhập hoặc đặt lại mật khẩu.`
              : `Nếu ${email} có tài khoản, bạn sẽ nhận được mã OTP đặt lại mật khẩu. Hãy kiểm tra cả thư rác.`}
          </AppText>
        </AppCard>
        <AppText variant="bodySmall" weight="600">Mã OTP</AppText>
        <AppInput accessibilityLabel="Mã OTP" placeholder="Nhập mã trong email" value={token}
          onChangeText={value => setToken(value.replace(/[^0-9]/g, ''))}
          keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode"
          autoCorrect={false} maxLength={10} editable={!busy} />
        <Feedback message={message || error?.message} />
        <AppButton title="Xác minh mã OTP" disabled={busy || token.length < 6} debounceMs={0} onPress={() => { void confirm(); }} />
        <AppButton title={remaining > 0 ? `Gửi lại mã (${remaining}s)` : 'Gửi lại mã'}
          variant="outline" disabled={busy || remaining > 0} debounceMs={0} onPress={() => { void resend(); }} />
        <AppButton title="Quay lại đăng nhập" variant="outline" disabled={busy} debounceMs={0} onPress={() => { void cancel(); }} />
        {busy && <AppText variant="bodySmall" color={COLORS.textSecondary}>Đang gửi yêu cầu…</AppText>}
      </View>
    </ScreenContainer>
  );
}

function AuthTestForm() {
  const { user, isInitializing, isSigningIn, isSigningUp, isSigningOut, isSendingPasswordReset,
    error, signIn, signUp, signOut, requestPasswordReset, clearError, otpChallenge, passwordRecovery } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [message, setMessage] = useState('');
  const busy = isInitializing || isSigningIn || isSigningUp || isSigningOut || isSendingPasswordReset;

  function returnToLogin(notice: string) {
    setIsRegistering(false);
    setIsForgotPassword(false);
    setEmail(email.trim());
    setPassword('');
    setConfirmPassword('');
    setMessage(notice);
  }

  async function submit() {
    setMessage('');
    clearError();
    if (isForgotPassword) {
      try {
        await requestPasswordReset(email);
        returnToLogin('');
      } catch (resetError) {
        setMessage(toAuthOperationError(resetError).message);
      }
      return;
    }
    if (isRegistering && password !== confirmPassword) {
      setMessage('Hai mật khẩu không khớp.');
      return;
    }
    try {
      if (isRegistering) {
        await signUp(email, password);
        returnToLogin('');
      } else {
        await signIn(email, password);
      }
      setPassword('');
      setConfirmPassword('');
    } catch (submitError) {
      setMessage(toAuthOperationError(submitError).message);
    }
  }

  if (!user && passwordRecovery !== 'none') return <PasswordRecoveryForm onReturn={returnToLogin} />;
  if (!user && otpChallenge) return <EmailOtpForm onReturn={returnToLogin} />;

  async function logout() {
    setMessage('');
    try {
      await signOut();
    } catch (logoutError) {
      setMessage(toAuthOperationError(logoutError).message);
    }
  }

  if (user) {
    return (
      <ScreenContainer>
        <AppCard backgroundColor={COLORS.primary} borderColor="transparent" style={styles.profile}>
          <View pointerEvents="none" style={styles.hills}><Meadow /></View>
          <Image source={require('../../../../assets/brand/icon.png')} style={styles.avatar} accessible={false} />
          <AppText accessibilityRole="header" variant="title" weight="bold" color={COLORS.textOnPrimary}>
            Tài khoản của bạn
          </AppText>
          <AppText selectable color={COLORS.textOnPrimary} style={styles.email}>
            {user.email || 'Chưa có email'}
          </AppText>
        </AppCard>
        <ProfileCard userId={user.id} />
        <AppButton
          title="Đăng xuất"
          icon={LogOut}
          style={styles.logout}
          variant="outline"
          debounceMs={0}
          disabled={busy}
          onPress={() => { void logout(); }}
        />
        {isSigningOut && <AppText>Đang gửi yêu cầu…</AppText>}
        <Feedback message={message || error?.message} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      <AuthIllustration mode={isForgotPassword ? 'forgot' : undefined} />
      <View style={styles.form}>
        <AppText variant="heading" weight="bold" accessibilityRole="header">
          {isForgotPassword ? 'Khôi phục mật khẩu' : isRegistering ? 'Đăng ký' : 'Chào mừng trở lại'}
        </AppText>
          <AppText variant="bodySmall" color={COLORS.textSecondary}>
            {isForgotPassword ? 'Nhập email đã đăng ký để nhận mã OTP đặt lại mật khẩu.'
              : isRegistering ? 'Tạo tài khoản để theo dõi những lần vận động mỗi ngày.'
              : 'Đăng nhập để xem nhật ký và lịch nhắc của bạn.'}
          </AppText>
        {isInitializing && <AppText variant="bodySmall" color={COLORS.textSecondary}>Đang kiểm tra phiên…</AppText>}
        <AuthField
          accessibilityLabel="Email"
          placeholder="ban@example.com"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          editable={!busy}
        />
        {!isForgotPassword && (
          <AuthField
            key={isRegistering ? 'register' : 'login'}
            accessibilityLabel="Mật khẩu"
            placeholder="••••••••"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            editable={!busy}
          />
        )}
        {isRegistering && (
          <AuthField
            accessibilityLabel="Nhập lại mật khẩu"
            placeholder="••••••••"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            editable={!busy}
          />
        )}
        <Feedback message={message || error?.message} />
        <AppButton
          title={isForgotPassword ? 'Gửi mã OTP' : isRegistering ? 'Đăng ký' : 'Đăng nhập'}
          variant="primary"
          debounceMs={0}
          disabled={busy}
          onPress={() => { void submit(); }}
        />
        {!isRegistering && !isForgotPassword && (
          <AppButton
            title="Quên mật khẩu?"
            style={styles.forgot}
            variant="outline"
            debounceMs={0}
            disabled={busy}
            onPress={() => {
              setIsForgotPassword(true);
              clearError();
              setMessage('');
              setPassword('');
              setConfirmPassword('');
            }}
          />
        )}
        <AppButton
          title={isRegistering || isForgotPassword ? 'Quay lại đăng nhập' : 'Tạo tài khoản'}
          style={styles.secondary}
          variant="outline"
          debounceMs={0}
          disabled={busy}
          onPress={() => {
            setIsRegistering(isForgotPassword ? false : !isRegistering);
            setIsForgotPassword(false);
            clearError();
            setMessage('');
            setPassword('');
            setConfirmPassword('');
          }}
        />
        {(isSigningIn || isSigningUp || isSendingPasswordReset) && (
          <AppText variant="bodySmall" color={COLORS.textSecondary}>Đang gửi yêu cầu…</AppText>
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.md },
  form: { gap: SPACING.md, paddingTop: SPACING.lg, paddingBottom: SPACING.xl },
  profile: { overflow: 'hidden', gap: SPACING.sm },
  // Để email dài xuống dòng mà vẫn nằm phía trên phần đồi sáng.
  email: { marginBottom: 42 },
  hills: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 50 },
  avatar: { width: 64, height: 64, borderRadius: RADIUS.xl },
  logout: { backgroundColor: COLORS.accentLight, borderColor: 'transparent' },
  feedback: { padding: SPACING.md, borderRadius: RADIUS.md },
  secondary: { backgroundColor: COLORS.primaryLight, borderColor: 'transparent' },
  forgot: { backgroundColor: 'transparent', borderColor: 'transparent', minHeight: 48 },
});
