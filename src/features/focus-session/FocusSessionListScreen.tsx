import type { ReactNode } from 'react';
import { useRef, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { AppButton, AppCard, AppInput, AppText } from '../../components';
import { COLORS, SPACING } from '../../theme';
import { useAuth } from '../auth/hooks/useAuth';
import { useFocusDay } from './useFocusDay';
import { durationLabel } from './focusSessionSchema';
import { focusSessionRepo, type FocusSessionRow } from './focusSessionRepo';

export function FocusSessionListScreen({ header }: { header?: ReactNode } = {}) {
  const { user } = useAuth();
  return user ? <FocusJournal key={user.id} userId={user.id} header={header}/> : <View>{header}<AppText>Đăng nhập để xem lịch sử tập trung.</AppText></View>;
}

function FocusJournal({ userId, header }: { userId: string; header?: ReactNode }) {
  const [offset, setOffset] = useState(0);
  const { data, loading, error, reload } = useFocusDay(userId, offset);
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState<FocusSessionRow | null>(null);
  const [message, setMessage] = useState('');
  const deleteBusy = useRef(false);
  function remove(item: FocusSessionRow) {
    Alert.alert('Xóa phiên tập trung?', 'Nhật ký vận động của các lượt nghỉ vẫn được giữ nguyên.', [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Xóa', style: 'destructive', onPress: async () => {
        if (deleteBusy.current) return;
        deleteBusy.current = true; setDeleting(true); setMessage('');
        try { await focusSessionRepo.remove(item.id); reload(); }
        catch { setMessage('Không xóa được phiên tập trung.'); }
        finally { deleteBusy.current = false; setDeleting(false); }
      } },
    ]);
  }
  const format = (time: string, zone?: string) => new Date(time).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', ...(zone ? { timeZone: zone } : {}) });
  return <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: SPACING.md, paddingBottom: SPACING.xxxl }}>
    {header}
    <AppText variant="subtitle" weight="bold">Lịch sử phiên tập trung</AppText>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm }}>
      <AppButton title="Ngày trước" variant="outline" disabled={deleting || !!editing} onPress={() => setOffset(n => n - 1)}/>
      <AppButton title="Ngày sau" variant="outline" disabled={offset === 0 || deleting || !!editing} onPress={() => setOffset(n => Math.min(0, n + 1))}/>
      <AppButton title="Hôm nay" variant="outline" disabled={offset === 0 || deleting || !!editing} onPress={() => setOffset(0)}/>
    </View>
    {loading && <AppText>Đang tải lịch sử tập trung…</AppText>}
    {!!error && <><AppText color={COLORS.danger}>{error}</AppText><AppButton title="Tải lại lịch sử tập trung" onPress={reload}/></>}
    {!!message && <AppText color={COLORS.danger}>{message}</AppText>}
    {data && <>
      <AppCard tone="plain"><AppText weight="bold">{data.dateKey} · {durationLabel(data.workSeconds)} tập trung</AppText></AppCard>
      {!data.items.length && <AppText>Chưa có phiên tập trung đã hoàn thành trong ngày này.</AppText>}
      {data.items.map(item => <AppCard key={item.id} tone="plain" style={{ gap: SPACING.sm }}>
        <AppText weight="bold" color={COLORS.primary}>{durationLabel(item.work_duration_seconds)} tập trung</AppText>
        <AppText>{format(item.started_at, data.zone)} – {format(item.ended_at, data.zone)}</AppText>
        <AppText color={COLORS.textSecondary}>Nghỉ: {durationLabel(item.break_duration_seconds)} · {item.break_count} lượt</AppText>
        <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
          <AppButton title="Sửa" variant="outline" disabled={deleting || !!editing} onPress={() => setEditing(item)} style={{ flex: 1 }}/>
          <AppButton title="Xóa" variant="softDanger" disabled={deleting || !!editing} onPress={() => remove(item)} style={{ flex: 1 }}/>
        </View>
      </AppCard>)}
    </>}
    {editing && <FocusSessionEditor key={editing.id} session={editing} zone={data?.zone} disabled={deleting}
      onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }}/>
    }
  </ScrollView>;
}

function FocusSessionEditor({ session, zone, disabled, onCancel, onSaved }: {
  session: FocusSessionRow;
  zone?: string;
  disabled: boolean;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [work, setWork] = useState(String(session.work_duration_seconds));
  const [breakTime, setBreakTime] = useState(String(session.break_duration_seconds));
  const [breakCount, setBreakCount] = useState(String(session.break_count));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const elapsedSeconds = Math.max(0, Math.floor((Date.parse(session.ended_at) - Date.parse(session.started_at)) / 1000));

  async function save() {
    if (busy.current) return;
    const values = [work, breakTime, breakCount].map(value => value.trim() === '' ? NaN : Number(value));
    if (values.some(value => !Number.isSafeInteger(value) || value < 0)) {
      setError('Nhập số giây và số lượt nghỉ là số nguyên không âm.');
      return;
    }
    busy.current = true; setSaving(true); setError('');
    try {
      await focusSessionRepo.update(session.id, {
        work_duration_seconds: values[0],
        break_duration_seconds: values[1],
        break_count: values[2],
      }, elapsedSeconds);
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không lưu được phiên tập trung.');
    } finally { busy.current = false; setSaving(false); }
  }

  return <AppCard tone="mint" style={{ gap: SPACING.sm }}>
    <AppText variant="subtitle" weight="bold">Sửa phiên tập trung</AppText>
    <AppText variant="bodySmall" color={COLORS.textSecondary}>
      Thời gian phiên: {new Date(session.started_at).toLocaleString('vi-VN', { ...(zone ? { timeZone: zone } : {}) })} – {new Date(session.ended_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', ...(zone ? { timeZone: zone } : {}) })}
    </AppText>
    <AppText weight="600">Tổng thời gian tập trung (giây)</AppText>
    <AppInput value={work} onChangeText={setWork} keyboardType="number-pad" accessibilityLabel="Tổng thời gian tập trung, giây" editable={!saving && !disabled}/>
    <AppText weight="600">Tổng thời gian nghỉ (giây)</AppText>
    <AppInput value={breakTime} onChangeText={setBreakTime} keyboardType="number-pad" accessibilityLabel="Tổng thời gian nghỉ, giây" editable={!saving && !disabled}/>
    <AppText weight="600">Số lượt nghỉ</AppText>
    <AppInput value={breakCount} onChangeText={setBreakCount} keyboardType="number-pad" accessibilityLabel="Số lượt nghỉ" editable={!saving && !disabled}/>
    {!!error && <AppText color={COLORS.danger} accessibilityRole="alert">{error}</AppText>}
    <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
      <AppButton title="Lưu sửa" loading={saving} disabled={disabled} onPress={() => void save()} style={{ flex: 1 }}/>
      <AppButton title="Hủy" variant="outline" disabled={saving || disabled} onPress={onCancel} style={{ flex: 1 }}/>
    </View>
  </AppCard>;
}
