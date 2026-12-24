import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import { AppButton, AppCard, AppText } from '../../../components';
import { COLORS, RADIUS, SPACING } from '../../../theme';
import { waterRepo } from '../../water-log/waterRepo';
import { focusSessionRepo } from '../../focus-session/focusSessionRepo';
import { durationLabel } from '../../focus-session/focusSessionSchema';
import { dashboardMonth } from '../dashboard.metrics';
import type { DashboardSummaryData } from '../types/dashboard.types';

type Month = ReturnType<typeof dashboardMonth>;

async function readTotals({ start, end }: Month) {
  const [water, focus] = await Promise.allSettled([
    waterRepo.list(start, end), focusSessionRepo.list(start, end),
  ]);
  return {
    water: water.status === 'fulfilled' ? water.value.reduce((sum, row) => sum + row.amount_ml, 0) : null,
    focus: focus.status === 'fulfilled' ? {
      count: focus.value.length,
      work: focus.value.reduce((sum, row) => sum + row.work_duration_seconds, 0),
      rest: focus.value.reduce((sum, row) => sum + row.break_duration_seconds, 0),
      breaks: focus.value.reduce((sum, row) => sum + row.break_count, 0),
    } : null,
  };
}

function MonthlyTotals({ month }: { month: Month }) {
  const [totals, setTotals] = useState<Awaited<ReturnType<typeof readTotals>>>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void readTotals(month).then(result => { if (active) setTotals(result); });
    return () => { active = false; };
  }, [month, attempt]);
  if (!totals) return <AppText>Đang tải nước uống và phiên tập trung…</AppText>;
  const { water, focus } = totals;
  return (
    <View style={styles.totals}>
      <AppText weight="600" color={COLORS.hydration}>
        {water === null ? 'Không tải được lượng nước.' : `Nước uống · ${water} ml`}
      </AppText>
      {focus ? <>
        <AppText weight="600">Tập trung · {durationLabel(focus.work)} ({focus.count} phiên)</AppText>
        <AppText variant="bodySmall">Nghỉ · {durationLabel(focus.rest)} ({focus.breaks} lượt)</AppText>
      </> : <AppText>Không tải được phiên tập trung.</AppText>}
      {(water === null || !focus) &&
        <AppButton title="Tải lại thống kê tháng" variant="outline" onPress={() => {
          setTotals(undefined);
          setAttempt(n => n + 1);
        }} />}
    </View>
  );
}

export function MonthlyProgressCard({ summary, revision }: { summary: DashboardSummaryData; revision: number }) {
  const [offset, setOffset] = useState(0);
  const month = React.useMemo(() => dashboardMonth(summary, offset), [summary, offset]);
  const { days, padding, label, goalDays } = month;
  return (
    <AppCard padding={SPACING.md} style={styles.card}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Tháng trước" style={styles.arrow}
          onPress={() => setOffset(n => n - 1)}>
          <ChevronLeft color={COLORS.primary} accessible={false} />
        </Pressable>
        <AppText weight="bold" accessibilityLiveRegion="polite">Tháng {label}</AppText>
        <Pressable accessibilityRole="button" accessibilityLabel="Tháng sau" style={styles.arrow}
          disabled={offset === 0} accessibilityState={{ disabled: offset === 0 }}
          onPress={() => setOffset(n => Math.min(n + 1, 0))}>
          <ChevronRight color={offset === 0 ? COLORS.divider : COLORS.primary} accessible={false} />
        </Pressable>
      </View>
      <AppText variant="subtitle" weight="bold">{month.minutes} phút vận động</AppText>
      <AppText variant="bodySmall">{month.activeDays} ngày vận động{goalDays !== null && ` · ${goalDays} ngày đạt mục tiêu`}</AppText>
      <View style={styles.row}>
        {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(day =>
          <AppText key={day} variant="caption" align="center" weight="600" style={styles.column}>{day}</AppText>)}
      </View>
      {Array.from({ length: Math.ceil((padding + days.length) / 7) }, (_, week) => (
        <View key={week} style={styles.row}>
          {Array.from({ length: 7 }, (_, weekday) => {
            const day = days[week * 7 + weekday - padding];
            if (!day) return <View key={weekday} style={styles.column} />;
            const { minutes, complete, date, number } = day;
            const status = minutes === null ? 'chưa tới' : `${minutes} phút${complete ? ', đạt mục tiêu' : ''}`;
            return (
              <View key={date} accessible accessibilityLabel={`Ngày ${number}/${label}, ${status}`}
                style={[styles.column, styles.cell, minutes !== null && styles.past,
                  !!minutes && styles.active, complete && styles.complete, date === summary.todayKey && styles.today]}>
                <AppText variant="caption" weight="600" color={complete ? COLORS.textOnPrimary : COLORS.textSecondary}>
                  {number}
                </AppText>
                <AppText variant="caption" numberOfLines={1} adjustsFontSizeToFit
                  color={complete ? COLORS.textOnPrimary : COLORS.textMuted}>{minutes ?? '–'}</AppText>
              </View>
            );
          })}
        </View>
      ))}
      <AppText variant="caption" color={COLORS.textSecondary}>
        Số dưới ngày là phút vận động. {goalDays === null
          ? 'Đặt mục tiêu vận động để xem ngày đạt.'
          : `Ô xanh đậm là ngày đạt đủ ${summary.dailyGoalMinutes} phút theo mục tiêu hiện tại.`}
      </AppText>
      <MonthlyTotals key={`${label}-${revision}`} month={month} />
    </AppCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.sm, marginBottom: 0 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', gap: SPACING.xs },
  column: { flex: 1, minWidth: 0 },
  cell: { paddingVertical: SPACING.xs, borderRadius: RADIUS.sm, alignItems: 'center', borderWidth: 1, borderColor: 'transparent' },
  past: { backgroundColor: COLORS.surfaceMuted },
  active: { backgroundColor: COLORS.primaryLight },
  complete: { backgroundColor: COLORS.primary },
  today: { borderColor: COLORS.accentSoft, borderWidth: 2 },
  totals: { gap: SPACING.xs, padding: SPACING.md, backgroundColor: COLORS.hydrationLight, borderRadius: RADIUS.md },
});
