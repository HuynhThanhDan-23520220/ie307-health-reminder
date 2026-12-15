import React from 'react';
import { View, StyleSheet } from 'react-native';
import { AppText, AppCard } from '../../../components';
import { COLORS, RADIUS, SPACING } from '../../../theme';
import { calculateGoalMetrics, DashboardSummaryData } from '../types/dashboard.types';

export function DailyProgressHeroCard({ summary }: { summary: DashboardSummaryData }) {
  const { todayMinutes, dailyGoalMinutes, currentStreakDays, longestStreakDays } = summary;
  if (dailyGoalMinutes === null) return null;
  const { progressPercent, streakRequiredMinutes, remainingForStreak } =
    calculateGoalMetrics(todayMinutes, dailyGoalMinutes);
  const percent = Math.min(100, progressPercent);

  return (
    <AppCard tone="mint">
      <View style={styles.topRow}>
        <AppText variant="subtitle" weight="bold">Mục tiêu hôm nay</AppText>
        <AppText variant="subtitle" weight="bold" color={COLORS.primary}>{progressPercent}%</AppText>
      </View>
      <View
        style={styles.progressTrack}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="Tiến độ vận động hôm nay"
        accessibilityValue={{ min: 0, now: percent, max: 100 }}
      >
        <View style={[styles.progressFill, { width: `${percent}%` }]} />
      </View>
      <AppText weight="bold">Chuỗi hiện tại {currentStreakDays} ngày · Kỷ lục {longestStreakDays} ngày</AppText>
      <AppText variant="bodySmall">
        {remainingForStreak === 0
          ? 'Hôm nay đã đạt mốc giữ chuỗi.'
          : `Còn ${remainingForStreak} phút để ${currentStreakDays ? 'giữ' : 'bắt đầu'} chuỗi.`}
      </AppText>
      <AppText variant="caption" color={COLORS.textSecondary}>
        Chuỗi tính theo 80% mục tiêu hiện tại ({streakRequiredMinutes} phút/ngày).
      </AppText>
    </AppCard>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  progressTrack: {
    height: 12,
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADIUS.full,
    overflow: 'hidden',
    marginBottom: SPACING.md,
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.full,
  },
});
