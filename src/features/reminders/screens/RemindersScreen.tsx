import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Bell from 'lucide-react-native/icons/bell';
import BellOff from 'lucide-react-native/icons/bell-off';
import BellRing from 'lucide-react-native/icons/bell-ring';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import Trash2 from 'lucide-react-native/icons/trash-2';
import { AppButton, AppCard, AppText, ScreenContainer } from '../../../components';
import { COLORS, FONTS, MIN_TOUCH_TARGET_SIZE, RADIUS, SPACING, useAppTheme } from '../../../theme';
import { useAuth } from '../../auth/hooks/useAuth';
import { ReminderTimePicker } from '../components/ReminderTimePicker';
import {
  ReminderSchedule,
  createReminder,
  deleteReminder,
  listReminders,
  updateReminder,
} from '../services/reminder-api';
import { ensureNotificationSetup, openExactAlarmSettings } from '../services/notification-setup';
import {
  applySchedule,
  cancelSchedule,
  scheduleTestReminder,
  syncAllSchedules,
} from '../services/reminder-scheduler';

/** Tải lịch từ server rồi đặt lại thông báo trên máy. Không gọi setState ở đây. */
async function loadReminders() {
  const readiness = await ensureNotificationSetup();
  const list = await listReminders();
  await syncAllSchedules(list); // server là nguồn sự thật → máy đặt lại theo server
  return { readiness, list };
}

const DAY_LABELS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']; // index + 1 = isoDay
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
// Mỗi ngày cần đủ chỗ chạm, kể cả khi bảy nút không vừa một hàng.
const WEEK_WIDTH = 7 * MIN_TOUCH_TARGET_SIZE + 6 * SPACING.xs;

export const RemindersScreen: React.FC = () => {
  const { user } = useAuth();
  const { responsive, fontsLoaded } = useAppTheme();
  const innerWidth = Math.min(responsive.width, responsive.contentMaxWidth) - 2 * responsive.horizontalPadding;
  const splitWeek = innerWidth < WEEK_WIDTH || !responsive.useTwoColumnRow;
  const [items, setItems] = useState<ReminderSchedule[]>([]);
  const [time, setTime] = useState('09:00');
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [needExactAlarm, setNeedExactAlarm] = useState(false);

  useEffect(() => {
    if (!user) return undefined;
    let active = true;
    loadReminders()
      .then(({ readiness, list }) => {
        if (!active) return;
        setNeedExactAlarm(!readiness.exactAlarm);
        if (!readiness.granted) setMessage('Bạn chưa cho phép thông báo. Hãy bật trong Cài đặt.');
        setItems(list);
      })
      .catch((e: unknown) => {
        if (active) setMessage(e instanceof Error ? e.message : 'Không tải được lịch nhắc.');
      });
    return () => {
      active = false;
    };
  }, [user]);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try {
      await task();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Đã có lỗi xảy ra.');
    } finally {
      setBusy(false);
    }
  };

  const toggleDay = (d: number) =>
    setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort()));

  const onCreate = () =>
    run(async () => {
      if (!TIME_PATTERN.test(time)) throw new Error('Giờ phải có dạng HH:mm, ví dụ 09:30.');
      if (days.length === 0) throw new Error('Chọn ít nhất 1 ngày.');
      // Ghi server TRƯỚC, chỉ đặt thông báo khi server xác nhận.
      const created = await createReminder({ local_time: `${time}:00`, days_of_week: days });
      await applySchedule(created);
      setItems((prev) => [...prev, created]);
      setMessage(`Đã tạo lịch ${time}.`);
    });

  const onToggle = (item: ReminderSchedule) =>
    run(async () => {
      const updated = await updateReminder(item.id, { enabled: !item.enabled });
      await applySchedule(updated); // enabled=false → chỉ hủy
      setItems((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
    });

  const onDelete = (item: ReminderSchedule) =>
    run(async () => {
      await deleteReminder(item.id);
      await cancelSchedule(item.id);
      setItems((prev) => prev.filter((x) => x.id !== item.id));
    });

  if (!user) {
    return (
      <ScreenContainer>
        <AppCard tone="mint">
          <AppText>Đăng nhập để đặt lịch nhắc.</AppText>
        </AppCard>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      {needExactAlarm && (
        <AppCard tone="peach">
          <AppText variant="bodySmall" color={COLORS.warning} style={styles.noticeSpacing}>
            Android chưa cho phép “Báo thức & lời nhắc”, thông báo có thể đến trễ vài phút.
          </AppText>
          <AppButton title="Mở cài đặt" variant="outline" onPress={() => void openExactAlarmSettings()} />
        </AppCard>
      )}

      <View style={styles.titleRow}>
        <View style={styles.bellIcon}>
          <Bell size={24} color={COLORS.primary} accessible={false} />
        </View>
        <AppText variant="title" weight="bold" accessibilityRole="header">
          Tạo lịch nhắc mới
        </AppText>
      </View>
      <ReminderTimePicker value={time} onChange={setTime} disabled={busy} />
      <AppText variant="bodySmall" weight="600" style={styles.fieldHint}>
        Ngày lặp trong tuần
      </AppText>
      <View style={styles.dayRow}>
        {DAY_LABELS.map((label, i) => {
          const d = i + 1;
          const active = days.includes(d);
          return (
            <Pressable
              key={d}
              onPress={() => toggleDay(d)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`Ngày ${label}`}
              style={({ pressed }) => [
                styles.day, splitWeek && styles.splitDay, active && styles.dayActive,
                pressed && styles.pressed,
              ]}
            >
              <AppText
                variant="bodySmall"
                weight="bold"
                color={active ? COLORS.primaryDark : COLORS.textMuted}
              >
                {label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.formButtons}>
        <AppButton title="Lưu lịch nhắc" icon={CircleCheck} variant="primary" onPress={onCreate} loading={busy} />
        <AppButton
          title="Nhắc thử sau 10 giây"
          icon={BellRing}
          variant="outline"
          disabled={busy}
          onPress={() => run(() => scheduleTestReminder(user.id))}
        />
      </View>
      {message && (
        <AppText variant="bodySmall" weight="600" color={COLORS.primary} style={styles.messageText} accessibilityLiveRegion="polite">
          {message}
        </AppText>
      )}

      {items.length > 0 && (
        <AppText variant="subtitle" weight="bold" accessibilityRole="header" style={styles.savedTitle}>
          Lịch đã lưu
        </AppText>
      )}
      {items.map((item) => (
        <AppCard
          key={item.id}
          tone={item.enabled ? 'mint' : 'plain'}
          padding={SPACING.lg}
        >
          <View style={styles.itemHeader}>
            <AppText
              variant="heading"
              weight="bold"
              color={item.enabled ? COLORS.textPrimary : COLORS.textMuted}
              maxFontSizeMultiplier={1.4}
              style={[styles.itemTime, fontsLoaded && { fontFamily: FONTS.clock }]}
            >
              {item.local_time.slice(0, 5)}
            </AppText>
            <View
              style={[
                styles.statusBadge,
                item.enabled ? styles.statusBadgeOn : styles.statusBadgeOff,
              ]}
            >
              {item.enabled
                ? <Bell size={16} color={COLORS.primary} accessible={false} />
                : <BellOff size={16} color={COLORS.textMuted} accessible={false} />}
              <AppText
                variant="caption"
                weight="bold"
                color={item.enabled ? COLORS.primary : COLORS.textMuted}
              >
                {item.enabled ? 'Đang bật' : 'Đang tắt'}
              </AppText>
            </View>
          </View>

          <AppText variant="bodySmall" color={COLORS.textSecondary} style={styles.daysSummary}>
            Lặp: {item.days_of_week.map((d) => DAY_LABELS[d - 1]).join(', ')}
          </AppText>

          <View
            style={[
              styles.actions,
              { flexDirection: responsive.useTwoColumnRow ? 'row' : 'column' },
            ]}
          >
            <AppButton
              title={item.enabled ? 'Tắt' : 'Bật'}
              variant="outline"
              onPress={() => onToggle(item)}
              disabled={busy}
              style={responsive.useTwoColumnRow ? styles.actionButton : undefined}
            />
            <AppButton
              title="Xóa"
              variant="outline"
              icon={Trash2}
              onPress={() => onDelete(item)}
              disabled={busy}
              style={[responsive.useTwoColumnRow && styles.actionButton, styles.deleteButton]}
            />
          </View>
        </AppCard>
      ))}
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  titleRow: {
    flexDirection: 'row', alignItems: 'center', gap: SPACING.md, marginBottom: SPACING.md,
  },
  bellIcon: {
    width: 44, height: 44, borderRadius: RADIUS.lg, backgroundColor: COLORS.butter,
    alignItems: 'center', justifyContent: 'center',
  },
  savedTitle: { marginTop: SPACING.xl, marginBottom: SPACING.md },
  noticeSpacing: {
    marginBottom: SPACING.sm,
  },
  fieldHint: {
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
  },
  dayRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: SPACING.xs,
    marginBottom: SPACING.lg,
  },
  splitDay: { flexBasis: '23%', flexGrow: 0 },
  pressed: { opacity: 0.7 },
  day: {
    flexGrow: 1,
    flexBasis: 0,
    minWidth: MIN_TOUCH_TARGET_SIZE,
    minHeight: MIN_TOUCH_TARGET_SIZE,
    paddingHorizontal: SPACING.xs,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  dayActive: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.emerald,
  },
  formButtons: {
    gap: SPACING.sm,
  },
  deleteButton: { backgroundColor: COLORS.dangerLight, borderColor: 'transparent' },
  messageText: {
    padding: SPACING.md, borderRadius: RADIUS.md, backgroundColor: COLORS.surfaceMuted,
    marginTop: SPACING.md,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  itemTime: {
    fontVariant: ['tabular-nums'],
  },
  statusBadge: {
    flexDirection: 'row', alignItems: 'center', gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  statusBadgeOn: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.primarySoft,
  },
  statusBadgeOff: {
    backgroundColor: COLORS.surfaceMuted,
    borderColor: COLORS.divider,
  },
  daysSummary: {
    marginTop: SPACING.xs,
    marginBottom: SPACING.md,
  },
  actions: {
    gap: SPACING.sm,
  },
  actionButton: {
    flex: 1,
  },
});
