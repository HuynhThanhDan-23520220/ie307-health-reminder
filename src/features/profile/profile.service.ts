import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../services/supabase';
import { requestWidgetRefresh } from '../widget/widget-sync';
import { DEFAULT_PROFILE_PREFERENCES, profileFormSchema, profilePreferencesSchema, type ProfileFormValues, type ProfilePreferences } from './profileSchema';

const PROFILE_COLUMNS = 'user_id,display_name,avatar_url,birth_date,time_zone,focus_duration_minutes,break_duration_minutes,snooze_minutes,quiet_hours,created_at,updated_at';

export type Profile = ProfilePreferences & {
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  birth_date: string | null;
  time_zone: string;
  created_at: string;
  updated_at: string;
};

const preferencesKey = (userId: string) => `littlesteps:profile-preferences:${userId}`;

// Chỉ cache các tùy chọn không nhạy cảm, phân vùng theo UID tài khoản.
export async function readCachedProfilePreferences(userId: string): Promise<ProfilePreferences> {
  try {
    const raw = await AsyncStorage.getItem(preferencesKey(userId));
    if (raw) return profilePreferencesSchema.parse({ ...DEFAULT_PROFILE_PREFERENCES, ...JSON.parse(raw) });
  } catch {
    // Cache chưa có hoặc không hợp lệ: dùng default đã thống nhất với DB.
  }
  return { ...DEFAULT_PROFILE_PREFERENCES };
}

// Một yêu cầu đọc cũ không được ghi đè cache sau một lần lưu mới hơn.
const revisions = new Map<string, number>();
function nextRevision(userId: string): number {
  const revision = (revisions.get(userId) ?? 0) + 1;
  revisions.set(userId, revision);
  return revision;
}

async function cachePreferences(profile: Profile, revision: number): Promise<boolean> {
  if (revisions.get(profile.user_id) !== revision) return true;
  try {
    const preferences = profilePreferencesSchema.parse(profile);
    await AsyncStorage.setItem(preferencesKey(profile.user_id), JSON.stringify(preferences));
    return true;
  } catch {
    return false;
  }
}

function getSingleProfile(data: Profile[] | null, userId: string): Profile {
  if (data?.length !== 1 || data[0].user_id !== userId) {
    throw new Error('Không tìm thấy hồ sơ của tài khoản hiện tại.');
  }
  profilePreferencesSchema.parse(data[0]);
  return data[0];
}

export async function readProfile(userId: string): Promise<{ profile: Profile; cacheSaved: boolean }> {
  const revision = nextRevision(userId);
  const { data, error } = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('user_id', userId);
  if (error) throw error;
  const profile = getSingleProfile(data, userId);
  return { profile, cacheSaved: await cachePreferences(profile, revision) };
}

export async function updateProfile(userId: string, values: ProfileFormValues): Promise<{ profile: Profile; cacheSaved: boolean }> {
  values = profileFormSchema.parse(values);
  const revision = nextRevision(userId);
  const payload = {
    display_name: values.display_name.trim() || null,
    birth_date: values.birth_date.trim() || null,
    time_zone: values.time_zone.trim(),
    focus_duration_minutes: Number(values.focus_duration_minutes),
    break_duration_minutes: Number(values.break_duration_minutes),
    snooze_minutes: Number(values.snooze_minutes),
    quiet_hours: values.quiet_hours,
  };
  const { data, error } = await supabase.from('profiles').update(payload).eq('user_id', userId).select(PROFILE_COLUMNS);
  if (error) throw error;
  const profile = getSingleProfile(data, userId);
  // Đổi múi giờ có thể đổi "hôm nay" của widget.
  void requestWidgetRefresh();
  return { profile, cacheSaved: await cachePreferences(profile, revision) };
}

export function toProfileForm(profile: Profile): ProfileFormValues {
  return {
    display_name: profile.display_name ?? '',
    birth_date: profile.birth_date ?? '',
    time_zone: profile.time_zone,
    focus_duration_minutes: String(profile.focus_duration_minutes),
    break_duration_minutes: String(profile.break_duration_minutes),
    snooze_minutes: String(profile.snooze_minutes),
    quiet_hours: profile.quiet_hours,
  };
}
