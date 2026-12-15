import React, { useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { AppButton, AppCard, AppText } from '../../../components';
import { COLORS, RADIUS, SPACING } from '../../../theme';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { activityRepo } from '../../activity-log/activityRepo';
import { newRequestId } from '../../../utils/requestId';

const CLOCK_FONT_FAMILY = Platform.OS === 'ios' ? 'Menlo' : 'monospace';

const formatTime = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
    .map((value) => String(value).padStart(2, '0'))
    .join(':');

type BreakSession = { end: number; requestId: string };

export function DeskSessionCard({ userId, onSaved }: { userId: string; onSaved: () => void }) {
  const storageKey = `breakflow:desk-break:${userId}`;
  const [now, setNow] = useState(() => Date.now());
  const [seatedSince, setSeatedSince] = useState(() => Date.now());
  const [session, setSession] = useState<BreakSession | null>(null);
  const breakEnd = session?.end ?? null;
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const pending = useRef(false);

  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        const raw = await AsyncStorage.getItem(storageKey);
        if (!active || !raw) return;
        const saved = JSON.parse(raw);
        if (Number.isFinite(saved?.end) && typeof saved.requestId === 'string' && saved.requestId) {
          setSession(saved);
        }
      } catch {
        if (active) setMessage('Không thể khôi phục phiên nghỉ trước.');
      } finally {
        if (active) setBusy(false);
      }
    }
    void restore();
    return () => { active = false; };
  }, [storageKey]);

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
  const handleBreak = async () => {
    if (busy || pending.current || remaining > 0) return;
    pending.current = true;
    setBusy(true);
    setMessage('');
    try {
      if (!session) {
        const current = Date.now();
        const next = { end: current + 300000, requestId: newRequestId() };
        await AsyncStorage.setItem(storageKey, JSON.stringify(next));
        setNow(Date.now());
        setSession(next);
        return;
      }
      await activityRepo.create({
        durationMinutes: 5,
        occurredAt: new Date(session.end),
        note: 'Đứng nghỉ 5 phút',
      }, session.requestId);
      await AsyncStorage.removeItem(storageKey);
      setSession(null);
      setSeatedSince(Date.now());
      setMessage('Đã lưu 5 phút nghỉ vào Nhật ký.');
      onSaved();
    } catch {
      setMessage(session
        ? 'Chưa thể xác nhận lưu. Hãy thử lại với lượt nghỉ này.'
        : 'Không thể bắt đầu lượt nghỉ. Hãy thử lại.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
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
              : 'Đã đủ 5 phút. Xác nhận để lưu vào Nhật ký.'}
        </AppText>

        <View style={styles.actionStack}>
          <AppButton
            title={!session ? 'Đứng nghỉ 5 phút' : remaining > 0 ? 'Đang nghỉ…' : 'Hoàn thành lượt nghỉ'}
            loading={busy}
            disabled={remaining > 0}
            variant="primary"
            onPress={handleBreak}
          />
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
