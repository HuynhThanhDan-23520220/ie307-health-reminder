import React, { useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { AppButton, AppCard, AppText } from '../../../components';
import { COLORS, RADIUS, SPACING } from '../../../theme';

const CLOCK_FONT_FAMILY = Platform.OS === 'ios' ? 'Menlo' : 'monospace';

const formatTime = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
    .map((value) => String(value).padStart(2, '0'))
    .join(':');

export function DeskSessionCard() {
  const [now, setNow] = useState(() => Date.now());
  const [seatedSince, setSeatedSince] = useState(() => Date.now());
  const [breakEnd, setBreakEnd] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const completing = useRef(false);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    const subscription = AppState.addEventListener('change', () => setNow(Date.now()));
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, []);

  const seated = Math.max(0, Math.floor((now - seatedSince) / 1000));
  const remaining = breakEnd === null ? 0 : Math.max(0, Math.ceil((breakEnd - now) / 1000));
  const finish = () => {
    if (breakEnd === null || completing.current) return;
    completing.current = true;
    setBreakEnd(null);
    setSeatedSince(Date.now());
    setMessage('Đã kết thúc lượt nghỉ. Bạn có thể ghi lại trong Nhật ký.');
  };

  return (
    <AppCard
      backgroundColor={COLORS.surface}
      borderColor={breakEnd === null ? COLORS.divider : COLORS.primary}
      style={styles.card}
    >
      <View style={styles.container}>
        <AppText
          variant="caption"
          weight="bold"
          color={breakEnd === null ? COLORS.textMuted : COLORS.primary}
          style={styles.statusLabel}
        >
          {breakEnd === null
            ? 'THỜI GIAN PHIÊN HIỆN TẠI'
            : 'ĐANG NGHỈ 5 PHÚT · TRONG PHIÊN'}
        </AppText>

        <AppText
          variant="clock"
          weight="bold"
          color={breakEnd !== null && remaining === 0 ? COLORS.primary : COLORS.textPrimary}
          maxFontSizeMultiplier={1.4}
          style={styles.clockText}
        >
          {formatTime(breakEnd === null ? seated : remaining)}
        </AppText>

        <AppText variant="body" color={COLORS.textSecondary}>
          {breakEnd === null
            ? 'Một nhịp nghỉ nhỏ, thêm nhiều tỉnh táo.'
            : remaining > 0
              ? 'Thả lỏng vai. Hít thở. Đổi tư thế.'
              : 'Đã đủ 5 phút. Xác nhận để kết thúc lượt nghỉ.'}
        </AppText>

        <View style={styles.actionStack}>
          {breakEnd === null ? (
            <AppButton
              title="Đứng nghỉ 5 phút"
              variant="primary"
              onPress={() => {
                setMessage('');
                completing.current = false;
                const current = Date.now();
                setNow(current);
                setBreakEnd(current + 300000);
              }}
            />
          ) : (
            <AppButton
              title={remaining > 0 ? 'Đang nghỉ…' : 'Hoàn thành lượt nghỉ'}
              disabled={remaining > 0}
              variant="primary"
              onPress={finish}
            />
          )}
        </View>

        <AppText variant="caption" color={COLORS.textMuted} accessibilityLiveRegion="polite">
          {message}
        </AppText>
      </View>
    </AppCard>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADIUS.lg,
    marginBottom: 0,
  },
  container: {
    gap: SPACING.sm,
  },
  statusLabel: {
    letterSpacing: 0.6,
  },
  clockText: {
    fontFamily: CLOCK_FONT_FAMILY,
    fontVariant: ['tabular-nums'],
    letterSpacing: 1,
    marginVertical: SPACING.xs,
  },
  actionStack: {
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
});
