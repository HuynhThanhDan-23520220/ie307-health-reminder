import React from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Flame from 'lucide-react-native/icons/flame';
import { AppText, AppCard } from '../../../components';
import { COLORS, SPACING, useAppTheme } from '../../../theme';
import { calculateGoalMetrics, DashboardSummaryData } from '../types/dashboard.types';

const arc = 'M 8 58 A 50 50 0 0 1 108 58';
const arcLength = 50 * Math.PI;

function GoalGauge({ progress }: { progress: number }) {
  // Vòng cung dừng ở 100%, còn con số vẫn cho biết hôm nay đã vượt bao nhiêu.
  const percent = Math.min(100, progress);
  return (
    <View style={styles.gauge}>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="Tiến độ vận động hôm nay"
        accessibilityValue={{ min: 0, now: percent, max: 100 }}
      >
        <Svg width={116} height={66} viewBox="0 0 116 66" accessible={false}>
          <Path d={arc} stroke={COLORS.surface} strokeWidth={12} strokeLinecap="round" fill="none" />
          {percent > 0 && (
            <Path
              d={arc}
              stroke={COLORS.emerald}
              strokeWidth={12}
              strokeLinecap="round"
              strokeDasharray={[arcLength, arcLength]}
              strokeDashoffset={arcLength * (1 - percent / 100)}
              fill="none"
            />
          )}
        </Svg>
      </View>
      <AppText
        variant="subtitle" weight="bold" align="center" color={COLORS.primary}
        style={styles.percent} numberOfLines={1} adjustsFontSizeToFit
      >
        {progress}%
      </AppText>
    </View>
  );
}

export function DailyProgressHeroCard({ summary }: { summary: DashboardSummaryData }) {
  const { responsive } = useAppTheme();
  const { todayMinutes, dailyGoalMinutes, completedSessionsToday, currentStreakDays, longestStreakDays } = summary;
  const goal = dailyGoalMinutes === null ? null : calculateGoalMetrics(todayMinutes, dailyGoalMinutes);
  const paired = responsive.useTwoColumnRow && !!goal;

  return (
    <View style={[styles.group, paired && styles.row]}>
      <AppCard tone="peach" padding={SPACING.md} style={[styles.tile, paired && styles.column]}>
        <AppText weight="bold" align="center">Hôm nay</AppText>
        {goal && <GoalGauge progress={goal.progressPercent} />}
        <AppText weight="bold" align="center">
          {todayMinutes}{dailyGoalMinutes !== null && ` / ${dailyGoalMinutes}`} phút
        </AppText>
        <AppText variant="caption" color={COLORS.textSecondary}>{completedSessionsToday} lượt</AppText>
        {!goal && <AppText variant="bodySmall">Chưa đặt mục tiêu</AppText>}
      </AppCard>
      {goal && (
        <AppCard tone="sky" padding={SPACING.md} style={[styles.tile, paired && styles.column]}>
          <View style={styles.title}>
            <Flame size={20} fill={COLORS.accentSoft} color={COLORS.accent} accessible={false} />
            <AppText weight="bold">Chuỗi</AppText>
          </View>
          <AppText variant="heading" weight="bold" align="center">{currentStreakDays} ngày</AppText>
          <AppText variant="bodySmall" weight="600" align="center">Kỷ lục {longestStreakDays} ngày</AppText>
          <AppText variant="caption" align="center" color={COLORS.textSecondary}>
            {goal.remainingForStreak === 0
              ? 'Hôm nay đã đạt mốc giữ chuỗi.'
              : `Còn ${goal.remainingForStreak} phút để ${currentStreakDays ? 'giữ' : 'bắt đầu'} chuỗi.`}
          </AppText>
          <AppText variant="caption" align="center" color={COLORS.hydration}>
            Mốc {goal.streakRequiredMinutes} phút/ngày (80% mục tiêu)
          </AppText>
        </AppCard>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: SPACING.md },
  row: { flexDirection: 'row' },
  column: { flex: 1, minWidth: 0 },
  tile: { marginBottom: 0, gap: SPACING.xs, alignItems: 'center', justifyContent: 'center' },
  title: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  gauge: { alignItems: 'center' },
  percent: { position: 'absolute', bottom: 0, width: 78 },
});
