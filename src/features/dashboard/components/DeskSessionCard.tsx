import React, { useEffect, useRef, useState } from 'react';
import Svg, { Path } from 'react-native-svg';
import Play from 'lucide-react-native/icons/play';
import Square from 'lucide-react-native/icons/square';
import StretchHorizontal from 'lucide-react-native/icons/stretch-horizontal';
import { Animated, AppState, Platform, StyleSheet, View } from 'react-native';
import { AppButton, AppCard, AppText } from '../../../components';
import { COLORS, RADIUS, SPACING, useAppTheme } from '../../../theme';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { activityRepo } from '../../activity-log/activityRepo';
import { readCachedProfilePreferences } from '../../profile/profile.service';
import { beginRest, finishPayload, finishWork, freezeRest, newSession, readSession, resumeWork, type Session } from '../../focus-session/focusTimer';
import { focusSessionRepo } from '../../focus-session/focusSessionRepo';
import { syncFocusNotification } from '../../focus-session/focus-notifications';

const formatTime = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
    .map((value) => String(value).padStart(2, '0'))
    .join(':');

const MINUTE = 60_000;

export function DeskSessionCard({ userId, onSaved, onFocusSaved }: { userId: string; onSaved: () => void; onFocusSaved?: () => void }) {
  const { responsive, reduceMotion } = useAppTheme();
  const storageKey = `breakflow:desk-break:${userId}`;
  const [now, setNow] = useState(Date.now);
  const [session, setSession] = useState<Session | null>(null);
  const [stoppedAt, setStoppedAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(true);
  const [restored, setRestored] = useState(false);
  const [message, setMessage] = useState('');
  const pending = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    async function restore() {
      try {
        const raw = await AsyncStorage.getItem(storageKey);
        if (!active || !raw) return;
        const restored = readSession(raw);
        if (restored.migrated && restored.session) {
          await AsyncStorage.setItem(storageKey, JSON.stringify(restored.session));
          if (!active) return;
          setMessage('Đã khôi phục đoạn phiên cũ; thời gian trước đoạn này chưa được lưu.');
        }
        setSession(restored.session);
        setNow(Date.now());
      } catch {
        if (active) setMessage('Không thể khôi phục phiên trước.');
      } finally {
        if (active) {
          setBusy(false);
          setRestored(true);
        }
      }
    }
    void restore();
    return () => {
      active = false;
      mounted.current = false;
    };
  }, [storageKey]);

  // [TV4] Hẹn/hủy thông báo hết giờ theo trạng thái phiên, để vẫn báo khi app ở nền hoặc đã tắt.
  // Chờ khôi phục xong, nếu không sẽ hủy nhầm thông báo của phiên đang chạy.
  useEffect(() => {
    if (restored) void syncFocusNotification(userId, session);
  }, [restored, session, userId]);

  useEffect(() => {
    if (!session || session.kind === 'save' || session.kind === 'finish') return;
    const update = () => setNow(Date.now());
    const timer = setInterval(update, 1000);
    const subscription = AppState.addEventListener('change', update);
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [session]);

  const changeSession = async (next: Session) => {
    if (busy || pending.current) return;
    pending.current = true;
    setBusy(true);
    setMessage('');
    try {
      await AsyncStorage.setItem(storageKey, JSON.stringify(next));
      if (!mounted.current) return;
      setStoppedAt(null);
      setSession(next);
      setNow(Date.now());
      if (next.kind === 'finish') {
        await focusSessionRepo.create(finishPayload(next));
        await AsyncStorage.removeItem(storageKey);
        if (!mounted.current) return;
        setSession(null);
        setMessage('Đã lưu phiên tập trung.');
        onFocusSaved?.();
        return;
      }
      if (next.kind !== 'save') return;

      // Chốt số phút và mã yêu cầu trước khi gửi để lần thử lại vẫn ghi đúng lượt nghỉ cũ.
      await activityRepo.create({
        activityType: 'standing',
        durationMinutes: next.minutes,
        occurredAt: new Date(next.end),
        note: `Đứng nghỉ ${next.minutes} phút`,
      }, next.requestId, 'focus_session');
      const work = resumeWork(next, Date.now());
      await AsyncStorage.setItem(storageKey, JSON.stringify(work));
      if (!mounted.current) return;
      setSession(work);
      setNow(work.start);
      setMessage(`Đã lưu ${next.minutes} phút nghỉ vào Nhật ký.`);
      onSaved();
    } catch {
      setMessage(next?.kind === 'save'
        ? 'Chưa thể xác nhận lưu. Hãy thử lại với lượt nghỉ này.'
        : next.kind === 'finish' ? 'Chưa thể xác nhận lưu phiên tập trung. Hãy thử lại.' : 'Không thể cập nhật phiên. Vui lòng thử lại.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  const startWork = async () => {
    const preferences = await readCachedProfilePreferences(userId);
    await changeSession(newSession(Date.now(), preferences.focus_duration_minutes, preferences.break_duration_minutes));
  };
  let title = 'PHIÊN TẬP TRUNG';
  let seconds = 0;
  let hint = 'Sẵn sàng tập trung?';
  let actions = <AppButton key="start" icon={Play} title="Bắt đầu phiên" loading={busy} onPress={startWork} />;

  if (session?.kind === 'work') {
    title = 'PHIÊN LÀM VIỆC';
    seconds = Math.max(0, Math.floor((session.workMs + Math.max(0, now - session.start)) / 1000));
    hint = now - session.start >= session.focusMinutes * MINUTE
      ? `Đã đủ ${session.focusMinutes} phút lượt này. Đứng dậy nghỉ nhé!`
      : `Tổng thời gian tập trung · Mục tiêu mỗi lượt ${session.focusMinutes} phút.`;
    actions = (
      <>
        <AppButton
          style={styles.pairedAction}
          key="rest"
          icon={StretchHorizontal}
          title={`Đứng nghỉ ${session.breakMinutes} phút`}
          loading={busy}
          onPress={() => changeSession(beginRest(session, Date.now()))}
        />
        <AppButton style={styles.pairedAction} icon={Square} title="Kết thúc phiên" variant="outline" disabled={busy} onPress={() => changeSession(finishWork(session, Date.now()))} />
      </>
    );
  } else if (session?.kind === 'rest') {
    title = 'ĐANG NGHỈ';
    seconds = Math.max(0, Math.ceil((session.end - now) / 1000));
    hint = 'Thả lỏng vai. Hít thở. Đổi tư thế.';
    const save = (end: number, minutes: number) =>
      changeSession(freezeRest(session, end, minutes));
    if (stoppedAt !== null) {
      // Tính đến lúc bấm kết thúc, bỏ qua thời gian người dùng đọc xác nhận.
      const elapsed = Math.max(0, stoppedAt - session.restStart);
      const minutes = Math.floor(elapsed / MINUTE);
      seconds = Math.floor(elapsed / 1000);
      title = 'KẾT THÚC NGHỈ SỚM?';
      hint = minutes ? `Nhật ký sẽ ghi nhận ${minutes} phút nghỉ.` : 'Chưa đủ 1 phút. Hủy lượt nghỉ sẽ không ghi vào Nhật ký.';
      actions = (
        <>
          <AppButton
            style={styles.pairedAction}
            key="confirm"
            title={minutes ? 'Kết thúc và lưu' : 'Hủy lượt nghỉ'}
            loading={busy}
            onPress={() => minutes ? save(stoppedAt, minutes) : changeSession(resumeWork(session, Date.now()))}
          />
          <AppButton style={styles.pairedAction} title="Tiếp tục nghỉ" variant="outline" disabled={busy} onPress={() => setStoppedAt(null)} />
        </>
      );
    } else if (seconds === 0) {
      title = `ĐÃ NGHỈ ĐỦ ${session.breakMinutes} PHÚT`;
      hint = 'Xác nhận để lưu vào Nhật ký.';
      actions = <AppButton key="finish" title="Hoàn thành lượt nghỉ" loading={busy} onPress={() => save(session.end, session.breakMinutes)} />;
    } else {
      actions = (
        <AppButton key="early" title="Kết thúc nghỉ" disabled={busy} onPress={() => {
          const current = Date.now();
          setNow(current);
          if (current < session.end) setStoppedAt(current);
        }} />
      );
    }
  } else if (session?.kind === 'save') {
    title = 'LƯỢT NGHỈ CHỜ LƯU';
    seconds = session.minutes * 60;
    hint = `Ghi nhận ${session.minutes} phút nghỉ vào Nhật ký.`;
    actions = <AppButton key="retry" title="Thử lưu lại" loading={busy} onPress={() => changeSession(session)} />;
  }

  else if (session?.kind === 'finish') {
    title = 'PHIÊN TẬP TRUNG CHỜ LƯU';
    seconds = Math.floor(session.workMs / 1000);
    hint = 'Phiên đã kết thúc. Thử lưu lại để giữ lịch sử.';
    actions = <AppButton key="retry-focus" title="Thử lưu phiên" loading={busy} onPress={() => changeSession(session)} />;
  }

  const [lift] = useState(() => new Animated.Value(0));
  const phase = session?.kind;
  const previousPhase = useRef(phase);
  useEffect(() => {
    // Mầm cây chỉ nhún một lần lúc đổi phiên, không chạy theo từng giây của đồng hồ.
    const changed = previousPhase.current !== phase;
    previousPhase.current = phase;
    lift.setValue(0);
    if (!changed || reduceMotion) return;
    const useNativeDriver = Platform.OS !== 'web';
    const animation = Animated.sequence([
      Animated.timing(lift, { toValue: -5, duration: 120, useNativeDriver }),
      Animated.timing(lift, { toValue: 0, duration: 180, useNativeDriver }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [lift, phase, reduceMotion]);

  const resting = session?.kind === 'rest';
  const compact = !responsive.useTwoColumnRow;
  const innerWidth = responsive.contentMaxWidth - 2 * (responsive.horizontalPadding + SPACING.lg + 1);
  const mascotSize = Math.min(144, Math.round(innerWidth * (compact ? 0.29 : 0.35)));
  const clockSize = Math.min(48, Math.floor((innerWidth - mascotSize) / 4.65));
  return (
    <AppCard
      tone={resting ? 'mint' : 'butter'}
      style={[styles.card, !resting && styles.sunny]}
      padding={SPACING.lg}
    >
      {!session && (
        <View pointerEvents="none" style={styles.hills}>
          <Svg width="100%" height="100%" viewBox="0 0 190 66" preserveAspectRatio="none" accessible={false}>
            <Path d="M0 66 Q38 26 86 40 T190 18 V66Z" fill="#B4D77E" />
            <Path d="M70 66 Q103 33 148 37 Q168 13 190 10 V66Z" fill="#68AB71" />
            <Path d="M129 66 Q167 32 190 41 V66Z" fill={COLORS.emerald} />
          </Svg>
        </View>
      )}
      <View style={styles.timerRow}>
        <View style={styles.readout}>
          <AppText variant="caption" weight="bold" color={COLORS.primary} style={styles.statusLabel}>
            {title}
          </AppText>
          <AppText
            variant="clock"
            weight="bold"
            numberOfLines={1}
            adjustsFontSizeToFit
            maxFontSizeMultiplier={1.2}
            style={[styles.clockText, { fontSize: clockSize, lineHeight: Math.ceil(clockSize * 1.3) }]}
          >
            {formatTime(seconds)}
          </AppText>
          <AppText variant="bodySmall" color={COLORS.textSecondary}>{hint}</AppText>
        </View>
        <Animated.Image
          source={require('../../../../assets/brand/icon.png')}
          style={[styles.mascot, { width: mascotSize, height: mascotSize, transform: [{ translateY: lift }] }]}
          accessible={false}
        />
      </View>
      <View style={[styles.actionStack, !compact && styles.actionRow]}>{actions}</View>
      {!!message && (
        <AppText variant="bodySmall" color={COLORS.textPrimary} accessibilityLiveRegion="polite">
          {message}
        </AppText>
      )}
    </AppCard>
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden', borderRadius: RADIUS.xxl, marginBottom: 0, gap: SPACING.md },
  // Nền cùng màu với hình mầm cây để không lộ mép ảnh trên thẻ.
  sunny: { backgroundColor: '#FDE077' },
  timerRow: { flexDirection: 'row', alignItems: 'center' },
  readout: { flex: 1, minWidth: 0 },
  mascot: { borderRadius: RADIUS.full },
  hills: { position: 'absolute', right: 0, bottom: 0, width: '51%', height: 56 },
  statusLabel: { letterSpacing: 0.6 },
  clockText: { fontVariant: ['tabular-nums'], letterSpacing: -1 },
  pairedAction: { flexGrow: 1, paddingHorizontal: SPACING.sm },
  actionStack: { gap: SPACING.sm },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap' },
});
