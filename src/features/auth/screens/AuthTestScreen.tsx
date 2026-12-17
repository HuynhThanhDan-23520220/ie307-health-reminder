import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import * as Linking from 'expo-linking';
import { clearAuthCallbackUrl, getEmailConfirmationRedirectUrl, matchesAuthCallback } from '../services/password-recovery';
import { AppButton, AppCard, AppText, ScreenContainer } from '../../../components';
import { Meadow } from '../../../components/common/Meadow';
import { supabase } from '../../../services/supabase';
import { COLORS, RADIUS, SPACING } from '../../../theme';
import LogOut from 'lucide-react-native/icons/log-out';
import UserRound from 'lucide-react-native/icons/user-round';
import { AuthField } from '../components/AuthField';
import { AuthIllustration } from '../components/AuthIllustration';
import { useAuth } from '../hooks/useAuth';
import { toAuthOperationError } from '../services/auth.service';

const RESET_SENT = 'Nếu email này có tài khoản, bạn sẽ nhận được liên kết đặt lại mật khẩu. Hãy kiểm tra cả thư rác và mở liên kết trên cùng thiết bị hoặc trình duyệt này.';

function Feedback({ message }: { message?: string }) {
  if (!message) return null;
  const success = message === RESET_SENT;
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
  const { user, passwordRecovery, isHandlingRecoveryLink } = useAuth();
  if (isHandlingRecoveryLink) {
    return (
      <ScreenContainer>
        <AuthIllustration mode="reset" />
        <AppCard style={styles.section}>
          <ActivityIndicator color={COLORS.primary} />
          <AppText align="center">Đang xác minh liên kết khôi phục…</AppText>
        </AppCard>
      </ScreenContainer>
    );
  }
  if (passwordRecovery !== 'none') return <PasswordRecoveryForm key={user?.id} />;
  // Khi chuyển tài khoản, tạo lại biểu mẫu để xóa mật khẩu và hồ sơ cũ.
  return <AuthTestForm key={user?.id ?? 'signed-out'} />;
}

function PasswordRecoveryForm() {
  const { user, passwordRecovery, isUpdatingPassword, isSigningOut, error, updatePassword, signOut, clearError } = useAuth();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [message, setMessage] = useState('');
  const busy = isUpdatingPassword || isSigningOut;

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
    } catch (saveError) {
      setMessage(toAuthOperationError(saveError).message);
    }
  }

  async function leave() {
    setMessage('');
    try {
      await signOut();
    } catch (logoutError) {
      setMessage(toAuthOperationError(logoutError).message);
    }
  }

  return (
    <ScreenContainer>
      <AuthIllustration mode="reset" />
      <View style={styles.form}>
        <AppText accessibilityRole="header" variant="heading" weight="bold">Đặt lại mật khẩu</AppText>
        <AppText variant="bodySmall" color={COLORS.textSecondary}>Email: {user?.email}</AppText>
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
          title={passwordRecovery === 'complete' ? 'Quay lại đăng nhập' : 'Hủy và đăng xuất'}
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

function AuthTestForm() {
  const { user, isInitializing, isSigningIn, isSigningUp, isSigningOut, isSendingPasswordReset,
    error, signIn, signUp, signOut, requestPasswordReset, clearError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [message, setMessage] = useState('');
  const busy = isInitializing || isSigningIn || isSigningUp || isSigningOut || isSendingPasswordReset;

  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);

  useEffect(() => {
    if (user) return;
    let active = true;
    const handleConfirmation = (value: string | null) => {
      if (!active || !value || !matchesAuthCallback(value, getEmailConfirmationRedirectUrl())) return;
      const url = new URL(value);
      const failed = url.searchParams.has('error') || new URLSearchParams(url.hash.slice(1)).has('error');
      // Liên kết xác nhận chỉ đưa người dùng về màn hình đăng nhập, không tự tạo phiên.
      clearAuthCallbackUrl(value);
      setAwaitingConfirmation(false);
      setIsRegistering(false);
      setIsForgotPassword(false);
      setPassword('');
      setConfirmPassword('');
      setMessage(failed ? 'Liên kết xác nhận không hợp lệ hoặc đã hết hạn.' : '');
    };
    const subscription = Linking.addEventListener('url', ({ url }) => handleConfirmation(url));
    void Linking.getInitialURL().then(handleConfirmation).catch(() => {});
    return () => {
      active = false;
      subscription.remove();
    };
  }, [user]);

  async function submit() {
    setMessage('');
    clearError();
    if (isForgotPassword) {
      try {
        await requestPasswordReset(email);
        setMessage(RESET_SENT);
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
        const result = await signUp(email, password);
        setAwaitingConfirmation(result.requiresEmailConfirmation);
      } else {
        await signIn(email, password);
      }
      setPassword('');
      setConfirmPassword('');
    } catch (submitError) {
      setMessage(toAuthOperationError(submitError).message);
    }
  }

  if (awaitingConfirmation && !user) {
    return (
      <ScreenContainer>
        <AuthIllustration mode="email" />
        <View style={styles.form}>
          <AppText variant="heading" weight="bold" accessibilityRole="header">Xác nhận email</AppText>
          <AppCard tone="mint" style={styles.confirmation}>
            <AppText accessibilityLiveRegion="polite" selectable>
              {`Nếu ${email.trim()} đủ điều kiện đăng ký, bạn sẽ nhận được email xác nhận. Hãy kiểm tra hộp thư và thư rác. Nếu đã có tài khoản, vui lòng đăng nhập hoặc đặt lại mật khẩu.`}
            </AppText>
          </AppCard>
          <AppButton title="Đến đăng nhập" onPress={() => {
            setAwaitingConfirmation(false);
            setIsRegistering(false);
            setEmail(email.trim());
          }} />
        </View>
      </ScreenContainer>
    );
  }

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

  const checkEmail = message === RESET_SENT;
  return (
    <ScreenContainer>
      <AuthIllustration mode={checkEmail ? 'email' : isForgotPassword ? 'forgot' : undefined} />
      <View style={styles.form}>
        <AppText variant="heading" weight="bold" accessibilityRole="header">
          {checkEmail ? 'Kiểm tra email' : isForgotPassword ? 'Khôi phục mật khẩu' : isRegistering ? 'Đăng ký' : 'Chào mừng trở lại'}
        </AppText>
        {checkEmail ? (
          <Feedback message={message} />
        ) : (
          <AppText variant="bodySmall" color={COLORS.textSecondary}>
            {isForgotPassword ? 'Nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu.'
              : isRegistering ? 'Tạo tài khoản để theo dõi những lần vận động mỗi ngày.'
              : 'Đăng nhập để xem nhật ký và lịch nhắc của bạn.'}
          </AppText>
        )}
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
        {!checkEmail && <Feedback message={message || error?.message} />}
        <AppButton
          title={message === RESET_SENT ? 'Gửi lại email' : isForgotPassword ? 'Gửi email đặt lại mật khẩu' : isRegistering ? 'Đăng ký' : 'Đăng nhập'}
          variant={checkEmail ? 'outline' : 'primary'}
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
          style={checkEmail ? undefined : styles.secondary}
          variant={checkEmail ? 'primary' : 'outline'}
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
  confirmation: { marginBottom: 0 },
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
