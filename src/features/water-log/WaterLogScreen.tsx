import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, Image, ScrollView, View } from 'react-native';
import Droplet from 'lucide-react-native/icons/droplet';
import { AppButton, AppCard, AppInput, AppText, HistoryDateNavigation } from '../../components';
import { COLORS, RADIUS, SPACING, useAppTheme } from '../../theme';
import { useAuth } from '../auth/hooks/useAuth';
import { saveWaterTarget } from '../goals/goals.service';
import { useWaterDay } from './useWaterDay';
import { WaterForm } from './WaterForm';
import { waterRepo, type WaterLog } from './waterRepo';
import Trash2 from 'lucide-react-native/icons/trash-2';
import { Meadow } from '@/components/common/Meadow';
import Clock from 'lucide-react-native/icons/clock';

export function WaterLogScreen({ header, historyOnly = false, onFormDirtyChange }: { header?: ReactNode; historyOnly?: boolean; onFormDirtyChange?: (kind: 'entry' | 'target', dirty: boolean) => void } = {}) {
  const { user } = useAuth();
  return user
    ? <WaterJournal key={`${user.id}-${historyOnly ? 'history' : 'entry'}`} userId={user.id} header={header} historyOnly={historyOnly} onFormDirtyChange={onFormDirtyChange}/>
    : <View>{header}<AppText>Đăng nhập để ghi nước uống.</AppText></View>;
}

function WaterJournal({ userId, header, historyOnly, onFormDirtyChange }: { userId: string; header?: ReactNode; historyOnly: boolean; onFormDirtyChange?: (kind: 'entry' | 'target', dirty: boolean) => void }) {
  const { responsive } = useAppTheme();
  const [offset, setOffset] = useState(0);
  const { data, loading, error, reload } = useWaterDay(userId, offset);
  const [message, setMessage] = useState('');
  const [goalMessage, setGoalMessage] = useState('');
  const [targetDraft, setTargetDraft] = useState('');
  const [editingTarget, setEditingTarget] = useState(false);
  const [savingTarget, setSavingTarget] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const deleteBusy = useRef(false);
  const goalBusy = useRef(false);
  const visibleItems = data?.items.filter(item => !deletedIds.includes(item.id)) ?? [];
  const visibleTotal = visibleItems.reduce((sum, item) => sum + item.amount_ml, 0);

  

  async function saveTarget() {
    if (goalBusy.current) return;
    const raw = targetDraft.trim();
    const target = raw === '' ? null : Number(raw);
    if (target !== null && (!Number.isSafeInteger(target) || target < 1 || target > 2147483647)) {
      setGoalMessage('Nhập mục tiêu là số ml nguyên dương hợp lệ.');
      return;
    }
    goalBusy.current = true; setSavingTarget(true); setGoalMessage('');
    try {
      await saveWaterTarget(userId, target);
      setEditingTarget(false);
      onFormDirtyChange?.('target', false);
      setGoalMessage('Đã lưu mục tiêu nước uống.');
      reload();
    } catch {
      setGoalMessage('Không lưu được mục tiêu nước uống. Hãy thử lại.');
    } finally { goalBusy.current = false; setSavingTarget(false); }
  }

  function remove(item: WaterLog) {
    Alert.alert('Xóa bản ghi nước uống?', `${item.amount_ml} ml`, [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Xóa', style: 'destructive', onPress: async () => {
        if (deleteBusy.current) return;
        deleteBusy.current = true; setDeleting(true); setMessage('');
        try { await waterRepo.remove(item.id); setDeletedIds(ids => [...ids, item.id]); }
        catch { setMessage('Không xóa được bản ghi nước uống.'); }
        finally { deleteBusy.current = false; setDeleting(false); }
      } },
    ]);
  }

  return <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: SPACING.md, paddingBottom: SPACING.xxxl }}>
    {header}
    {data && !historyOnly && <AppCard tone="plain" style={{ gap: SPACING.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, flex: 1 }}>
          <Droplet color={COLORS.hydration} size={24} accessible={false}/>
          <AppText variant="subtitle" weight="bold" color={COLORS.hydration}>{offset === 0 ? 'Nước uống hôm nay' : 'Nước uống trong ngày'}</AppText>
        </View>
        <View style={{ borderRadius: RADIUS.full, backgroundColor: COLORS.hydrationLight, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs }}>
          <AppText variant="bodySmall" weight="bold" color={COLORS.hydration}>{data.target ? `${Math.round(data.total / data.target * 100)}%` : '—'}</AppText>
        </View>
      </View>
      <AppText variant="heading" weight="bold" color={COLORS.hydration}>
        {data.total} / {data.target ?? '—'} ml
      </AppText>
      <WaterProgressLine total={data.total} target={data.target}/>

      {offset === 0 && !editingTarget && <AppButton title={data.target ? 'Sửa mục tiêu ml/ngày' : 'Đặt mục tiêu ml/ngày'} variant="outline"
        disabled={savingTarget || deleting} onPress={() => { setTargetDraft(data.target?.toString() ?? ''); setEditingTarget(true); setGoalMessage(''); onFormDirtyChange?.('target', true); }}/>
      }
      {offset === 0 && editingTarget && <View style={{ gap: SPACING.sm }}>
        <AppText weight="600">Mục tiêu nước mỗi ngày (ml)</AppText>
        <AppInput value={targetDraft} onChangeText={setTargetDraft} keyboardType="number-pad" placeholder="Ví dụ: 2000"
          accessibilityLabel="Mục tiêu nước uống mỗi ngày, ml" editable={!savingTarget}/>
        <AppText variant="bodySmall" color={COLORS.textSecondary}>Để trống nếu muốn bỏ mục tiêu.</AppText>
        <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
          <AppButton title="Lưu mục tiêu" loading={savingTarget} onPress={() => void saveTarget()} style={{ flex: 1 }}/>
          <AppButton title="Hủy" variant="outline" disabled={savingTarget} onPress={() => { setEditingTarget(false); onFormDirtyChange?.('target', false); }} style={{ flex: 1 }}/>
        </View>
      </View>}
      {!!goalMessage && <AppText variant="bodySmall" color={goalMessage.startsWith('Đã lưu') ? COLORS.primary : COLORS.danger}>{goalMessage}</AppText>}

      {offset === 0 && <>
        <WaterForm compact onSaved={reload} onDirtyChange={dirty => onFormDirtyChange?.('entry', dirty)}/>
      </>}
    </AppCard>}
    {loading && <AppText>Đang tải nhật ký nước…</AppText>}
    {!!error && <><AppText color={COLORS.danger}>{error}</AppText><AppButton title="Tải lại nhật ký nước" onPress={reload}/></>}
    {!!message && <AppText color={COLORS.danger}>{message}</AppText>}
    {historyOnly && data && <AppCard tone="mint" style={{
              flexDirection: "row", alignItems: "center", gap: SPACING.md,
              overflow: "hidden",
              }}>
        <View pointerEvents="none" style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 30 }}>
                        <Meadow />
                      </View>
        <View style={{ flex: 1, gap: SPACING.xs, marginBottom: SPACING.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm }}>
            <Droplet color={COLORS.hydration} size={16} accessible={false}/>
            <AppText variant="bodySmall" weight="600" color={COLORS.hydration}>Nước uống {offset === 0 ? 'hôm nay' : `· ${data.dateKey}`}</AppText>
          </View>
          <AppText variant="heading" weight="bold" color={COLORS.hydration}>{visibleTotal} / {data.target ?? '—'} ml</AppText>
          <WaterProgressLine total={visibleTotal} target={data.target}/>
          <AppText variant="bodySmall" weight="600" color={COLORS.textSecondary}>{data.target ? `${Math.round(visibleTotal / data.target * 100)}% mục tiêu nước · ` : ''}{visibleItems.length} lần ghi</AppText>
        </View>
        <Image source={require('../../../assets/brand/icon.png')} accessible={false} style={{ width: 64, height: 64, borderRadius: RADIUS.xl }}/>
    </AppCard>}
    {historyOnly && <>
    <AppText variant="subtitle" weight="bold">Nhật ký nước uống</AppText>
    <HistoryDateNavigation
      onPrevious={() => setOffset(value => value - 1)}
      onNext={() => setOffset(value => Math.min(value + 1, 0))}
      onCurrent={() => setOffset(0)}
      previousDisabled={deleting}
      nextDisabled={offset === 0 || deleting}
      currentDisabled={offset === 0 || deleting}
    />
    {data && <>
      {!visibleItems.length && <AppText>Chưa ghi nước uống trong ngày này.</AppText>}
      {visibleItems.map(item => <AppCard key={item.id} tone="plain" style={{ gap: SPACING.sm }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACING.sm }}>
              <View style={{
                flexDirection: "row", alignItems: "center", gap: SPACING.xs,
                backgroundColor: COLORS.warningLight, borderRadius: RADIUS.full,
                paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs,
              }}>
                <Clock size={16} color={COLORS.warning} accessible={false} />
                <AppText variant="bodySmall" weight="600" color={COLORS.warning}>
                {new Date(item.occurred_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', ...(data.zone ? { timeZone: data.zone } : {}) })}
                </AppText>
              </View>
              <AppText variant="title" weight="bold">{item.amount_ml} ml</AppText>
            </View>
        <AppText color={COLORS.textSecondary}>Nguồn: {item.source === 'notification' ? 'Thông báo' : 'Ghi thủ công'}</AppText>
        <AppButton title="Xóa" icon={responsive.useTwoColumnRow ? Trash2 : undefined} variant="softDanger" disabled={deleting} onPress={() => remove(item)} style={{ paddingHorizontal: SPACING.xs, minHeight: 48 }}/>
      </AppCard>)}
    </>}
    </>}
  </ScrollView>;
}

function WaterProgressLine({ total, target }: { total: number; target: number | null }) {
  const percentage = target ? Math.max(0, Math.min(100, total / target * 100)) : 0;
  const [width] = useState(() => new Animated.Value(0));  
  useEffect(() => {
    const animation = Animated.timing(width, { toValue: percentage, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    animation.start();
    return () => animation.stop();
  }, [percentage, width]);
  const animatedWidth = width.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] });
  return <View accessibilityRole="progressbar" accessibilityLabel="Tiến độ uống nước"
    accessibilityValue={{ min: 0, max: 100, now: Math.round(percentage) }}
    style={{ height: 5, backgroundColor: COLORS.divider, borderRadius: RADIUS.full, overflow: 'hidden' }}>
    <Animated.View style={{ height: 5, width: animatedWidth, backgroundColor: COLORS.hydration }}/>
  </View>;
}
