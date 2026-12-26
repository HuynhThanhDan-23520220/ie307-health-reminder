import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Controller, useForm, type FieldErrors } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AppButton, AppCard, AppInput, AppText } from '../../components';
import { COLORS, SPACING } from '../../theme';
import { profileFormSchema, type ProfileFormValues } from './profileSchema';
import { QuietHoursSection } from './QuietHoursSection';
import { listReminders } from '../reminders/services/reminder-api';
import { assertWeeklyCapacity } from '../reminders/reminder-schema';
import { invalidateReminderSync } from '../reminders/services/reminder-scheduler';
import { syncRemindersFromServer } from '../reminders/services/reminder-sync';
import { readProfile, toProfileForm, updateProfile, type Profile } from './profile.service';
import { ProfileEditingContext } from './profile-editing-context';

const fields: { name: keyof Omit<ProfileFormValues, 'quiet_hours'>; label: string; placeholder?: string; numeric?: boolean }[] = [
  { name: 'display_name', label: 'Tên hiển thị', placeholder: 'Tên của bạn' },
  { name: 'birth_date', label: 'Ngày sinh', placeholder: 'YYYY-MM-DD' },
  { name: 'time_zone', label: 'Múi giờ', placeholder: 'Asia/Ho_Chi_Minh' },
  { name: 'focus_duration_minutes', label: 'Thời gian tập trung (phút)', numeric: true },
  { name: 'break_duration_minutes', label: 'Thời gian nghỉ (phút)', numeric: true },
  { name: 'snooze_minutes', label: 'Thời gian hoãn (phút)', numeric: true },
];

function profileErrorMessage(error: unknown): string {
  const detail = error as { code?: string; message?: string };
  if (detail?.code === '42501') return 'Không có quyền cập nhật hồ sơ. Cần kiểm tra quyền UPDATE cho cột quiet_hours và policy profiles trên Supabase.';
  if (detail?.code === '23514') return 'Dữ liệu không thỏa ràng buộc của hồ sơ trên Supabase. Kiểm tra giờ yên lặng và các khoảng thời gian.';
  if (detail?.code === 'PGRST204' || detail?.code === '42703') return 'Cấu trúc profiles chưa khớp ứng dụng. Kiểm tra cột quiet_hours trên Supabase.';
  return 'Không lưu được hồ sơ. Kiểm tra kết nối rồi thử lại.';
}

export function ProfileCard({ userId }: { userId: string }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const reportEditing = useContext(ProfileEditingContext);
  const mounted = useRef(false);
  const busy = useRef(false);
  const { control, handleSubmit, reset, formState } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: { display_name: '', birth_date: '', time_zone: '', focus_duration_minutes: '', break_duration_minutes: '', snooze_minutes: '', quiet_hours: [] },
  });

  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const result = await readProfile(userId);
      if (!mounted.current) return;
      setError('');
      setMessage('');
      setProfile(result.profile);
      reset(toProfileForm(result.profile));
      if (!result.cacheSaved) setError('Đã đọc hồ sơ nhưng chưa đồng bộ được tùy chọn trên thiết bị.');
    } catch {
      if (mounted.current) setError('Không đọc được hồ sơ. Kiểm tra kết nối và cấu hình database rồi thử lại.');
    } finally {
      busy.current = false;
      if (mounted.current) setLoading(false);
    }
  }, [userId, reset]);

  const discardEdit = useCallback(() => {
    if (profile) reset(toProfileForm(profile));
    setEditing(false);
    setError('');
    setMessage('');
  }, [profile, reset]);

  useEffect(() => {
    reportEditing(editing, discardEdit);
    return () => reportEditing(false);
  }, [discardEdit, editing, reportEditing]);

  useEffect(() => {
    mounted.current = true;
    const timer = setTimeout(() => { void load(); }, 0);
    return () => { mounted.current = false; clearTimeout(timer); };
  }, [load]);

  async function save(values: ProfileFormValues) {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const quietChanged = JSON.stringify(values.quiet_hours) !== JSON.stringify(profile?.quiet_hours ?? []);
      if (quietChanged) {
        try {
          assertWeeklyCapacity(await listReminders(), values.quiet_hours);
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Không kiểm tra được giới hạn lịch nhắc.');
          return;
        }
      }
      const result = await updateProfile(userId, values);
      if (quietChanged) invalidateReminderSync();
      if (!mounted.current) return;
      setProfile(result.profile);
      reset(toProfileForm(result.profile));
      setEditing(false);
      setMessage('Đã lưu hồ sơ thành công.');
      if (quietChanged && result.cacheSaved && Platform.OS !== 'web') {
        try {
          const synced = await syncRemindersFromServer(userId);
          if (synced.error) throw synced.error;
        } catch {
          if (mounted.current) setError('Đã lưu giờ yên lặng, nhưng chưa đồng bộ được lịch nhắc trên thiết bị. Hãy mở lại Lịch nhắc để thử lại.');
        }
      }
      if (!result.cacheSaved) setError('Hồ sơ đã lưu trên máy chủ, nhưng chưa đồng bộ được tùy chọn trên thiết bị.');
    } catch (saveError) {
      if (mounted.current) setError(profileErrorMessage(saveError));
    } finally {
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  function invalidForm(errors: FieldErrors<ProfileFormValues>) {
    setMessage('');
    const field = fields.find(item => errors[item.name]);
    if (field) {
      setError(field.label + ': ' + (errors[field.name]?.message ?? 'Giá trị không hợp lệ.'));
    } else {
      setError('Kiểm tra giờ yên lặng: tên không được trống, giờ bắt đầu và kết thúc phải khác nhau.');
    }
  }

  const shownValue = (name: keyof Omit<ProfileFormValues, 'quiet_hours'>) => {
    if (!profile) return '';
    const value = profile[name];
    return typeof value === 'number' ? `${value} phút` : value || 'Chưa thiết lập';
  };

  return (
    <>
      <AppCard style={styles.section}>
        <AppText variant="subtitle" weight="bold" accessibilityRole="header">Thông tin cá nhân</AppText>
        {loading && <AppText accessibilityLiveRegion="polite">Đang đọc hồ sơ…</AppText>}
        {!loading && profile && fields.slice(0, 3).map(field => renderField(field))}
      </AppCard>
      {!loading && profile && (
        <AppCard tone="mint" style={styles.section}>
          <AppText variant="subtitle" weight="bold" accessibilityRole="header">Tùy chọn nhắc nhở</AppText>
          {fields.slice(3).map(field => renderField(field))}
          <Controller control={control} name="quiet_hours" render={({ field }) => (
            <QuietHoursSection value={field.value} editing={editing} disabled={saving} onChange={field.onChange}/>
          )}/>
          {formState.errors.quiet_hours && <AppText color={COLORS.danger} variant="bodySmall">Kiểm tra tên và giờ bắt đầu/kết thúc của các khung giờ yên lặng.</AppText>}
          <AppText variant="bodySmall" color={COLORS.textSecondary}>Cấu hình dùng cho phiên tập trung, thời gian nghỉ và lời nhắc.</AppText>
        </AppCard>
      )}
      {!!message && <AppText color={COLORS.primary} accessibilityLiveRegion="polite">{message}</AppText>}
      {!!error && <AppText color={COLORS.danger} accessibilityLiveRegion="polite">{error}</AppText>}
      {!loading && !editing && (
        <View style={styles.actions}>
          {profile && <AppButton title="Chỉnh sửa hồ sơ" onPress={() => { reset(toProfileForm(profile)); setEditing(true); setError(''); setMessage(''); }} />}
          <AppButton title={profile ? 'Tải lại hồ sơ' : 'Đọc hồ sơ'} variant="outline" onPress={() => {
            setLoading(true); setError(''); setMessage(''); void load();
          }} />
        </View>
      )}
      {editing && (
        <View style={styles.section}>
          <AppButton title="Lưu hồ sơ" loading={saving} disabled={saving} debounceMs={0} onPress={() => { void handleSubmit(save, invalidForm)(); }} />
          <AppButton title="Hủy chỉnh sửa" variant="outline" disabled={saving} onPress={discardEdit} />
        </View>
      )}
    </>
  );

  function renderField(field: typeof fields[number]) {
    return (
      <View key={field.name} style={styles.field}>
        <AppText variant="bodySmall" weight="600" color={COLORS.textSecondary}>{field.label}</AppText>
        {editing ? (
          <Controller control={control} name={field.name} render={({ field: input, fieldState }) => (
            <>
              <AppInput accessibilityLabel={field.label} placeholder={field.placeholder}
                value={input.value} onChangeText={input.onChange} onBlur={input.onBlur}
                keyboardType={field.numeric ? 'number-pad' : 'default'}
                autoCapitalize={field.name === 'display_name' ? 'words' : 'none'}
                autoCorrect={false} editable={!saving} />
              {fieldState.error?.message && <AppText color={COLORS.danger} variant="bodySmall">{fieldState.error.message}</AppText>}
            </>
          )} />
        ) : <AppText weight="600" selectable>{shownValue(field.name)}</AppText>}
      </View>
    );
  }
}

const styles = StyleSheet.create({
  section: { gap: SPACING.md },
  field: { gap: SPACING.xs },
  actions: { gap: SPACING.sm },
});
