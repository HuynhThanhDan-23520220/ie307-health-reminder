import type { ReactNode } from 'react';
import { useRef, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { AppButton, AppCard, AppText } from '../../components';
import { COLORS, SPACING } from '../../theme';
import { useAuth } from '../auth/hooks/useAuth';
import { useWaterDay } from './useWaterDay';
import { WaterForm } from './WaterForm';
import { waterRepo, type WaterLog } from './waterRepo';

export function WaterLogScreen({ header }: { header?: ReactNode } = {}) {
  const { user } = useAuth();
  return user ? <WaterJournal key={user.id} userId={user.id} header={header}/> : <View>{header}<AppText>Đăng nhập để ghi nước uống.</AppText></View>;
}

function WaterJournal({ userId, header }: { userId: string; header?: ReactNode }) {
  const [offset, setOffset] = useState(0);
  const { data, loading, error, reload } = useWaterDay(userId, offset);
  const [editing, setEditing] = useState<WaterLog | null>(null);
  const [message, setMessage] = useState('');
  const [deleting, setDeleting] = useState(false);
  const deleteBusy = useRef(false);
  function remove(item: WaterLog) {
    Alert.alert('Xóa bản ghi nước uống?', `${item.amount_ml} ml`, [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Xóa', style: 'destructive', onPress: async () => {
        if (deleteBusy.current) return;
        deleteBusy.current = true; setDeleting(true); setMessage('');
        try { await waterRepo.remove(item.id); reload(); }
        catch { setMessage('Không xóa được bản ghi nước uống.'); }
        finally { deleteBusy.current = false; setDeleting(false); }
      } },
    ]);
  }
  return <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: SPACING.md, paddingBottom: SPACING.xxxl }}>
    {header}
    <AppCard tone="plain" style={{ gap: SPACING.md }}>
      <AppText variant="subtitle" weight="bold">{editing ? 'Sửa nước uống' : 'Ghi nước uống'}</AppText>
      <WaterForm key={editing?.id ?? 'add'} item={editing ?? undefined} onSaved={() => { setEditing(null); reload(); }} onCancel={editing ? () => setEditing(null) : undefined}/>
    </AppCard>
    <AppText variant="subtitle" weight="bold">Nhật ký nước uống</AppText>
    <View style={{ flexDirection: 'row', gap: SPACING.sm, flexWrap: 'wrap' }}>
      <AppButton title="Ngày trước" variant="outline" disabled={!!editing || deleting} onPress={() => setOffset(value => value - 1)}/>
      <AppButton title="Ngày sau" variant="outline" disabled={offset === 0 || !!editing || deleting} onPress={() => setOffset(value => Math.min(value + 1, 0))}/>
      <AppButton title="Hôm nay" variant="outline" disabled={offset === 0 || !!editing || deleting} onPress={() => setOffset(0)}/>
    </View>
    {loading && <AppText>Đang tải nhật ký nước…</AppText>}
    {!!error && <><AppText color={COLORS.danger}>{error}</AppText><AppButton title="Tải lại nhật ký nước" onPress={reload}/></>}
    {!!message && <AppText color={COLORS.danger}>{message}</AppText>}
    {data && <>
      <AppCard tone="plain"><AppText weight="bold">{data.dateKey} · Tổng: {data.total} ml</AppText></AppCard>
      {!data.items.length && <AppText>Chưa ghi nước uống trong ngày này.</AppText>}
      {data.items.map(item => <AppCard key={item.id} tone="plain" style={{ gap: SPACING.sm }}>
        <AppText weight="bold" color={COLORS.hydration}>{item.amount_ml} ml</AppText>
        <AppText>{new Date(item.occurred_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', ...(data.zone ? { timeZone: data.zone } : {}) })}</AppText>
        <AppText color={COLORS.textSecondary}>Nguồn: {item.source === 'notification' ? 'Thông báo' : 'Ghi thủ công'}</AppText>
        <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
          <AppButton title="Sửa nước" variant="outline" disabled={!!editing || deleting} onPress={() => setEditing(item)}/>
          <AppButton title="Xóa nước" variant="softDanger" disabled={!!editing || deleting} onPress={() => remove(item)}/>
        </View>
      </AppCard>)}
    </>}
  </ScrollView>;
}
