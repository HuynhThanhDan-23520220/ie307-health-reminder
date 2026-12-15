/**
 * ============================================================================
 * KIỂU DỮ LIỆU & QUY TẮC TÍNH TOÁN TRANG CHỦ (DASHBOARD)
 * ============================================================================
 */

export interface DailyTrendItem {
  dayLabel: string;       // Thứ (T2, T3, T4, T5, T6, T7, CN)
  minutes: number | null; // Ngày chưa tới được để trống.
  previousMinutes: number;
}

export interface DashboardSummaryData {
  userName: string | null;
  todayMinutes: number;
  dailyGoalMinutes: number | null;
  completedSessionsToday: number;
  currentStreakDays: number;
  longestStreakDays: number;
  weeklyTrend: DailyTrendItem[];
  weekMinutes: number;
  previousWeekMinutes: number;
  daysElapsed: number;
}

/**
 * Quy tắc nghiệp vụ 1 (Streak Rule):
 * Một ngày được tính giữ chuỗi (Streak) khi đạt tối thiểu 80% mục tiêu ngày.
 */
export const STREAK_COMPLETION_RATIO = 0.8;

export const calculateGoalMetrics = (todayMinutes: number, dailyGoalMinutes: number) => {
  const safeGoal = Math.max(dailyGoalMinutes, 1);
  const progressPercent = Math.floor((todayMinutes * 100) / safeGoal);
  const streakRequiredMinutes = Math.ceil(safeGoal * STREAK_COMPLETION_RATIO);
  const isStreakMaintainedToday = todayMinutes >= streakRequiredMinutes;
  const remainingForStreak = Math.max(streakRequiredMinutes - todayMinutes, 0);

  return {
    progressPercent,
    streakRequiredMinutes,
    isStreakMaintainedToday,
    remainingForStreak,
  };
};

/**
 * Quy tắc nghiệp vụ 2 (Dynamic Recalculation):
 * Tự động tính toán lại mục tiêu nước uống khuyến nghị khi số phút vận động tăng lên
 * (Mỗi 15 phút vận động cộng thêm 150ml nước bù khoáng).
 */
export const calculateRecommendedWaterMl = (
  baseWaterGoalMl: number,
  todayActivityMinutes: number
): number => {
  const extraHydrationMl = Math.floor(todayActivityMinutes / 15) * 150;
  return baseWaterGoalMl + extraHydrationMl;
};
