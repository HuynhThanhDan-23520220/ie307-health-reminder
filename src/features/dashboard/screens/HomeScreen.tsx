import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  AppButton,
  AppText,
  MedicalDisclaimerBanner,
  ScreenContainer,
} from '../../../components';
import { ActivityQuickType, MainTabScreenProps } from '../../../app/navigation.types';
import { COLORS, SPACING, useAppTheme } from '../../../theme';
import { DeskSessionCard } from '../components/DeskSessionCard';
import {
  DashboardSummaryData,
  INITIAL_DASHBOARD_DATA,
} from '../types/dashboard.types';

export type HomeScreenProps = MainTabScreenProps<'HomeTab'>;

/**
 * Trang chủ theo phong cách đồng hồ để bàn:
 * Giữ giao diện tập trung vào bộ đếm phiên và thao tác nhanh, khôi phục hành vi e01df7e.
 */
export const HomeScreen: React.FC<HomeScreenProps> = ({ navigation, route }) => {
  const { responsive } = useAppTheme();
  const [dashboardData, setDashboardData] = useState<DashboardSummaryData>(
    INITIAL_DASHBOARD_DATA,
  );

  // Nhận dữ liệu cập nhật khi TV3 lưu thành công nhật ký và điều hướng quay về HomeTab
  useFocusEffect(
    useCallback(() => {
      const addedMinutes = route.params?.lastLoggedMinutes;
      const addedWater = route.params?.lastLoggedWaterMl;
      if (addedMinutes || addedWater) {
        setDashboardData((prev) => ({
          ...prev,
          todayMinutes: prev.todayMinutes + (addedMinutes ?? 0),
          waterIntakeMl: prev.waterIntakeMl + (addedWater ?? 0),
          completedSessionsToday: addedMinutes
            ? prev.completedSessionsToday + 1
            : prev.completedSessionsToday,
          continuousSittingMinutes: addedMinutes ? 0 : prev.continuousSittingMinutes,
          weeklyTrend: prev.weeklyTrend.map((day, idx) =>
            idx === prev.weeklyTrend.length - 1
              ? { ...day, minutes: day.minutes + (addedMinutes ?? 0) }
              : day,
          ),
        }));
        navigation.setParams({
          lastLoggedMinutes: undefined,
          lastLoggedWaterMl: undefined,
        });
      }
    }, [navigation, route.params?.lastLoggedMinutes, route.params?.lastLoggedWaterMl]),
  );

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
    navigation.navigate('RemindersTab', {
      openCreateModal: true,
    });
  };

  const handleQuickAddLocalDemo = (minutes: number, waterMl: number) => {
    setDashboardData((prev) => ({
      ...prev,
      todayMinutes: prev.todayMinutes + minutes,
      waterIntakeMl: prev.waterIntakeMl + waterMl,
      completedSessionsToday: prev.completedSessionsToday + 1,
      continuousSittingMinutes: 0,
      weeklyTrend: prev.weeklyTrend.map((day, idx) =>
        idx === prev.weeklyTrend.length - 1
          ? { ...day, minutes: day.minutes + minutes }
          : day,
      ),
    }));
  };

  return (
    <ScreenContainer>
      <DeskSessionCard
        key={dashboardData.continuousSittingMinutes}
        initialMinutes={dashboardData.continuousSittingMinutes}
        thresholdMinutes={dashboardData.sittingAlertThresholdMinutes}
        onComplete={() => handleQuickAddLocalDemo(5, 0)}
      />

      <View style={styles.divider} />

      <View style={styles.summarySection}>
        <View style={styles.summaryRow}>
          <View style={styles.summaryInfo}>
            <AppText variant="caption" weight="bold" color={COLORS.textMuted}>
              TÓM TẮT PHIÊN HÔM NAY (DEMO)
            </AppText>
            <AppText variant="subtitle" weight="bold" color={COLORS.textPrimary}>
              {dashboardData.todayMinutes} / {dashboardData.dailyGoalMinutes} phút
            </AppText>
            <AppText variant="caption" color={COLORS.textSecondary}>
              {dashboardData.completedSessionsToday} lượt · {dashboardData.waterIntakeMl} ml
            </AppText>
          </View>
          <AppButton
            title="Đặt lịch nhắc"
            variant="outline"
            onPress={handleNavigateToReminders}
            style={styles.summaryButton}
          />
        </View>
        <View style={styles.demoCheckInRow}>
          <AppButton
            title="Check-in nhanh (demo)"
            variant="outline"
            onPress={() => handleQuickAddLocalDemo(5, 150)}
          />
          <AppText variant="caption" color={COLORS.textMuted}>
            Cộng +5 phút và +150 ml trong phiên (chưa lưu Nhật ký).
          </AppText>
        </View>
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
            title="Vươn vai 5 phút"
            variant="outline"
            style={styles.quickButton}
            onPress={() => handleNavigateToActivityLog(5, 'stretch')}
          />
          <AppButton
            title="Đi bộ 15 phút"
            variant="outline"
            style={styles.quickButton}
            onPress={() => handleNavigateToActivityLog(15, 'walk')}
          />
        </View>
      </View>

      <MedicalDisclaimerBanner />
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  divider: {
    height: 1,
    backgroundColor: COLORS.divider,
    marginVertical: SPACING.lg,
  },
  summarySection: {
    gap: SPACING.md,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  demoCheckInRow: {
    gap: SPACING.xs,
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
