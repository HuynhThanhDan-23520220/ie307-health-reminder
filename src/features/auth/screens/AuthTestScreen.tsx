import { useEffect, useRef, useState } from 'react';
import * as Linking from 'expo-linking';
import { clearAuthCallbackUrl, getEmailConfirmationRedirectUrl, matchesAuthCallback } from '../services/password-recovery';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { AppButton, AppCard, AppText, ScreenContainer } from '../../../components';
import { supabase } from '../../../services/supabase';
import { COLORS, MIN_TOUCH_TARGET_SIZE, RADIUS, SPACING } from '../../../theme';
import { useAuth } from '../hooks/useAuth';
import { toAuthOperationError } from '../services/auth.service';

function ProfileTest({ userId }: { userId: string }) {
  const [result, setResult] = useState('Chưa đọc hồ sơ.');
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
    setResult('Đang đọc hồ sơ từ Supabase…');
    try {
      const { data, error } = await supabase.from('profiles')
        .select('user_id,display_name,time_zone,created_at')
        .eq('user_id', userId);
      if (error) throw new Error(`${error.code}: ${error.message}`);
      if (mounted.current) {
        setResult(data.length ? JSON.stringify(data, null, 2) : 'Không có hồ sơ được trả về. Kiểm tra trigger, quyền SELECT và RLS.');
      }
    } catch (error) {
      if (mounted.current) setResult(error instanceof Error ? error.message : 'Không đọc được hồ sơ.');
    } finally {
      pending.current = false;
      if (mounted.current) setIsLoading(false);
    }
  }

  return (
    <View style={styles.section}>
      <AppButton
        title="Đọc hồ sơ"
        variant="outline"
        debounceMs={0}
        disabled={isLoading}
        onPress={() => { void readProfile(); }}
      />
      <Text selectable accessibilityLiveRegion="polite" style={styles.resultText}>{result}</Text>
    </View>
  );
}

// thành viên 2
export function AuthTestScreen() {
  const { user, passwordRecovery, isHandlingRecoveryLink } = useAuth();
  if (isHandlingRecoveryLink) {
    return (
      <ScreenContainer>
        <AppCard>
          <AppText>Đang xác minh liên kết khôi phục…</AppText>
        </AppCard>
      </ScreenContainer>
    );
  }
  if (passwordRecovery !== 'none') return <PasswordRecoveryForm key={user?.id} />;
  // Remount the form on account changes to discard old credentials and query results.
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
      <AppCard>
        <View style={styles.section}>
          <AppText variant="title" weight="bold">Đặt lại mật khẩu</AppText>
          <AppText variant="bodySmall" color={COLORS.textSecondary}>Email: {user?.email}</AppText>
          {passwordRecovery === 'complete' ? (
            <AppText color={COLORS.success} weight="600">
              Đã đổi mật khẩu thành công. Hãy quay lại đăng nhập bằng mật khẩu mới.
            </AppText>
          ) : (
            <>
              <TextInput
                accessibilityLabel="Mật khẩu mới"
                placeholder="Mật khẩu mới"
                placeholderTextColor={COLORS.textMuted}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="new-password"
                value={password}
                onChangeText={setPassword}
                editable={!busy}
                style={styles.input}
              />
              <TextInput
                accessibilityLabel="Nhập lại mật khẩu mới"
                placeholder="Nhập lại mật khẩu mới"
                placeholderTextColor={COLORS.textMuted}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="new-password"
                value={confirmation}
                onChangeText={setConfirmation}
                editable={!busy}
                style={styles.input}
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
          <Text accessibilityLiveRegion="polite" style={styles.feedbackText}>{message || error?.message || ''}</Text>
        </View>
      </AppCard>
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
      // The confirmation link returns to login. Only a password sign-in should start a session here.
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
        setMessage('Nếu email này có tài khoản, bạn sẽ nhận được liên kết đặt lại mật khẩu. Hãy kiểm tra cả thư rác và mở liên kết trên cùng thiết bị hoặc trình duyệt này.');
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
        <AppCard>
          <View style={styles.section}>
            <AppText variant="title" weight="bold">Xác nhận email</AppText>
            <Text accessibilityLiveRegion="polite" style={styles.resultText}>
              {`Vui lòng kiểm tra hộp thư của ${email.trim()} và bấm vào liên kết xác nhận trước khi đăng nhập.`}
            </Text>
            <AppButton title="Đến đăng nhập" onPress={() => {
              setAwaitingConfirmation(false);
              setIsRegistering(false);
              setEmail(email.trim());
            }} />
          </View>
        </AppCard>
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

  return (
    <ScreenContainer>
      <AppCard>
        <View style={styles.section}>
          <AppText variant="caption" color={COLORS.textMuted}>thành viên 2 kiểm thử</AppText>
          <AppText variant="title" weight="bold">
            {user ? 'Đã có phiên đăng nhập' : isForgotPassword ? 'Khôi phục mật khẩu' : isRegistering ? 'Đăng ký' : 'Đăng nhập'}
          </AppText>
          {isInitializing && <AppText variant="bodySmall" color={COLORS.textSecondary}>Đang kiểm tra phiên…</AppText>}
          {user ? (
            <>
              <Text selectable style={styles.metaText}>Email: {user.email ?? '(không có email)'}</Text>
              <Text selectable style={styles.metaText}>UID: {user.id}</Text>
              <ProfileTest userId={user.id} />
              <AppButton
                title="Đăng xuất"
                variant="danger"
                debounceMs={0}
                disabled={busy}
                onPress={() => { void logout(); }}
              />
            </>
          ) : (
            <>
              <TextInput
                accessibilityLabel="Email"
                placeholder="Email"
                placeholderTextColor={COLORS.textMuted}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                editable={!busy}
                style={styles.input}
              />
              {!isForgotPassword && (
                <TextInput
                  accessibilityLabel="Mật khẩu"
                  placeholder="Mật khẩu"
                  placeholderTextColor={COLORS.textMuted}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!busy}
                  style={styles.input}
                />
              )}
              {isRegistering && (
                <TextInput
                  accessibilityLabel="Nhập lại mật khẩu"
                  placeholder="Nhập lại mật khẩu"
                  placeholderTextColor={COLORS.textMuted}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!busy}
                  style={styles.input}
                />
              )}
              <AppButton
                title={isForgotPassword ? 'Gửi email đặt lại mật khẩu' : isRegistering ? 'Đăng ký' : 'Đăng nhập'}
                variant="primary"
                debounceMs={0}
                disabled={busy}
                onPress={() => { void submit(); }}
              />
              {!isRegistering && !isForgotPassword && (
                <AppButton
                  title="Quên mật khẩu?"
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
            </>
          )}
          {(isSigningIn || isSigningUp || isSigningOut || isSendingPasswordReset) && (
            <AppText variant="bodySmall" color={COLORS.textSecondary}>Đang gửi yêu cầu…</AppText>
          )}
          <Text accessibilityLiveRegion="polite" style={styles.feedbackText}>{message || error?.message || ''}</Text>
        </View>
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.md },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.surface,
    color: COLORS.textPrimary,
    minHeight: MIN_TOUCH_TARGET_SIZE,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    fontSize: 16,
  },
  metaText: {
    color: COLORS.textPrimary,
    fontSize: 14,
  },
  resultText: {
    color: COLORS.textSecondary,
    fontSize: 13,
  },
  feedbackText: {
    color: COLORS.danger,
    fontSize: 14,
  },
});
