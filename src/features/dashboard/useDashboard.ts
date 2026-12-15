import { useCallback, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { resultNotificationId } from '../reminders/constants';
import { useFocusEffect } from '@react-navigation/native';
import dayjs from 'dayjs';
import { supabase } from '../../services/supabase';
import { ActivityRow, summarizeActivities } from './dashboard.metrics';
import type { DashboardSummaryData } from './types/dashboard.types';

async function loadDashboard(userId: string) {
  const [profile, goal] = await Promise.all([
    supabase.from('profiles').select('display_name,time_zone').eq('user_id', userId).maybeSingle(),
    supabase.from('goals').select('daily_target_minutes').eq('user_id', userId).maybeSingle(),
  ]);
  if (profile.error) throw profile.error;
  if (goal.error) throw goal.error;

  const zone = profile.data?.time_zone || dayjs.tz.guess();
  const today = dayjs().tz(zone);
  const end = today.add(1, 'day').startOf('day').toDate();
  const dailyGoalMinutes = goal.data?.daily_target_minutes ?? null;
  // Chuỗi dài nhất có thể nằm ngoài hai tuần đang hiển thị. Chỉ đọc thời điểm và số phút.
  const activities: ActivityRow[] = [];
  const pageSize = 500;
  for (;;) {
    const { data, error, count } = await supabase.from('activities')
      .select('occurred_at,duration_minutes', { count: 'exact' })
      .lt('occurred_at', end.toISOString())
      .order('occurred_at', { ascending: true })
      .order('id', { ascending: true })
      .range(activities.length, activities.length + pageSize - 1);
    if (error) throw error;
    if (!data?.length) break;
    activities.push(...data);
    if (count !== null ? activities.length >= count : data.length < pageSize) break;
  }
  const summary: DashboardSummaryData = {
    userName: profile.data?.display_name?.trim() || null,
    dailyGoalMinutes,
    ...summarizeActivities(activities, today, zone, dailyGoalMinutes),
  };
  return { summary, end };
}

type DashboardState =
  | { status: 'loading' | 'error' }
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
    }).catch(() => {
      if (current === request.current) setState({ status: 'error' });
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
