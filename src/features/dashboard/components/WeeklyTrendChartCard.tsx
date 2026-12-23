import React from 'react';
import { View, StyleSheet } from 'react-native';
import { AppText, AppCard } from '../../../components';
import { COLORS, RADIUS, SPACING } from '../../../theme';
import type { DashboardSummaryData } from '../types/dashboard.types';

export function WeeklyTrendChartCard({ summary }: { summary: DashboardSummaryData }) {
  const { weeklyTrend, weekMinutes, previousWeekMinutes, daysElapsed } = summary;
  const difference = weekMinutes - previousWeekMinutes;
  const average = Math.round(weekMinutes / daysElapsed * 10) / 10;
  const peak = Math.max(1, ...weeklyTrend.map(day => Math.max(day.minutes ?? 0, day.previousMinutes)));
  const period = daysElapsed === 1 ? 'Thứ Hai' : `T2 – ${weeklyTrend[daysElapsed - 1].dayLabel}`;

  return (
    <AppCard style={styles.card} padding={SPACING.lg}>
      <AppText variant="subtitle" weight="bold">Vận động trong tuần</AppText>
      <AppText variant="bodySmall" color={COLORS.textSecondary}>
        {period} · {weekMinutes} phút · Trung bình {String(average).replace('.', ',')} phút/ngày
      </AppText>
      <AppText variant="caption" weight="600" color={difference < 0 ? COLORS.accent : COLORS.primary}>
        {difference === 0
          ? 'Bằng cùng kỳ tuần trước'
          : `${difference > 0 ? 'Tăng' : 'Giảm'} ${Math.abs(difference)} phút so với cùng kỳ tuần trước`}
      </AppText>
      <View style={styles.chartRow}>
        {weeklyTrend.map(({ dayLabel, minutes, previousMinutes }) => (
          <View
            key={dayLabel}
            style={styles.barColumn}
            accessible
            accessibilityLabel={`${dayLabel}, ${minutes === null ? 'chưa tới' : `tuần này ${minutes} phút`}, tuần trước ${previousMinutes} phút`}
          >
            <AppText variant="caption" align="center">{minutes ?? '–'}</AppText>
            <View style={styles.barTrack}>
              <View style={[styles.barFill, {
                height: `${previousMinutes / peak * 100}%`,
                backgroundColor: COLORS.hydration,
              }]} />
              <View style={[styles.barFill, {
                height: `${(minutes ?? 0) / peak * 100}%`,
                backgroundColor: COLORS.emerald,
              }]} />
            </View>
            <AppText
              variant="caption" weight="bold" align="center"
              color={minutes === null ? COLORS.textMuted : COLORS.textPrimary}
            >
              {dayLabel}
            </AppText>
          </View>
        ))}
      </View>
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: COLORS.hydration }]} />
          <AppText variant="caption">Tuần trước</AppText>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: COLORS.emerald }]} />
          <AppText variant="caption">Tuần này (phút)</AppText>
        </View>
      </View>
    </AppCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.xs, marginBottom: 0 },
  chartRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingVertical: SPACING.sm,
    gap: SPACING.xs,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
  },
  barTrack: {
    width: '100%',
    maxWidth: 26,
    height: 80,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
    marginVertical: SPACING.xs,
  },
  barFill: {
    flex: 1,
    borderRadius: RADIUS.sm,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.divider,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: RADIUS.full,
  },
});
