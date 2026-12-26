import { View } from 'react-native';
import Droplets from 'lucide-react-native/icons/droplets';
import { AppButton, AppCard, AppText } from '../../components';
import { COLORS, RADIUS, SPACING } from '../../theme';
import { useWaterDay } from './useWaterDay';

export function WaterProgressCard({ userId, onGoal, onOpenJournal }: { userId: string; onGoal: () => void; onOpenJournal: () => void }) {
  const { data, loading, error, reload } = useWaterDay(userId);
  const percentage = data?.target ? Math.floor(data.total * 100 / data.target) : null;
  return <AppCard tone="sky" style={{ gap: SPACING.sm, marginBottom: 0 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm }}>
      <Droplets color={COLORS.hydration} size={24} accessible={false}/>
      <AppText variant="subtitle" weight="bold">Nước uống hôm nay
      </AppText>
    </View>
    {loading && <AppText>Đang tải nước uống…</AppText>}
    {error !== '' && <><AppText color={COLORS.danger}>{error}</AppText><AppButton title="Tải lại nước uống" variant="outline" onPress={reload}/></>}
    {data && !error && !loading && <>
      <AppText variant="heading" weight="bold" color={COLORS.hydration}>
        {data.total}{data.target !== null && ` / ${data.target}`} ml
      </AppText>
      {percentage !== null ? <>
        <View accessible accessibilityRole="progressbar" accessibilityLabel="Tiến độ uống nước"
          accessibilityValue={{ min: 0, max: 100, now: Math.min(percentage, 100) }}
          style={{ height: 12, backgroundColor: COLORS.surface, borderRadius: RADIUS.full, overflow: 'hidden' }}>
          <View style={{ height: 12, width: `${Math.min(percentage, 100)}%`, backgroundColor: COLORS.hydration }}/>
        </View>
        <AppText color={COLORS.textSecondary}>{percentage}% mục tiêu nước · {data.items.length} lần ghi</AppText>
        <AppText variant="bodySmall" weight="600" color={COLORS.hydration}>
          {percentage >= 100 ? 'Đã đạt mục tiêu nước hôm nay.' : `Còn ${Number(data.target) - data.total} ml để đạt mục tiêu.`}
        </AppText>
      </> : <AppButton title="Đặt mục tiêu nước uống" variant="outline" onPress={onGoal}/>}
    </>}
    <AppButton title="Mở nhật ký nước uống" variant="outline" onPress={onOpenJournal}/>
  </AppCard>;
}
