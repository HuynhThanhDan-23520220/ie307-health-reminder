import { useCallback, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { resultNotificationId } from '../reminders/constants';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../../services/supabase';
import { activityRepo } from '../activity-log/activityRepo';
import { dashboardDay, summarizeActivities } from './dashboard.metrics';
import type { DashboardSummaryData } from './types/dashboard.types';

class DashboardError extends Error {}

async function loadDashboard(userId: string) {
  const [profile, goal] = await Promise.all([
    supabase.from('profiles').select('display_name,time_zone').eq('user_id', userId).maybeSingle(),
    supabase.from('goals').select('daily_target_minutes').eq('user_id', userId).maybeSingle(),
  ]);
  if (profile.error) throw new DashboardError('Không đọc được hồ sơ.');
  if (goal.error) throw new DashboardError('Không đọc được mục tiêu vận động.');

  const { today, end, zone } = dashboardDay(profile.data?.time_zone);
  const dailyGoalMinutes = goal.data?.daily_target_minutes ?? null;
  // Dùng service của TV3; chỉ tải thời gian và số phút cần cho thống kê.
  let activities;
  try {
    activities = await activityRepo.listForDashboard(end);
  } catch {
    throw new DashboardError('Không đọc được Nhật ký vận động.');
  }
  const summary: DashboardSummaryData = {
    userName: profile.data?.display_name?.trim() || null,
    dailyGoalMinutes,
    ...summarizeActivities(activities, today, zone, dailyGoalMinutes),
  };
  return { summary, end };
}

type DashboardState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; summary: DashboardSummaryData };

export function useDashboard(userId: string | undefined) {
  const [state, setState] = useState<DashboardState>({ status: 'loading' });
  const request = useRef(0);
  const midnight = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const retry = useCallback(function reloadDashboard() {
    if (!userId) return;
    const current = ++request.current;
    clearTimeout(midnight.current);
    setState({ status: 'loading' });
    void loadDashboard(userId).then(({ summary, end }) => {
      if (current !== request.current) return;
      setState({ status: 'ready', summary });
      midnight.current = setTimeout(reloadDashboard, Math.max(0, end.getTime() - Date.now()));
    }).catch((error: unknown) => {
      if (current !== request.current) return;
      // Không đưa thông tin tài khoản hay nội dung lỗi từ máy chủ lên giao diện.
      const message = error instanceof DashboardError ? error.message
        : error instanceof RangeError ? 'Không xử lý được ngày giờ vận động.'
        : 'Hãy kiểm tra kết nối mạng và thử lại.';
      setState({ status: 'error', message });
    });
  }, [userId]);

  useFocusEffect(useCallback(() => {
    retry();
    // TV4 gửi thông báo kết quả sau khi ghi xong Nhật ký.
    const results = Platform.OS === 'web' ? undefined :
      Notifications.addNotificationReceivedListener(({ request }) => {
        if (request.identifier.startsWith(resultNotificationId('')) && request.content.data?.kind === 'info') {
          retry();
        }
      });
    const subscription = AppState.addEventListener('change', next => {
      if (next === 'active') retry();
    });
    return () => {
      request.current++;
      clearTimeout(midnight.current);
      subscription.remove();
      results?.remove();
    };
  }, [retry]));

  return { state, retry };
}
