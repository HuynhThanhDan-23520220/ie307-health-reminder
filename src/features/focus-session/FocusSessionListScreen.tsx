import type { ReactNode } from 'react';
import { useRef, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { AppButton, AppCard, AppText } from '../../components';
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
      <AppButton title="Ngày trước" variant="outline" disabled={deleting} onPress={() => setOffset(n => n - 1)}/>
      <AppButton title="Ngày sau" variant="outline" disabled={offset === 0 || deleting} onPress={() => setOffset(n => Math.min(0, n + 1))}/>
      <AppButton title="Hôm nay" variant="outline" disabled={offset === 0 || deleting} onPress={() => setOffset(0)}/>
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
        <AppButton title="Xóa phiên tập trung" variant="softDanger" disabled={deleting} onPress={() => remove(item)}/>
      </AppCard>)}
    </>}
  </ScrollView>;
}
