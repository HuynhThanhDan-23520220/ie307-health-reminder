import React from 'react';
import Bell from 'lucide-react-native/icons/bell';
import Footprints from 'lucide-react-native/icons/footprints';
import PersonStanding from 'lucide-react-native/icons/person-standing';
import { StyleSheet, View } from 'react-native';
import { useAuth } from '../../auth/hooks/useAuth';
import { useDashboard } from '../useDashboard';
import {
  AppButton,
  AppText,
  MedicalDisclaimerBanner,
  ScreenContainer,
} from '../../../components';
import { ActivityQuickType, MainTabScreenProps } from '../../../app/navigation.types';
import { COLORS, SPACING, useAppTheme } from '../../../theme';
import { DeskSessionCard } from '../components/DeskSessionCard';
import { DailyProgressHeroCard } from '../components/DailyProgressHeroCard';
import { WeeklyTrendChartCard } from '../components/WeeklyTrendChartCard';

export type HomeScreenProps = MainTabScreenProps<'HomeTab'>;

export const HomeScreen: React.FC<HomeScreenProps> = ({ navigation }) => {
  const { user } = useAuth();
  return <Dashboard key={user?.id} userId={user?.id} navigation={navigation} />;
};

function Dashboard({ userId, navigation }: Pick<HomeScreenProps, 'navigation'> & { userId?: string }) {
  const { responsive } = useAppTheme();
  const { state, retry } = useDashboard(userId);

  const handleNavigateToActivityLog = (
    prefillMinutes: number,
    activityType: ActivityQuickType,
  ) => {
    navigation.navigate('ActivityLogTab', {
      prefillMinutes,
      activityType,
    });
  };

  const handleNavigateToReminders = () => {
    navigation.navigate('RemindersTab');
  };

  return (
    <ScreenContainer>
      {userId && (
        <DeskSessionCard userId={userId} onSaved={() => {
          if (navigation.isFocused()) retry();
        }} />
      )}

      <View style={styles.divider} />

      <View style={styles.summaryRow}>
        <View style={styles.summaryInfo}>
          <AppText variant="caption" weight="bold" color={COLORS.textMuted}>
            VẬN ĐỘNG HÔM NAY
          </AppText>
          {state.status === 'loading' && <AppText>Đang tải tiến độ…</AppText>}
          {state.status === 'error' && (
            <>
              <AppText>Không tải được tiến độ hôm nay.</AppText>
              <AppButton title="Thử lại" variant="outline" onPress={retry} />
            </>
          )}
          {state.status === 'ready' && (
            <>
              {state.summary.userName && <AppText>{state.summary.userName}</AppText>}
              <AppText variant="subtitle" weight="bold" color={COLORS.textPrimary}>
                {state.summary.todayMinutes}
                {state.summary.dailyGoalMinutes !== null && ` / ${state.summary.dailyGoalMinutes}`} phút
              </AppText>
              <AppText variant="caption" color={COLORS.textSecondary}>
                {state.summary.completedSessionsToday} lượt
              </AppText>
              {state.summary.dailyGoalMinutes === null && <AppText>Chưa đặt mục tiêu</AppText>}
            </>
          )}
        </View>
        <AppButton
          icon={Bell}
          title="Đặt lịch nhắc"
          variant="outline"
          onPress={handleNavigateToReminders}
          style={styles.summaryButton}
        />
      </View>

      <View style={styles.divider} />

      <View style={styles.quickSection}>
        <AppText variant="caption" weight="bold" color={COLORS.textMuted}>
          GHI NHANH VÀO NHẬT KÝ
        </AppText>
        <View
          style={[
            styles.quickGrid,
            { flexDirection: responsive.useTwoColumnRow ? 'row' : 'column' },
          ]}
        >
          <AppButton
            icon={PersonStanding}
            title="Vươn vai 5 phút"
            variant="outline"
            style={styles.quickButton}
            onPress={() => handleNavigateToActivityLog(5, 'stretch')}
          />
          <AppButton
            icon={Footprints}
            title="Đi bộ 15 phút"
            variant="outline"
            style={styles.quickButton}
            onPress={() => handleNavigateToActivityLog(15, 'walk')}
          />
        </View>
      </View>

      {state.status === 'ready' && (
        <View style={styles.analytics}>
          <DailyProgressHeroCard summary={state.summary} />
          <WeeklyTrendChartCard summary={state.summary} />
        </View>
      )}
      <MedicalDisclaimerBanner />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  analytics: {
    gap: SPACING.md,
    marginBottom: SPACING.lg,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.divider,
    marginVertical: SPACING.lg,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  summaryInfo: {
    flex: 1,
    minWidth: 160,
    gap: 2,
  },
  summaryButton: {
    minWidth: 128,
  },
  quickSection: {
    gap: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  quickGrid: {
    gap: SPACING.sm,
  },
  quickButton: {
    flex: 1,
  },
});
