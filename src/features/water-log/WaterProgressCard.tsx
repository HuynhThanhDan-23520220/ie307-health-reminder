import { View } from 'react-native';
import Droplets from 'lucide-react-native/icons/droplets';
import { AppButton, AppCard, AppText } from '../../components';
import { COLORS, RADIUS, SPACING } from '../../theme';
import { useWaterDay } from './useWaterDay';

export function WaterProgressCard({ userId, onGoal, onOpenJournal }: { userId: string; onGoal: () => void; onOpenJournal: () => void }) {
  const { data, loading, error, reload } = useWaterDay(userId);
  const percentage = data?.target ? Math.round(data.total / data.target * 100) : null;
  return <AppCard tone="plain" style={{ gap: SPACING.sm }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm }}><Droplets color={COLORS.hydration} size={24} accessible={false}/><AppText variant="subtitle" weight="bold">Nước uống hôm nay</AppText></View>
    {loading && <AppText>Đang tải nước uống…</AppText>}
    {error !== '' && <><AppText color={COLORS.danger}>{error}</AppText><AppButton title="Tải lại nước uống" variant="outline" onPress={reload}/></>}
    {data && <>
      <AppText variant="heading" weight="bold" color={COLORS.hydration}>{data.total} / {data.target ?? '—'} ml</AppText>
      {percentage !== null ? <>
        <View accessibilityRole="progressbar" accessibilityLabel="Tiến độ uống nước" accessibilityValue={{ min: 0, max: 100, now: Math.min(percentage, 100) }} style={{ height: 12, backgroundColor: COLORS.surfaceMuted, borderRadius: RADIUS.full, overflow: 'hidden' }}>
          <View style={{ height: 12, width: `${Math.min(percentage, 100)}%`, backgroundColor: COLORS.hydration }}/>
        </View>
        <AppText color={COLORS.textSecondary}>{percentage}% mục tiêu nước · {data.items.length} lần ghi</AppText>
      </> : <AppButton title="Đặt mục tiêu nước uống" variant="outline" onPress={onGoal}/>}
    </>}
    <AppButton title="Mở nhật ký nước uống" variant="outline" onPress={onOpenJournal}/>
  </AppCard>;
}
