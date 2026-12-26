import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Target from 'lucide-react-native/icons/target';
import Footprints from 'lucide-react-native/icons/footprints';
import Droplets from 'lucide-react-native/icons/droplets';
import { AppButton, AppCard, AppInput, AppText } from '../../components';
import { COLORS, SPACING } from '../../theme';
import { goalsFormSchema, toGoalsForm, type GoalsFormValues } from './goalsSchema';
import { GoalConflictError, readGoals, saveGoals, type Goal } from './goals.service';
import { ProfileEditingContext } from '../profile/profile-editing-context';


export function GoalsCard({ userId }: { userId: string }) {
  // undefined = chưa tải được; null = đã tải và chưa có bản ghi.
  const [goal, setGoal] = useState<Goal | null | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const reportEditing = useContext(ProfileEditingContext);
  const mounted = useRef(false);
  const pending = useRef(false);
  const { control, reset, handleSubmit } = useForm<GoalsFormValues>({
    resolver: zodResolver(goalsFormSchema),
    defaultValues: toGoalsForm(null),
  });

  const load = useCallback(async () => {
    if (pending.current) return;
    pending.current = true;
    try {
      const result = await readGoals(userId);
      if (!mounted.current) return;
      setError('');
      setMessage('');
      setGoal(result);
      reset(toGoalsForm(result));
      setEditing(false);
    } catch {
      if (mounted.current) setError('Không tải được mục tiêu. Kiểm tra kết nối và cấu hình database rồi thử lại.');
    } finally {
      pending.current = false;
      if (mounted.current) setLoading(false);
    }
  }, [userId, reset]);

  const discardEdit = useCallback(() => {
      if (goal) reset(toGoalsForm(goal));
      setEditing(false);
      setError('');
      setMessage('');
    }, [goal, reset]);
  
  useEffect(() => {
    reportEditing(editing, discardEdit);
    return () => reportEditing(false);
  }, [discardEdit, editing, reportEditing]);

  useEffect(() => {
    mounted.current = true;
    const timer = setTimeout(() => { void load(); }, 0);
    return () => { mounted.current = false; clearTimeout(timer); };
  }, [load]);

  async function save(values: GoalsFormValues) {
    if (pending.current || goal === undefined) return;
    pending.current = true;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const result = await saveGoals(userId, values, goal !== null);
      if (!mounted.current) return;
      setGoal(result);
      reset(toGoalsForm(result));
      setEditing(false);
      setMessage('Đã lưu mục tiêu thành công.');
    } catch (saveError) {
      if (mounted.current) setError(saveError instanceof GoalConflictError ? saveError.message : 'Không lưu được mục tiêu. Vui lòng thử lại.');
    } finally {
      pending.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  return (
    <AppCard tone="mint" style={styles.section}>
      <View style={styles.heading}>
        <Target size={22} color={COLORS.primary} accessible={false} />
        <AppText variant="subtitle" weight="bold" accessibilityRole="header" style={styles.headingText}>Mục tiêu hằng ngày</AppText>
      </View>
      {loading && <AppText accessibilityLiveRegion="polite">Đang tải mục tiêu…</AppText>}
      {!loading && goal !== undefined && (
        <>
          {renderField('daily_target_minutes', 'Mục tiêu vận động (phút/ngày)', 'phút/ngày', Footprints)}
          {renderField('daily_water_target_ml', 'Mục tiêu nước uống (ml/ngày)', 'ml/ngày', Droplets)}
          {editing && <AppText variant="bodySmall" color={COLORS.textSecondary}>Tự đặt mục tiêu phù hợp với bạn. Để trống nếu chưa muốn đặt hoặc muốn bỏ mục tiêu.</AppText>}
        </>
      )}
      {!!message && <AppText color={COLORS.primary} accessibilityLiveRegion="polite">{message}</AppText>}
      {!!error && <AppText color={COLORS.danger} accessibilityLiveRegion="polite">{error}</AppText>}
      {!loading && !editing && (
        <>
          {goal !== undefined && <AppButton title={goal ? 'Chỉnh sửa mục tiêu' : 'Thiết lập mục tiêu'} onPress={() => {
            reset(toGoalsForm(goal)); setEditing(true); setMessage(''); setError('');
          }} />}
          <AppButton title="Tải lại mục tiêu" variant="outline" onPress={() => {
            setLoading(true); setError(''); setMessage(''); void load();
          }} />
        </>
      )}
      {editing && (
        <>
          <AppButton title="Lưu mục tiêu" loading={saving} disabled={saving} debounceMs={0} onPress={() => { void handleSubmit(save)(); }} />
          <AppButton title="Hủy sửa mục tiêu" variant="outline" disabled={saving} onPress={discardEdit}/>
        </>
      )}
    </AppCard>
  );

  function renderField(name: keyof GoalsFormValues, label: string, unit: string, Icon: typeof Footprints) {
    const value = goal?.[name];
    return (
      <View style={styles.section}>
        <View style={styles.heading}>
          <Icon size={20} color={name === 'daily_water_target_ml' ? COLORS.textSecondary : COLORS.primary} accessible={false} />
          <AppText variant="bodySmall" weight="600" color={COLORS.textSecondary} style={styles.headingText}>{label}</AppText>
        </View>
        {editing ? (
          <Controller control={control} name={name} render={({ field, fieldState }) => (
            <>
              <AppInput accessibilityLabel={label} placeholder="Chưa thiết lập" value={field.value}
                onChangeText={field.onChange} onBlur={field.onBlur} keyboardType="number-pad" editable={!saving} />
              {fieldState.error?.message && <AppText color={COLORS.danger} variant="bodySmall">{fieldState.error.message}</AppText>}
            </>
          )} />
        ) : <AppText selectable weight="600">{value == null ? 'Chưa thiết lập' : `${value.toLocaleString('vi-VN')} ${unit}`}</AppText>}
      </View>
    );
  }
}

const styles = StyleSheet.create({
  section: { gap: SPACING.md },
  heading: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  headingText: { flexShrink: 1 },
});
