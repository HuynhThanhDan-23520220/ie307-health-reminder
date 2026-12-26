import React, { useRef, useState } from 'react';
import Bell from 'lucide-react-native/icons/bell';
import Footprints from 'lucide-react-native/icons/footprints';
import PersonStanding from 'lucide-react-native/icons/person-standing';
import Target from 'lucide-react-native/icons/target';
import { StyleSheet, View } from 'react-native';
import { useAuth } from '../../auth/hooks/useAuth';
import { useDashboard } from '../useDashboard';
import {
  AppButton,
  AppCard,
  AppText,
  MedicalDisclaimerBanner,
  ScreenContainer,
} from '../../../components';
import { ActivityQuickType, MainTabScreenProps } from '../../../app/navigation.types';
import { COLORS, SPACING, useAppTheme } from '../../../theme';
import { DeskSessionCard } from '../components/DeskSessionCard';
import { DailyProgressHeroCard } from '../components/DailyProgressHeroCard';
import { WeeklyTrendChartCard } from '../components/WeeklyTrendChartCard';
import { MonthlyProgressCard } from '../components/MonthlyProgressCard';
import { AchievementsCard } from '../components/AchievementsCard';
import { WaterProgressCard } from '../../water-log/WaterProgressCard';
import { FocusProgressCard } from '../../focus-session/FocusProgressCard';

export type HomeScreenProps = MainTabScreenProps<'HomeTab'>;

export const HomeScreen: React.FC<HomeScreenProps> = ({ navigation }) => {
  const { user } = useAuth();
  return <Dashboard key={user?.id} userId={user?.id} navigation={navigation} />;
};

function Dashboard({ userId, navigation }: Pick<HomeScreenProps, 'navigation'> & { userId?: string }) {
  const quickEntrySequence = useRef(0);
  const [focusRevision, setFocusRevision] = useState(0);
  const [monthly, setMonthly] = useState(false);
  const { responsive } = useAppTheme();
  const { state, retry } = useDashboard(userId);

  const handleNavigateToActivityLog = (
    prefillMinutes: number,
    activityType: ActivityQuickType,
  ) => {
    quickEntrySequence.current += 1;
    navigation.navigate('ActivityLogTab', {
      prefillMinutes,
      activityType,
      quickEntryId: `${Date.now()}-${quickEntrySequence.current}`,
    });
  };

  const handleNavigateToReminders = () => {
    navigation.navigate('RemindersTab');
  };

  const name = state.status === 'ready' ? state.summary.userName : null;
  const twoColumns = responsive.useTwoColumnRow;

  return (
    <ScreenContainer title="LittleSteps" home contentContainerStyle={styles.page}>
      <View style={styles.greeting}>
        <View style={styles.greetingText}>
          <AppText variant="heading" weight="bold" accessibilityRole="header">
            {name ? `Chào ${name}!` : 'Chào bạn!'}
          </AppText>
          <AppText variant="bodySmall" color={COLORS.textSecondary}>
            Mỗi bước nhỏ đều đáng kể.
          </AppText>
        </View>
        <AppButton
          icon={Bell}
          title="Đặt lịch nhắc"
          variant="outline"
          onPress={handleNavigateToReminders}
          style={styles.reminder}
        />
      </View>

      {userId && (
        <DeskSessionCard userId={userId} onSaved={() => {
          if (navigation.isFocused()) retry();
        }} onFocusSaved={() => setFocusRevision(value => value + 1)} />
      )}

      {state.status === 'loading' && (
        <AppCard tone="mint" style={styles.feedback}>
          <AppText accessibilityLiveRegion="polite">Đang tải tiến độ…</AppText>
        </AppCard>
      )}
      {state.status === 'error' && (
        <AppCard tone="peach" style={styles.feedback}>
          <AppText accessibilityRole="alert">Không tải được tiến độ hôm nay.</AppText>
          <AppText variant="bodySmall" color={COLORS.textSecondary}>{state.message}</AppText>
          <AppButton title="Thử lại" variant="outline" onPress={retry} />
        </AppCard>
      )}
      {state.status === 'ready' && <DailyProgressHeroCard summary={state.summary} />}
      {userId && <WaterProgressCard userId={userId}
        onGoal={() => navigation.navigate('ProfileAuthTab')}
        onOpenJournal={() => navigation.navigate('ActivityLogTab', { openWaterHistory: true })}/>
      }
      {userId && <FocusProgressCard userId={userId} revision={focusRevision} />}
      {userId && <AppButton icon={Target} title="Quản lý mục tiêu" variant="outline"
        onPress={() => navigation.navigate('ProfileAuthTab')} />}

      <View style={styles.quickSection}>
        <AppText variant="bodySmall" weight="600" color={COLORS.textSecondary}>
          Ghi nhanh vào Nhật ký
        </AppText>
        <View style={[styles.quickGrid, twoColumns && styles.row]}>
          <AppButton
            icon={PersonStanding}
            title="Vươn vai 5 phút"
            variant="outline"
            style={[styles.quickButton, styles.stretch, twoColumns && styles.column]}
            onPress={() => handleNavigateToActivityLog(5, 'stretch')}
          />
          <AppButton
            icon={Footprints}
            title="Đi bộ 15 phút"
            variant="outline"
            style={[styles.quickButton, styles.walk, twoColumns && styles.column]}
            onPress={() => handleNavigateToActivityLog(15, 'walk')}
          />
        </View>
      </View>

      {state.status === 'ready' && <>
        <View style={styles.row}>
          <AppButton title="Tuần" variant={monthly ? 'outline' : 'primary'} style={[styles.column, styles.quickButton]}
            onPress={() => setMonthly(false)} />
          <AppButton title="Tháng" variant={monthly ? 'primary' : 'outline'} style={[styles.column, styles.quickButton]}
            onPress={() => setMonthly(true)} />
        </View>
        {monthly
          ? <MonthlyProgressCard summary={state.summary} revision={focusRevision} />
          : <WeeklyTrendChartCard summary={state.summary} />}
        <AchievementsCard summary={state.summary} />
      </>}
      <MedicalDisclaimerBanner />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  page: { gap: SPACING.md },
  greeting: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: SPACING.sm },
  greetingText: { flexGrow: 1, flexBasis: 150 },
  reminder: {
    paddingHorizontal: SPACING.md,
    minHeight: 48,
    borderColor: COLORS.divider,
  },
  feedback: { marginBottom: 0, gap: SPACING.sm },
  quickSection: { gap: SPACING.sm },
  quickGrid: { gap: SPACING.md },
  row: { flexDirection: 'row', gap: SPACING.sm },
  column: { flex: 1 },
  quickButton: { paddingHorizontal: SPACING.sm, borderWidth: 0, minHeight: 58 },
  stretch: { backgroundColor: COLORS.primaryLight },
  walk: { backgroundColor: COLORS.hydrationLight },
});
