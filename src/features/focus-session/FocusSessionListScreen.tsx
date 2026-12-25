import type { ReactNode } from 'react';
import { useMemo, useRef, useState } from 'react';
import { Alert, Image, ScrollView, View } from 'react-native';
import { AppButton, AppCard, AppInput, AppText, HistoryDateNavigation } from '../../components';
import { COLORS, RADIUS, SPACING, useAppTheme } from '../../theme';
import { useAuth } from '../auth/hooks/useAuth';
import { useFocusDay } from './useFocusDay';
import { durationLabel } from './focusSessionSchema';
import { focusSessionRepo, type FocusSessionRow } from './focusSessionRepo';
import { formatTime } from "../../utils/format";
import Clock from 'lucide-react-native/icons/clock';
import Pencil from 'lucide-react-native/icons/pencil';
import Trash2 from 'lucide-react-native/icons/trash-2';
import { Meadow } from '@/components/common/Meadow';

export function FocusSessionListScreen({ header, onEdit, updatedSession }: { header?: ReactNode; onEdit?: (session: FocusSessionRow) => void; updatedSession?: FocusSessionRow | null } = {}) {
  const { user } = useAuth();
  return user ? <FocusJournal key={user.id} userId={user.id} header={header} onEdit={onEdit} updatedSession={updatedSession}/> : <View>{header}<AppText>Đăng nhập để xem lịch sử tập trung.</AppText></View>;
}

function FocusJournal({ userId, header, onEdit, updatedSession }: { userId: string; header?: ReactNode; onEdit?: (session: FocusSessionRow) => void; updatedSession?: FocusSessionRow | null }) {
  const { responsive } = useAppTheme();
  const [offset, setOffset] = useState(0);
  const { data, loading, error, reload } = useFocusDay(userId, offset);
  const [deleting, setDeleting] = useState(false);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const deleteBusy = useRef(false);
  function remove(item: FocusSessionRow) {
    Alert.alert('Xóa phiên tập trung?', 'Nhật ký vận động của các lượt nghỉ vẫn được giữ nguyên.', [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Xóa', style: 'destructive', onPress: async () => {
        if (deleteBusy.current) return;
        deleteBusy.current = true; setDeleting(true); setMessage('');
        try { await focusSessionRepo.remove(item.id); setDeletedIds(ids => [...ids, item.id]); }
        catch { setMessage('Không xóa được phiên tập trung.'); }
        finally { deleteBusy.current = false; setDeleting(false); }
      } },
    ]);
  }
  const visibleItems = useMemo(() => (data?.items ?? []).filter(item => !deletedIds.includes(item.id)).map(item => updatedSession?.id === item.id ? updatedSession : item), [data?.items, deletedIds, updatedSession]);
  const totalSeconds = visibleItems.reduce((sum, item) => sum + item.work_duration_seconds, 0);
  return <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: SPACING.md, paddingBottom: SPACING.xxxl }}>
    {header}
    {data && <AppCard tone="mint" style={{
              flexDirection: "row", alignItems: "center", gap: SPACING.md,
              overflow: "hidden",
              }}>
        <View pointerEvents="none" style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 30 }}>
                        <Meadow />
                      </View>
        <View style={{ flex: 1, gap: SPACING.xs, marginBottom: SPACING.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm }}>
          <AppText variant="bodySmall" weight="600" color={COLORS.emerald}>{offset === 0 ? 'Tập trung hôm nay' : `Tập trung · ${data.dateKey}`}</AppText></View>
          <AppText variant="heading" weight="bold" color={COLORS.primary}>{durationLabel(totalSeconds)}</AppText>
          <AppText variant="bodySmall" weight="600" color={COLORS.textSecondary}>{visibleItems.length} phiên tập trung</AppText>
        </View>
        <Image
            source={require("../../../assets/brand/icon.png")}
            accessible={false}
            style={{ width: 72, height: 72, borderRadius: RADIUS.xl, marginBottom: SPACING.lg }}
        />
    </AppCard>}
    <AppText variant="subtitle" weight="bold">Nhật ký tập trung</AppText>
    <HistoryDateNavigation
      onPrevious={() => setOffset(n => n - 1)}
      onNext={() => setOffset(n => Math.min(0, n + 1))}
      onCurrent={() => setOffset(0)}
      previousDisabled={deleting}
      nextDisabled={offset === 0 || deleting}
      currentDisabled={offset === 0 || deleting}
    />
    {loading && <AppText>Đang tải lịch sử tập trung…</AppText>}
    {!!error && <><AppText color={COLORS.danger}>{error}</AppText><AppButton title="Tải lại lịch sử tập trung" onPress={reload}/></>}
    {!!message && <AppText color={COLORS.danger}>{message}</AppText>}
    {data && <>
      {!visibleItems.length && <AppText>Chưa có phiên tập trung đã hoàn thành trong ngày này.</AppText>}
      {visibleItems.map(item => <AppCard key={item.id} tone="plain" style={{ gap: SPACING.sm }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACING.sm }}>
              <View style={{
                flexDirection: "row", alignItems: "center", gap: SPACING.xs,
                backgroundColor: COLORS.warningLight, borderRadius: RADIUS.full,
                paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs,
              }}>
                <Clock size={16} color={COLORS.warning} accessible={false} />
                <AppText variant="bodySmall" weight="600" color={COLORS.warning}>
                  Lúc {formatTime(item.started_at)}
                </AppText>
              </View>
              <AppText variant="title" weight="bold">{durationLabel(item.work_duration_seconds)}</AppText>
            </View>
        <AppText color={COLORS.textSecondary}>Nghỉ: {durationLabel(item.break_duration_seconds)}</AppText>
        <AppText color={COLORS.textSecondary}>{item.break_count} lượt nghỉ</AppText>
        <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
          <AppButton title="Sửa" icon={responsive.useTwoColumnRow ? Pencil : undefined} variant="outline" disabled={deleting} onPress={() => onEdit?.(item)} style={{ flex: 1, paddingHorizontal: SPACING.xs, minHeight: 48 }}/>
          <AppButton title="Xóa" icon={responsive.useTwoColumnRow ? Trash2 : undefined} variant="softDanger" disabled={deleting} onPress={() => remove(item)} style={{ flex: 1, paddingHorizontal: SPACING.xs, minHeight: 48 }}/>
        </View>
      </AppCard>)}
    </>}
  </ScrollView>;
}

export function FocusSessionEditor({ session, zone, disabled = false, onCancel, onSaved, header }: {
  session: FocusSessionRow;
  zone?: string;
  disabled?: boolean;
  onCancel: () => void;
  onSaved: (updated: Pick<FocusSessionRow, 'work_duration_seconds' | 'break_duration_seconds' | 'break_count'>) => void;
  header?: ReactNode;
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
      onSaved({ work_duration_seconds: values[0], break_duration_seconds: values[1], break_count: values[2] });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không lưu được phiên tập trung.');
    } finally { busy.current = false; setSaving(false); }
  }

  return <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: SPACING.md, paddingBottom: SPACING.xxxl }}>
    {header}
    <AppCard tone="mint" style={{ gap: SPACING.sm }}>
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
    </AppCard>
  </ScrollView>;
}
