import { StyleSheet, Switch, View } from 'react-native';
import { AppButton, AppInput, AppText } from '../../components';
import { COLORS, RADIUS, SPACING } from '../../theme';
import { ReminderTimePicker } from '../reminders/components/ReminderTimePicker';
import type { QuietHour } from './quietHours';

type Props = {
  value: QuietHour[];
  editing: boolean;
  disabled: boolean;
  onChange: (value: QuietHour[]) => void;
};

export function QuietHoursSection({ value, editing, disabled, onChange }: Props) {
  const change = (index: number, patch: Partial<QuietHour>) => {
    onChange(value.map((hour, i) => i === index ? { ...hour, ...patch } : hour));
  };

  return (
    <View style={styles.section}>
      <AppText weight="bold" accessibilityRole="header">Giờ yên lặng</AppText>
      <AppText variant="bodySmall" color={COLORS.textSecondary}>
        Áp dụng hằng ngày cho tất cả lịch nhắc, không ảnh hưởng đến bộ đếm tập trung.
      </AppText>
      {!value.length && <AppText variant="bodySmall">Chưa thiết lập giờ yên lặng.</AppText>}
      {value.map((hour, index) => (
        <View key={index} style={styles.item}>
          {editing ? (
            <>
              <AppText variant="bodySmall" weight="600">Tên khung giờ</AppText>
              <AppInput accessibilityLabel={`Tên khung giờ ${index + 1}`} value={hour.name}
                onChangeText={name => change(index, { name })} editable={!disabled} maxLength={80}/>
              <AppText variant="bodySmall" weight="600">Giờ bắt đầu</AppText>
              <ReminderTimePicker value={hour.start_time} onChange={start_time => change(index, { start_time })}
                disabled={disabled} accessibilityLabel={`Giờ bắt đầu khung ${index + 1}`}/>
              <AppText variant="bodySmall" weight="600">Giờ kết thúc</AppText>
              <ReminderTimePicker value={hour.end_time} onChange={end_time => change(index, { end_time })}
                disabled={disabled} accessibilityLabel={`Giờ kết thúc khung ${index + 1}`}/>
              {hour.start_time === hour.end_time && <AppText color={COLORS.danger} variant="bodySmall">Giờ bắt đầu và kết thúc phải khác nhau.</AppText>}
              <View style={styles.row}>
                <AppText weight="600">Bật khung giờ</AppText>
                <Switch accessibilityLabel={`Bật giờ yên lặng ${index + 1}`} value={hour.enabled}
                  onValueChange={enabled => change(index, { enabled })} disabled={disabled}/>
              </View>
              <AppButton title="Xóa khung giờ" variant="outline" disabled={disabled}
                onPress={() => onChange(value.filter((_, i) => i !== index))}/>
            </>
          ) : (
            <>
              <AppText weight="600">{hour.name}</AppText>
              <AppText>{hour.start_time} – {hour.end_time}{hour.start_time > hour.end_time ? ' (qua nửa đêm)' : ''}</AppText>
              <AppText variant="bodySmall" color={COLORS.textSecondary}>{hour.enabled ? 'Đang bật' : 'Đã tắt'}</AppText>
            </>
          )}
        </View>
      ))}
      {editing && <AppButton title="Thêm giờ yên lặng" variant="outline" disabled={disabled}
        onPress={() => onChange([...value, { name: 'Giờ yên lặng', start_time: '12:00', end_time: '13:00', enabled: true }])}/>}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm },
  item: { gap: SPACING.sm, padding: SPACING.md, borderRadius: RADIUS.lg, backgroundColor: COLORS.surface },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
});
