import React from 'react';
import { StyleSheet, View } from 'react-native';
import Footprints from 'lucide-react-native/icons/footprints';
import Flame from 'lucide-react-native/icons/flame';
import Trophy from 'lucide-react-native/icons/trophy';
import { AppCard, AppText } from '../../../components';
import { COLORS, RADIUS, SPACING } from '../../../theme';
import type { DashboardSummaryData } from '../types/dashboard.types';

export function AchievementsCard({ summary }: { summary: DashboardSummaryData }) {
  const { minutesByDate, dailyGoalMinutes, longestStreakDays, bestMonthGoalDays } = summary;
  const badges = [
    { title: 'Bước đầu tiên', icon: Footprints, detail: 'Ghi một hoạt động', earned: minutesByDate.size > 0 },
    { title: 'Kiên trì', icon: Flame, detail: `Chuỗi dài nhất · ${longestStreakDays}/7 ngày`, earned: longestStreakDays >= 7 },
    { title: 'Thành tích tháng', icon: Trophy, detail: `Kỷ lục · ${bestMonthGoalDays}/20 ngày đạt mục tiêu trong một tháng`, earned: bestMonthGoalDays >= 20 },
  ];
  return (
    <AppCard style={styles.card}>
      <AppText variant="subtitle" weight="bold">Huy hiệu · {badges.filter(b => b.earned).length}/3</AppText>
      {badges.map(({ title, detail, icon: Icon, earned }, index) => (
        <View key={title} style={styles.row} accessible>
          <View style={[styles.icon, earned && styles.earned]}>
            <Icon size={22} color={earned ? COLORS.accent : COLORS.textMuted} accessible={false} />
          </View>
          <View style={styles.text}>
            <AppText weight="600">{title}{earned && ' · Đã đạt'}</AppText>
            <AppText variant="caption" color={COLORS.textSecondary}>
              {index > 0 && dailyGoalMinutes === null ? 'Cần đặt mục tiêu vận động' : detail}
            </AppText>
          </View>
        </View>
      ))}
    </AppCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.md, marginBottom: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  icon: { padding: SPACING.md, borderRadius: RADIUS.full, backgroundColor: COLORS.surfaceMuted },
  earned: { backgroundColor: COLORS.butter },
  text: { flex: 1 },
});
