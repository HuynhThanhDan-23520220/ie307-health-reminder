import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { HeaderHeightContext } from '@react-navigation/elements';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import Bell from 'lucide-react-native/icons/bell';
import BellOff from 'lucide-react-native/icons/bell-off';
import BellRing from 'lucide-react-native/icons/bell-ring';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import Pencil from 'lucide-react-native/icons/pencil';
import Trash2 from 'lucide-react-native/icons/trash-2';
import { AppButton, AppCard, AppText, ScreenContainer } from '../../../components';
import { COLORS, FONTS, RADIUS, SPACING, useAppTheme } from '../../../theme';
import { readCachedProfilePreferences } from '../../profile/profile.service';
import { useAuth } from '../../auth/hooks/useAuth';
import { DAY_LABELS, ReminderForm } from '../components/ReminderForm';
import { validateSchedule, assertWeeklyCapacity, quietConflict, type ReminderOptions } from '../reminder-schema';
import { REPEAT_AFTER_MINUTES, TEST_REMINDER_SECONDS } from '../constants';
import { ReminderEditingContext } from '../reminder-editing-context';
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
} from '../services/reminder-scheduler';
import { syncRemindersFromServer } from '../services/reminder-sync';

/** Tải lịch từ server rồi đặt lại thông báo trên máy. Không gọi setState ở đây. */
async function loadReminders(userId: string) {
  let readiness: Awaited<ReturnType<typeof ensureNotificationSetup>>;
  try {
    readiness = await ensureNotificationSetup();
  } catch (e) {
    // Không dùng được thông báo thì vẫn hiển thị danh sách lịch.
    return { readiness: null, list: await listReminders(), syncError: notificationErrorText(e) };
  }
  const { list, error } = await syncRemindersFromServer(userId);
  return { readiness, list, syncError: error ? notificationErrorText(error) : null };
}

const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const notificationErrorText = (e: unknown) => {
  const detail = errorText(e, 'Không đồng bộ được lịch nhắc.');
  return detail.includes('setNotificationChannelAsync')
    ? 'Không khởi tạo được kênh thông báo Android. Hãy thử bằng bản development build/APK.'
    : detail;
};
async function prepareNotifications() {
  try { await ensureNotificationSetup(); }
  catch (e) { throw new Error(notificationErrorText(e)); }
}
/** Chặn lịch không bao giờ nhắc (giờ yên lặng che hết) và lịch vượt giới hạn mốc/tuần. */
async function assertCanSchedule(userId: string, schedule: Pick<ReminderSchedule, 'local_time'> & Partial<ReminderOptions>, all: Parameters<typeof assertWeeklyCapacity>[0]) {
  const { quiet_hours } = await readCachedProfilePreferences(userId);
  const conflict = quietConflict(schedule.local_time, schedule, quiet_hours);
  if (conflict) throw new Error(conflict);
  assertWeeklyCapacity(all, quiet_hours);
}
const byTime = (a: ReminderSchedule, b: ReminderSchedule) => a.local_time.localeCompare(b.local_time);

/** Thao tác đang chạy trên MỘT lịch. Chỉ lịch đó bị khóa; các lịch khác và form tạo mới vẫn dùng được. */
type PendingAction = 'toggle' | 'delete' | 'save';

export const RemindersScreen: React.FC = () => {
  const { user } = useAuth();
  const userId = user?.id;
  const { responsive, fontsLoaded } = useAppTheme();
  const [items, setItems] = useState<ReminderSchedule[]>([]);
  const [creating, setCreating] = useState(false);
  const [resyncing, setResyncing] = useState(false);
  /** Tài khoản đã tải xong lịch lần đầu; khác tài khoản hiện tại = đang tải. */
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const syncing = resyncing || (!!userId && loadedUserId !== userId);
  const [testing, setTesting] = useState(false);
  const [testNotice, setTestNotice] = useState(false);
  const testNoticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [needExactAlarm, setNeedExactAlarm] = useState(false);
  const [pending, setPending] = useState<Record<string, PendingAction>>({});
  const [itemMessages, setItemMessages] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => () => {
    if (testNoticeTimer.current !== null) clearTimeout(testNoticeTimer.current);
  }, []);

  // --- Tự cuộn khung sửa ra giữa màn hình ---
  const scrollRef = useRef<ScrollViewInstance>(null);
  const pendingScrollId = useRef<string | null>(null);
  const { height: windowHeight } = useWindowDimensions();
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const tabBarHeight = useContext(BottomTabBarHeightContext) ?? 0;

  const onCardLayout = (id: string, e: LayoutChangeEvent) => {
    if (pendingScrollId.current !== id) return;
    pendingScrollId.current = null;
    const { y, height } = e.nativeEvent.layout;
    const viewport = windowHeight - headerHeight - tabBarHeight;
    // Thẻ thấp hơn màn hình → căn giữa; thẻ cao hơn → đưa mép trên lên gần đầu màn hình.
    const offset = Math.max(SPACING.md, (viewport - height) / 2);
    scrollRef.current?.scrollTo({ y: Math.max(0, y + SPACING.md - offset), animated: true });
  };

  // --- Cảnh báo khi đang sửa mà chuyển tab (xem AppNavigator) ---
  const reportEditing = useContext(ReminderEditingContext);
  const discardEdit = useCallback(() => setEditingId(null), []);
  useEffect(() => {
    reportEditing(editingId !== null, discardEdit);
  }, [discardEdit, editingId, reportEditing]);
  // Rời màn hình (đăng xuất...) thì không còn đang sửa.
  useEffect(() => () => reportEditing(false), [reportEditing]);

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    loadReminders(userId)
      .then(({ readiness, list, syncError }) => {
        if (!active) return;
        setNeedExactAlarm(readiness ? !readiness.exactAlarm : false);
        if (readiness && !readiness.granted) setMessage('Bạn chưa cho phép thông báo. Hãy bật trong Cài đặt.');
        setItems(list);
        if (syncError) setMessage(syncError);
      })
      .catch((e: unknown) => {
        if (active) setMessage(errorText(e, 'Không tải được lịch nhắc.'));
      }).finally(() => { if (active) setLoadedUserId(userId); });
    return () => {
      active = false;
    };
  }, [userId]);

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

  const onCreate = async (time: string, days: number[], options: ReminderOptions) => {
    if (syncing) return;
    const invalid = validateSchedule(time, days, options);
    if (invalid) {
      setMessage(invalid);
      return;
    }
    setCreating(true);
    setMessage(null);
    try {
      const payload = { local_time: `${time}:00`, days_of_week: days, ...options };
      await assertCanSchedule(userId!, payload, [...items, payload]);
      // Ghi server TRƯỚC, chỉ đặt thông báo khi server xác nhận.
      const created = await createReminder(payload);
      setItems((prev) => [...prev, created].sort(byTime));
      try { await prepareNotifications(); await applySchedule(created); setMessage(`Đã tạo lịch ${time}.`); }
      catch (e) { setMessage(`Đã lưu lịch, nhưng chưa đồng bộ trên máy: ${errorText(e, 'Lỗi lập lịch.')}`); }
    } catch (e) {
      setMessage(errorText(e, 'Không tạo được lịch nhắc.'));
    } finally {
      setCreating(false);
    }
  };

  const onTest = async () => {
    if (!user) return;
    if (testNoticeTimer.current !== null) clearTimeout(testNoticeTimer.current);
    setTestNotice(false);
    setTesting(true);
    setMessage(null);
    try {
      await prepareNotifications();
      await scheduleTestReminder(user.id);
      setTestNotice(true);
      testNoticeTimer.current = setTimeout(() => {
        setTestNotice(false);
        testNoticeTimer.current = null;
      }, TEST_REMINDER_SECONDS * 1000);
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
    if (syncing || pending[item.id]) return;
    const enabled = !item.enabled;
    setPendingFor(item.id, 'toggle');
    setItemMessage(item.id, null);
    replaceItem({ ...item, enabled });

    let updated: ReminderSchedule;
    try {
      if (enabled) await assertCanSchedule(userId!, item, items.map(x => x.id === item.id ? { ...x, enabled } : x));
      updated = await updateReminder(item.id, { enabled });
      replaceItem(updated);
    } catch (e) {
      replaceItem(item);
      setItemMessage(item.id, errorText(e, 'Không đổi được trạng thái.'));
      setPendingFor(item.id, null);
      return;
    }
    try {
      if (updated.enabled) await prepareNotifications();
      await applySchedule(updated); // enabled=false → chỉ hủy
    } catch {
      setItemMessage(item.id, 'Đã lưu, nhưng chưa cập nhật được thông báo trên máy.');
    } finally {
      setPendingFor(item.id, null);
    }
  };

  const onDelete = async (item: ReminderSchedule) => {
    if (syncing || pending[item.id]) return;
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
    await cancelSchedule(item.id).catch(() => setMessage('Đã xóa trên server, nhưng chưa hủy hết thông báo trên máy. Hãy đồng bộ lại.'));
  };

  const onSaveEdit = async (item: ReminderSchedule, time: string, days: number[], options: ReminderOptions) => {
    if (syncing) return;
    const invalid = validateSchedule(time, days, options);
    if (invalid) {
      setItemMessage(item.id, invalid);
      return;
    }
    setPendingFor(item.id, 'save');
    setItemMessage(item.id, null);
    try {
      const payload = { local_time: `${time}:00`, days_of_week: days, ...options };
      await assertCanSchedule(userId!, payload, items.map(x => x.id === item.id ? { ...x, ...payload } : x));
      const updated = await updateReminder(item.id, payload);
      replaceItem(updated);
      setEditingId(null);
      // Hủy lịch cũ rồi đặt theo giờ/ngày mới (tình huống kiểm thử số 3).
      try { if (updated.enabled) await prepareNotifications(); await applySchedule(updated); setItemMessage(item.id, `Đã cập nhật lịch ${time}.`); }
      catch (e) { setItemMessage(item.id, `Đã lưu, nhưng chưa đồng bộ: ${errorText(e, 'Lỗi lập lịch.')}`); }
    } catch (e) {
      setItemMessage(item.id, errorText(e, 'Không lưu được thay đổi.'));
    } finally {
      setPendingFor(item.id, null);
    }
  };

  const startEdit = (item: ReminderSchedule) => {
    if (pending[item.id]) return;
    setItemMessage(item.id, null);
    pendingScrollId.current = item.id;
    setEditingId(item.id);
  };

  if (!user) {
    return (
      <ScreenContainer title="Lịch nhắc">
        <AppCard tone="mint">
          <AppText>Đăng nhập để đặt lịch nhắc.</AppText>
        </AppCard>
      </ScreenContainer>
    );
  }

  const actionStyle = responsive.useTwoColumnRow ? styles.actionButton : undefined;

  return (
    <ScreenContainer title="Lịch nhắc" scrollRef={scrollRef}>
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
      <AppText variant="bodySmall" color={COLORS.textSecondary} style={styles.noticeSpacing}>
        {`Nếu bạn chưa phản hồi, app sẽ nhắc lại sau ${REPEAT_AFTER_MINUTES.join(' và ')} phút.`}
      </AppText>
      <AppText variant="bodySmall" color={COLORS.textSecondary}>Giờ yên lặng dùng chung, thiết lập tại Tài khoản → Tùy chọn nhắc nhở.</AppText>
      <ReminderForm
        initialTime="09:00"
        initialDays={[1, 2, 3, 4, 5]}
        submitLabel="Lưu lịch nhắc"
        submitIcon={CircleCheck}
        saving={creating || syncing}
        onSubmit={(time, days, options) => void onCreate(time, days, options)}
        extraActions={
          <AppButton
            title="Nhắc thử sau 10 giây"
            icon={BellRing}
            variant="outline"
            loading={testing}
            onPress={() => void onTest()}
          />
        }
      />
      {testNotice && (
        <AppText variant="bodySmall" weight="600" color={COLORS.primary} style={styles.messageText} accessibilityLiveRegion="polite">
          Sẽ nhắc thử sau 10 giây, hãy ra màn hình chính.
        </AppText>
      )}
      {message && (
        <AppText variant="bodySmall" weight="600" color={COLORS.primary} style={styles.messageText} accessibilityLiveRegion="polite">
          {message}
        </AppText>
      )}
      <AppButton title="Đồng bộ lại lịch nhắc" variant="outline" style={styles.syncButton} loading={syncing} disabled={creating || editingId !== null || Object.keys(pending).length > 0} onPress={() => {
        setResyncing(true);
        void loadReminders(userId!).then(({ list, syncError }) => { setItems(list); setMessage(syncError ?? 'Đã đồng bộ lịch nhắc.'); }).catch(e => setMessage(errorText(e, 'Không đồng bộ được lịch nhắc.'))).finally(() => setResyncing(false));
      }} />

      {items.length > 0 && (
        <AppText variant="subtitle" weight="bold" accessibilityRole="header" style={styles.savedTitle}>
          Lịch đã lưu
        </AppText>
      )}
      {items.map((item) => {
        const action = pending[item.id];
        const isEditing = editingId === item.id;
        const timeLabel = item.local_time.slice(0, 5);
        const itemMessage = itemMessages[item.id];
        return (
          <View key={item.id} onLayout={(e) => onCardLayout(item.id, e)}>
          <AppCard
            tone={item.enabled ? 'mint' : 'plain'}
            padding={SPACING.lg}
          >
            {/* Chạm vào giờ/ngày để sửa nhanh. */}
            <Pressable
              onPress={() => startEdit(item)}
              disabled={syncing || isEditing || !!action}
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
                  style={[styles.itemTime, fontsLoaded && { fontFamily: FONTS.clock }]}
                >
                  {timeLabel}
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
              <AppText variant="bodySmall">{item.reminder_type === 'water' ? 'Nhắc uống nước' : 'Nhắc vận động'} · {item.schedule_type === 'interval' ? `Đến ${item.end_time?.slice(0, 5)}${item.end_time && item.end_time.slice(0, 5) < item.local_time.slice(0, 5) ? ' (ngày hôm sau)' : ''}, mỗi ${item.interval_minutes} phút` : 'Giờ cố định'}</AppText>
            </Pressable>

            {isEditing ? (
              <View>
                <AppText variant="bodySmall" weight="bold" style={styles.editTitle}>
                  Sửa lịch nhắc
                </AppText>
                <ReminderForm
                  initialTime={timeLabel}
                  initialDays={item.days_of_week}
                  initialOptions={item}
                  submitLabel="Lưu thay đổi"
                  submitIcon={CircleCheck}
                  saving={action === 'save'}
                  onSubmit={(time, days, options) => void onSaveEdit(item, time, days, options)}
                  onCancel={() => setEditingId(null)}
                />
              </View>
            ) : (
              <View
                style={[
                  styles.actions,
                  { flexDirection: responsive.useTwoColumnRow ? 'row' : 'column' },
                ]}
              >
                <AppButton
                  title="Sửa"
                  icon={Pencil}
                  variant="outline"
                  onPress={() => startEdit(item)}
                  disabled={syncing || !!action}
                  style={actionStyle}
                />
                <AppButton
                  title={item.enabled ? 'Tắt' : 'Bật'}
                  variant="outline"
                  onPress={() => void onToggle(item)}
                  disabled={syncing || (!!action && action !== 'toggle')}
                  loading={action === 'toggle'}
                  style={actionStyle}
                />
                <AppButton
                  title="Xóa"
                  variant="softDanger"
                  icon={Trash2}
                  onPress={() => void onDelete(item)}
                  disabled={syncing || (!!action && action !== 'delete')}
                  loading={action === 'delete'}
                  style={actionStyle}
                />
              </View>
            )}

            {itemMessage && (
              <AppText variant="bodySmall" weight="600" color={COLORS.primary} style={styles.messageText} accessibilityLiveRegion="polite">
                {itemMessage}
              </AppText>
            )}
          </AppCard>
          </View>
        );
      })}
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
  syncButton: { marginTop: SPACING.sm },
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
  itemHeaderPress: {
    borderRadius: RADIUS.md,
  },
  editTitle: {
    marginTop: SPACING.xs,
    marginBottom: SPACING.sm,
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
