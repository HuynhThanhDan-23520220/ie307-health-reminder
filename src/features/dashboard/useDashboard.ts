import { useCallback, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { resultNotificationId } from '../reminders/constants';
import { useFocusEffect } from '@react-navigation/native';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { supabase } from '../../services/supabase';
import { activityRepo } from '../activity-log/activityRepo';
import type { DashboardSummaryData } from './types/dashboard.types';

dayjs.extend(utc);
dayjs.extend(timezone);

async function loadDashboard(userId: string) {
  const [profile, goal] = await Promise.all([
    supabase.from('profiles').select('display_name,time_zone').eq('user_id', userId).maybeSingle(),
    supabase.from('goals').select('daily_target_minutes').eq('user_id', userId).maybeSingle(),
  ]);
  if (profile.error) throw profile.error;
  if (goal.error) throw goal.error;

  const zone = profile.data?.time_zone || dayjs.tz.guess();
  const today = dayjs().tz(zone);
  const start = today.startOf('day').toDate();
  const end = today.add(1, 'day').startOf('day').toDate();
  const activities = await activityRepo.list(start, end);
  const summary: DashboardSummaryData = {
    userName: profile.data?.display_name?.trim() || null,
    dailyGoalMinutes: goal.data?.daily_target_minutes ?? null,
    todayMinutes: activities.reduce((total, activity) => total + activity.durationMinutes, 0),
    completedSessionsToday: activities.length,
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
    // TV4 posts the result after the database write completes.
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
