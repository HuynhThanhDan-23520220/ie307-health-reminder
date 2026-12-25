import { View } from 'react-native';
import Timer from 'lucide-react-native/icons/timer';
import { AppButton, AppCard, AppText } from '../../components';
import { COLORS, SPACING } from '../../theme';
import { durationLabel } from './focusSessionSchema';
import { useFocusDay } from './useFocusDay';

export function FocusProgressCard({ userId, revision }: { userId: string; revision: number }) {
  const { data, loading, error, reload } = useFocusDay(userId, 0, revision);
  return <AppCard tone="mint" style={{ gap: SPACING.sm, marginBottom: 0 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm }}><Timer color={COLORS.primary} size={22} accessible={false}/><AppText variant="subtitle" weight="bold">Tập trung hôm nay</AppText></View>
    {loading && <AppText>Đang tải phiên tập trung…</AppText>}
    {!!error && <><AppText color={COLORS.danger}>{error}</AppText><AppButton title="Tải lại phiên tập trung" variant="outline" onPress={reload}/></>}
    {data && <>
      <AppText variant="heading" weight="bold" color={COLORS.primary}>{durationLabel(data.workSeconds)}</AppText>
      <AppText color={COLORS.textSecondary}>Thời gian nghỉ: {durationLabel(data.breakSeconds)}</AppText>
      <AppText color={COLORS.textSecondary}>{data.items.length} phiên hoàn thành · {data.breakCount} lượt nghỉ</AppText>
    </>}
  </AppCard>;
}
