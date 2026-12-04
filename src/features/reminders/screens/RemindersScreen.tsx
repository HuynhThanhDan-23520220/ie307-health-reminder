import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppButton, AppCard, AppText, ScreenContainer } from '../../../components';
import { COLORS, MIN_TOUCH_TARGET_SIZE, RADIUS, SPACING, useAppTheme } from '../../../theme';
import { useAuth } from '../../auth/hooks/useAuth';
import {
  ReminderSchedule,
  createReminder,
  deleteReminder,
  listReminders,
  updateReminder,
} from '../services/reminder-api';
import { ensureNotificationSetup, openExactAlarmSettings } from '../services/notifee-setup';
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
const CLOCK_FONT_FAMILY = Platform.OS === 'ios' ? 'Menlo' : 'monospace';

export const RemindersScreen: React.FC = () => {
  const { user } = useAuth();
  const { responsive } = useAppTheme();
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
        <AppCard>
          <AppText>Đăng nhập để đặt lịch nhắc.</AppText>
        </AppCard>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      {needExactAlarm && (
        <AppCard>
          <AppText variant="bodySmall" color={COLORS.textSecondary} style={styles.noticeSpacing}>
            Android chưa cho phép “Báo thức & lời nhắc”, thông báo có thể đến trễ vài phút.
          </AppText>
          <AppButton title="Mở cài đặt" variant="outline" onPress={() => void openExactAlarmSettings()} />
        </AppCard>
      )}

      <AppCard borderColor={COLORS.border}>
        <AppText variant="subtitle" weight="bold" color={COLORS.textPrimary}>
          Tạo lịch nhắc mới
        </AppText>
        <AppText variant="caption" color={COLORS.textSecondary} style={styles.fieldHint}>
          Giờ địa phương (HH:mm)
        </AppText>
        <TextInput
          accessibilityLabel="Giờ nhắc (HH:mm)"
          value={time}
          onChangeText={setTime}
          placeholder="HH:mm"
          placeholderTextColor={COLORS.textMuted}
          keyboardType="numbers-and-punctuation"
          maxLength={5}
          maxFontSizeMultiplier={1.4}
          style={styles.input}
        />
        <AppText variant="caption" color={COLORS.textSecondary} style={styles.fieldHint}>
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
                style={[styles.day, active && styles.dayActive]}
              >
                <AppText
                  variant="bodySmall"
                  weight="bold"
                  color={active ? COLORS.textOnPrimary : COLORS.textPrimary}
                >
                  {label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.formButtons}>
          <AppButton title="Lưu lịch nhắc" variant="primary" onPress={onCreate} loading={busy} />
          <AppButton
            title="Nhắc thử sau 10 giây"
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
      </AppCard>

      {items.map((item) => (
        <AppCard
          key={item.id}
          borderColor={item.enabled ? COLORS.border : COLORS.divider}
        >
          <View style={styles.itemHeader}>
            <AppText
              variant="heading"
              weight="bold"
              color={item.enabled ? COLORS.textPrimary : COLORS.textMuted}
              maxFontSizeMultiplier={1.4}
              style={styles.itemTime}
            >
              {item.local_time.slice(0, 5)}
            </AppText>
            <View
              style={[
                styles.statusBadge,
                item.enabled ? styles.statusBadgeOn : styles.statusBadgeOff,
              ]}
            >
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
              style={styles.actionButton}
            />
            <AppButton
              title="Xóa"
              variant="danger"
              onPress={() => onDelete(item)}
              disabled={busy}
              style={styles.actionButton}
            />
          </View>
        </AppCard>
      ))}
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  noticeSpacing: {
    marginBottom: SPACING.sm,
  },
  fieldHint: {
    marginTop: SPACING.md,
    marginBottom: SPACING.xs,
  },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.surface,
    color: COLORS.textPrimary,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    minHeight: MIN_TOUCH_TARGET_SIZE,
    fontSize: 22,
    fontWeight: '700',
    fontFamily: CLOCK_FONT_FAMILY,
    fontVariant: ['tabular-nums'],
  },
  dayRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  day: {
    minWidth: MIN_TOUCH_TARGET_SIZE,
    minHeight: MIN_TOUCH_TARGET_SIZE,
    paddingHorizontal: SPACING.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  dayActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  formButtons: {
    gap: SPACING.sm,
  },
  messageText: {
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
    fontFamily: CLOCK_FONT_FAMILY,
    fontVariant: ['tabular-nums'],
  },
  statusBadge: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  statusBadgeOn: {
    backgroundColor: COLORS.primaryLight,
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
