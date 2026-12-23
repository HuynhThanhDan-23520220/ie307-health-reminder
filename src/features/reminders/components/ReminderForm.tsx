import React, { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { AppButton, AppText } from '../../../components';
import { COLORS, MIN_TOUCH_TARGET_SIZE, RADIUS, SPACING } from '../../../theme';
import { ReminderTimePicker } from './ReminderTimePicker';
import { DEFAULT_OPTIONS, type ReminderOptions } from '../reminder-schema';

export const DAY_LABELS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']; // index + 1 = isoDay
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Kiểm tra dữ liệu form. Trả về câu báo lỗi, hoặc null nếu hợp lệ. */
export function validateReminderForm(time: string, days: number[]): string | null {
  if (!TIME_PATTERN.test(time)) return 'Giờ phải có dạng HH:mm, ví dụ 09:30.';
  if (days.length === 0) return 'Chọn ít nhất 1 ngày.';
  return null;
}

export interface ReminderFormProps {
  initialTime: string; // 'HH:mm'
  initialDays: number[];
  submitLabel: string;
  submitIcon?: LucideIcon;
  /** Đang lưu: nút Lưu hiện loading, các ô khác bị khóa. */
  saving: boolean;
  initialOptions?: Partial<ReminderOptions>;
  onSubmit: (time: string, days: number[], options: ReminderOptions) => void;
  onCancel?: () => void;
  /** Nút phụ đặt dưới nút Lưu (vd. "Nhắc thử sau 10 giây" ở form tạo mới). */
  extraActions?: React.ReactNode;
}

/**
 * [TV4] Form chọn giờ + ngày lặp, dùng chung cho "Tạo lịch nhắc mới" và "Sửa lịch nhắc".
 * Giữ nguyên giao diện chọn ngày do TV1 thiết kế lại; mỗi form có state riêng nên sửa một lịch
 * không ảnh hưởng form tạo mới.
 */
export const ReminderForm: React.FC<ReminderFormProps> = ({
  initialTime,
  initialDays,
  initialOptions,
  submitLabel,
  submitIcon,
  saving,
  onSubmit,
  onCancel,
  extraActions,
}) => {
  const [time, setTime] = useState(initialTime);
  const [days, setDays] = useState<number[]>(initialDays);
  const [type, setType] = useState(initialOptions?.reminder_type ?? DEFAULT_OPTIONS.reminder_type);
  const [mode, setMode] = useState(initialOptions?.schedule_type ?? DEFAULT_OPTIONS.schedule_type);
  const [end, setEnd] = useState(initialOptions?.end_time?.slice(0, 5) ?? '17:00');
  const [interval, setInterval] = useState(String(initialOptions?.interval_minutes ?? 60));
  const [quiet, setQuiet] = useState(!!initialOptions?.quiet_start_time);
  const [quietStart, setQuietStart] = useState(initialOptions?.quiet_start_time?.slice(0, 5) ?? '12:00');
  const [quietEnd, setQuietEnd] = useState(initialOptions?.quiet_end_time?.slice(0, 5) ?? '13:00');

  const choice = (label: string, active: boolean, select: () => void) => (
    <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: active }} disabled={saving}
      onPress={select} style={[styles.choice, active && styles.dayActive]}>
      <AppText weight="600" align="center" color={active ? COLORS.primaryDark : COLORS.textMuted}>{label}</AppText>
    </Pressable>
  );

  const toggleDay = (d: number) => {
    if (saving) return;
    setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort()));
  };

  return (
    <View>
      <AppText weight="600" style={styles.fieldHint}>Loại nhắc nhở</AppText>
      <View style={styles.choices}>{choice('Vận động', type === 'activity', () => setType('activity'))}{choice('Uống nước', type === 'water', () => setType('water'))}</View>
      <AppText weight="600" style={styles.fieldHint}>Hình thức nhắc</AppText>
      <View style={styles.choices}>{choice('Giờ cố định', mode === 'fixed', () => setMode('fixed'))}{choice('Theo khoảng giờ', mode === 'interval', () => setMode('interval'))}</View>
      {mode === 'interval' && <AppText weight="600" style={styles.fieldHint}>Giờ bắt đầu</AppText>}
      <ReminderTimePicker value={time} onChange={setTime} disabled={saving} />
      {mode === 'interval' && <>
        <AppText weight="600" style={styles.fieldHint}>Giờ kết thúc</AppText>
        <ReminderTimePicker value={end} onChange={setEnd} disabled={saving} accessibilityLabel="Chọn giờ kết thúc" />
        <AppText weight="600" style={styles.fieldHint}>Khoảng lặp (phút)</AppText>
        <TextInput accessibilityLabel="Khoảng lặp (phút)" value={interval} onChangeText={setInterval} keyboardType="number-pad" editable={!saving} style={styles.input} />
      </>}
      <AppText weight="600" style={styles.fieldHint}>Giờ yên lặng</AppText>
      <View style={styles.choices}>{choice('Không bật', !quiet, () => setQuiet(false))}{choice('Bật giờ yên lặng', quiet, () => setQuiet(true))}</View>
      {quiet && <>
        <AppText weight="600" style={styles.fieldHint}>Bắt đầu giờ yên lặng</AppText>
        <ReminderTimePicker value={quietStart} onChange={setQuietStart} disabled={saving} accessibilityLabel="Chọn giờ bắt đầu yên lặng" />
        <AppText weight="600" style={styles.fieldHint}>Kết thúc giờ yên lặng</AppText>
        <ReminderTimePicker value={quietEnd} onChange={setQuietEnd} disabled={saving} accessibilityLabel="Chọn giờ kết thúc yên lặng" />
      </>}
      <AppText variant="bodySmall" weight="600" style={styles.fieldHint}>
        Ngày lặp trong tuần
      </AppText>
      <View style={styles.dayGroup}>
        {[DAY_LABELS.slice(0, 4), DAY_LABELS.slice(4)].map((labels, rowIndex) => (
          <View key={rowIndex} style={styles.dayRow}>
            {labels.map((label) => {
              const d = DAY_LABELS.indexOf(label) + 1;
              const active = days.includes(d);
              return (
            <Pressable
              key={d}
              onPress={() => toggleDay(d)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`Ngày ${label}`}
              style={({ pressed }) => [
                styles.day, active && styles.dayActive,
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
        ))}
      </View>
      <View style={styles.buttons}>
        <AppButton
          title={submitLabel}
          icon={submitIcon}
          variant="primary"
          loading={saving}
          onPress={() => onSubmit(time, days, {
            reminder_type: type, schedule_type: mode,
            end_time: mode === 'interval' ? `${end}:00` : null,
            interval_minutes: mode === 'interval' ? Number(interval) : null,
            quiet_start_time: quiet ? `${quietStart}:00` : null,
            quiet_end_time: quiet ? `${quietEnd}:00` : null,
          })}
        />
        {onCancel && <AppButton title="Hủy" variant="outline" disabled={saving} onPress={onCancel} />}
        {extraActions}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  choices: { flexDirection: 'row', alignItems: 'stretch', gap: SPACING.sm },
  choice: { flex: 1, minWidth: 0, minHeight: MIN_TOUCH_TARGET_SIZE, padding: SPACING.sm, borderRadius: RADIUS.lg, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: MIN_TOUCH_TARGET_SIZE, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.lg, padding: SPACING.md, color: COLORS.textPrimary, backgroundColor: COLORS.surface },
  fieldHint: {
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
  },
  dayGroup: { gap: SPACING.xs, marginBottom: SPACING.lg },
  dayRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: SPACING.xs,
  },
  pressed: { opacity: 0.7 },
  day: {
    width: '23%',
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
  buttons: {
    gap: SPACING.sm,
  },
});
