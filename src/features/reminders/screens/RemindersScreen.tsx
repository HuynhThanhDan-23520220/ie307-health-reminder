import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { AppButton, AppCard, AppText, ScreenContainer } from '../../../components';
import { COLORS, RADIUS, SPACING, useAppTheme } from '../../../theme';
import { useAuth } from '../../auth/hooks/useAuth';
import { DAY_LABELS, ReminderForm, validateReminderForm } from '../components/ReminderForm';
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

const CLOCK_FONT_FAMILY = Platform.OS === 'ios' ? 'Menlo' : 'monospace';
const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const byTime = (a: ReminderSchedule, b: ReminderSchedule) => a.local_time.localeCompare(b.local_time);

/** Thao tác đang chạy trên MỘT lịch. Chỉ lịch đó bị khóa, các lịch khác và form tạo mới vẫn dùng được. */
type PendingAction = 'toggle' | 'delete' | 'save';

export const RemindersScreen: React.FC = () => {
  const { user } = useAuth();
  const { responsive } = useAppTheme();
  const [items, setItems] = useState<ReminderSchedule[]>([]);
  const [creating, setCreating] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [needExactAlarm, setNeedExactAlarm] = useState(false);
  const [pending, setPending] = useState<Record<string, PendingAction>>({});
  const [itemMessages, setItemMessages] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<string | null>(null);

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
        if (active) setMessage(errorText(e, 'Không tải được lịch nhắc.'));
      });
    return () => {
      active = false;
    };
  }, [user]);

  const setPendingFor = (id: string, action: PendingAction | null) =>
    setPending((prev) => {
      const next = { ...prev };
      if (action) next[id] = action;
      else delete next[id];
      return next;
    });

  const setItemMessage = (id: string, text: string | null) =>
    setItemMessages((prev) => {
      const next = { ...prev };
      if (text) next[id] = text;
      else delete next[id];
      return next;
    });

  const replaceItem = (updated: ReminderSchedule) =>
    setItems((prev) => prev.map((x) => (x.id === updated.id ? updated : x)).sort(byTime));

  const onCreate = async (time: string, days: number[]) => {
    const invalid = validateReminderForm(time, days);
    if (invalid) {
      setMessage(invalid);
      return;
    }
    setCreating(true);
    setMessage(null);
    try {
      // Ghi server TRƯỚC, chỉ đặt thông báo khi server xác nhận.
      const created = await createReminder({ local_time: `${time}:00`, days_of_week: days });
      setItems((prev) => [...prev, created].sort(byTime));
      await applySchedule(created);
      setMessage(`Đã tạo lịch ${time}.`);
    } catch (e) {
      setMessage(errorText(e, 'Không tạo được lịch nhắc.'));
    } finally {
      setCreating(false);
    }
  };

  const onTest = async () => {
    if (!user) return;
    setTesting(true);
    setMessage(null);
    try {
      await scheduleTestReminder(user.id);
      setMessage('Sẽ nhắc thử sau 10 giây, hãy ra màn hình chính.');
    } catch (e) {
      setMessage(errorText(e, 'Không đặt được nhắc thử.'));
    } finally {
      setTesting(false);
    }
  };

  /**
   * Bật/Tắt: đổi trạng thái trên giao diện NGAY (optimistic), rồi mới gọi server.
   * Server lỗi → trả lại trạng thái cũ và báo lỗi ngay trong thẻ lịch đó.
   */
  const onToggle = async (item: ReminderSchedule) => {
    if (pending[item.id]) return;
    const enabled = !item.enabled;
    setPendingFor(item.id, 'toggle');
    setItemMessage(item.id, null);
    replaceItem({ ...item, enabled });

    let updated: ReminderSchedule;
    try {
      updated = await updateReminder(item.id, { enabled });
      replaceItem(updated);
    } catch (e) {
      replaceItem(item);
      setItemMessage(item.id, errorText(e, 'Không đổi được trạng thái.'));
      setPendingFor(item.id, null);
      return;
    }
    try {
      await applySchedule(updated); // enabled=false → chỉ hủy
    } catch {
      setItemMessage(item.id, 'Đã lưu, nhưng chưa cập nhật được thông báo trên máy.');
    } finally {
      setPendingFor(item.id, null);
    }
  };

  const onDelete = async (item: ReminderSchedule) => {
    if (pending[item.id]) return;
    setPendingFor(item.id, 'delete');
    setItemMessage(item.id, null);
    try {
      await deleteReminder(item.id);
    } catch (e) {
      setItemMessage(item.id, errorText(e, 'Không xóa được lịch nhắc.'));
      setPendingFor(item.id, null);
      return;
    }
    setItems((prev) => prev.filter((x) => x.id !== item.id));
    if (editingId === item.id) setEditingId(null);
    setPendingFor(item.id, null);
    await cancelSchedule(item.id).catch(() => undefined);
  };

  const onSaveEdit = async (item: ReminderSchedule, time: string, days: number[]) => {
    const invalid = validateReminderForm(time, days);
    if (invalid) {
      setItemMessage(item.id, invalid);
      return;
    }
    setPendingFor(item.id, 'save');
    setItemMessage(item.id, null);
    try {
      const updated = await updateReminder(item.id, { local_time: `${time}:00`, days_of_week: days });
      replaceItem(updated);
      setEditingId(null);
      // Hủy lịch cũ rồi đặt theo giờ/ngày mới (tình huống kiểm thử số 3).
      await applySchedule(updated);
      setItemMessage(item.id, `Đã cập nhật lịch ${time}.`);
    } catch (e) {
      setItemMessage(item.id, errorText(e, 'Không lưu được thay đổi.'));
    } finally {
      setPendingFor(item.id, null);
    }
  };

  const startEdit = (item: ReminderSchedule) => {
    if (pending[item.id]) return;
    setItemMessage(item.id, null);
    setEditingId(item.id);
  };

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
        <ReminderForm
          initialTime="09:00"
          initialDays={[1, 2, 3, 4, 5]}
          submitLabel="Lưu lịch nhắc"
          saving={creating}
          onSubmit={(time, days) => void onCreate(time, days)}
        />
        <AppButton
          title="Nhắc thử sau 10 giây"
          variant="outline"
          loading={testing}
          onPress={() => void onTest()}
          style={styles.testButton}
        />
        {message && (
          <AppText variant="bodySmall" weight="600" color={COLORS.primary} style={styles.messageText} accessibilityLiveRegion="polite">
            {message}
          </AppText>
        )}
      </AppCard>

      {items.map((item) => {
        const action = pending[item.id];
        const isEditing = editingId === item.id;
        const timeLabel = item.local_time.slice(0, 5);
        const itemMessage = itemMessages[item.id];
        return (
          <AppCard key={item.id} borderColor={item.enabled ? COLORS.border : COLORS.divider}>
            <Pressable
              onPress={() => startEdit(item)}
              disabled={isEditing || !!action}
              accessibilityRole="button"
              accessibilityLabel={`Sửa lịch nhắc ${timeLabel}`}
              style={styles.itemHeaderPress}
            >
              <View style={styles.itemHeader}>
                <AppText
                  variant="heading"
                  weight="bold"
                  color={item.enabled ? COLORS.textPrimary : COLORS.textMuted}
                  maxFontSizeMultiplier={1.4}
                  style={styles.itemTime}
                >
                  {timeLabel}
                </AppText>
                <View style={[styles.statusBadge, item.enabled ? styles.statusBadgeOn : styles.statusBadgeOff]}>
                  <AppText variant="caption" weight="bold" color={item.enabled ? COLORS.primary : COLORS.textMuted}>
                    {item.enabled ? 'Đang bật' : 'Đang tắt'}
                  </AppText>
                </View>
              </View>

              <AppText variant="bodySmall" color={COLORS.textSecondary} style={styles.daysSummary}>
                Lặp: {item.days_of_week.map((d) => DAY_LABELS[d - 1]).join(', ')}
              </AppText>
            </Pressable>

            {isEditing ? (
              <View>
                <AppText variant="bodySmall" weight="bold" color={COLORS.textPrimary} style={styles.editTitle}>
                  Sửa lịch nhắc
                </AppText>
                <ReminderForm
                  initialTime={timeLabel}
                  initialDays={item.days_of_week}
                  submitLabel="Lưu thay đổi"
                  saving={action === 'save'}
                  onSubmit={(time, days) => void onSaveEdit(item, time, days)}
                  onCancel={() => setEditingId(null)}
                />
              </View>
            ) : (
              <View style={[styles.actions, { flexDirection: responsive.useTwoColumnRow ? 'row' : 'column' }]}>
                <AppButton
                  title="Sửa"
                  variant="outline"
                  onPress={() => startEdit(item)}
                  disabled={!!action}
                  style={styles.actionButton}
                />
                <AppButton
                  title={item.enabled ? 'Tắt' : 'Bật'}
                  variant="outline"
                  onPress={() => void onToggle(item)}
                  disabled={!!action && action !== 'toggle'}
                  loading={action === 'toggle'}
                  style={styles.actionButton}
                />
                <AppButton
                  title="Xóa"
                  variant="danger"
                  onPress={() => void onDelete(item)}
                  disabled={!!action && action !== 'delete'}
                  loading={action === 'delete'}
                  style={styles.actionButton}
                />
              </View>
            )}

            {itemMessage && (
              <AppText variant="bodySmall" weight="600" color={COLORS.primary} style={styles.messageText} accessibilityLiveRegion="polite">
                {itemMessage}
              </AppText>
            )}
          </AppCard>
        );
      })}
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  testButton: {
    marginTop: SPACING.sm,
  },
  noticeSpacing: {
    marginBottom: SPACING.sm,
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
  itemHeaderPress: {
    borderRadius: RADIUS.md,
  },
  editTitle: {
    marginTop: SPACING.xs,
  },
});
