import React, { useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { AppButton, AppCard, AppText } from '../../../components';
import { COLORS, RADIUS, SPACING } from '../../../theme';

const CLOCK_FONT_FAMILY = Platform.OS === 'ios' ? 'Menlo' : 'monospace';

const formatTime = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
    .map((value) => String(value).padStart(2, '0'))
    .join(':');

/** Bộ đếm trong phiên (demo cục bộ); đặt lịch thông báo hệ thống do màn hình Lịch nhắc đảm nhận. */
export function DeskSessionCard({
  initialMinutes,
  thresholdMinutes,
  onComplete,
}: {
  initialMinutes: number;
  thresholdMinutes: number;
  onComplete: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [seatedSince, setSeatedSince] = useState(() => Date.now() - initialMinutes * 60000);
  const [breakEnd, setBreakEnd] = useState<number | null>(null);
  const [snoozeUntil, setSnoozeUntil] = useState(0);
  const [message, setMessage] = useState('Bản thử trong phiên · chưa đặt thông báo hệ thống.');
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
  const progress = Math.min(100, (seated / Math.max(1, thresholdMinutes * 60)) * 100);

  const finish = () => {
    if (breakEnd === null || completing.current) return;
    completing.current = true;
    setBreakEnd(null);
    setSeatedSince(Date.now());
    setSnoozeUntil(0);
    setMessage('Đã ghi nhận 5 phút nghỉ vào dashboard trong phiên này (chưa lưu Nhật ký).');
    onComplete();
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
            ? 'PHIÊN NGỒI HIỆN TẠI · BẢN THỬ TRONG PHIÊN'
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
              : 'Đã đủ 5 phút. Xác nhận để ghi nhận lượt nghỉ trong phiên.'}
        </AppText>

        <View
          accessibilityRole="progressbar"
          accessibilityLabel="Thời gian ngồi so với ngưỡng nhắc"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(progress) }}
          style={styles.progressTrack}
        >
          <View
            style={[
              styles.progressFill,
              {
                width: `${progress}%`,
                backgroundColor: progress >= 100 ? COLORS.primary : COLORS.textPrimary,
              },
            ]}
          />
        </View>

        <AppText variant="caption" color={COLORS.textSecondary}>
          Ngưỡng ngồi tham khảo (demo): {thresholdMinutes} phút
        </AppText>

        <View style={styles.actionStack}>
          {breakEnd === null ? (
            <AppButton
              title="Đứng nghỉ 5 phút"
              variant="primary"
              onPress={() => {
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

          {breakEnd === null && (
            <AppButton
              title="Gia hạn 5 phút (bản thử)"
              variant="outline"
              onPress={() => {
                setSnoozeUntil(Date.now() + 300000);
                setMessage('Đã gia hạn trong bản thử; chưa thay đổi lịch hệ thống.');
              }}
            />
          )}
        </View>

        <AppText variant="caption" color={COLORS.textMuted} accessibilityLiveRegion="polite">
          {snoozeUntil > now
            ? `Nhắc lại trong phiên sau ${formatTime(Math.ceil((snoozeUntil - now) / 1000))}. `
            : ''}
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
  progressTrack: {
    height: 8,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceMuted,
    overflow: 'hidden',
    marginTop: SPACING.xs,
  },
  progressFill: {
    height: '100%',
  },
  actionStack: {
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
});
