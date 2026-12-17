import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { AppButton, AppText } from '../../../components';
import { COLORS, MIN_TOUCH_TARGET_SIZE, RADIUS, SPACING, useAppTheme } from '../../../theme';
import { ReminderTimePicker } from './ReminderTimePicker';

export const DAY_LABELS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']; // index + 1 = isoDay
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
// Mỗi ngày cần đủ chỗ chạm, kể cả khi bảy nút không vừa một hàng.
const WEEK_WIDTH = 7 * MIN_TOUCH_TARGET_SIZE + 6 * SPACING.xs;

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
  onSubmit: (time: string, days: number[]) => void;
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
  submitLabel,
  submitIcon,
  saving,
  onSubmit,
  onCancel,
  extraActions,
}) => {
  const { responsive } = useAppTheme();
  const innerWidth = Math.min(responsive.width, responsive.contentMaxWidth) - 2 * responsive.horizontalPadding;
  const splitWeek = innerWidth < WEEK_WIDTH || !responsive.useTwoColumnRow;
  const [time, setTime] = useState(initialTime);
  const [days, setDays] = useState<number[]>(initialDays);

  const toggleDay = (d: number) => {
    if (saving) return;
    setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort()));
  };

  return (
    <View>
      <ReminderTimePicker value={time} onChange={setTime} disabled={saving} />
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
      <View style={styles.buttons}>
        <AppButton
          title={submitLabel}
          icon={submitIcon}
          variant="primary"
          loading={saving}
          onPress={() => onSubmit(time, days)}
        />
        {onCancel && <AppButton title="Hủy" variant="outline" disabled={saving} onPress={onCancel} />}
        {extraActions}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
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
  buttons: {
    gap: SPACING.sm,
  },
});
