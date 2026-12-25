import { z } from 'zod';
import { quietHoursSchema } from './quietHours';

export const profilePreferencesSchema = z.object({
  focus_duration_minutes: z.number().int().min(1).max(1440),
  break_duration_minutes: z.number().int().min(1).max(1440),
  snooze_minutes: z.number().int().min(1).max(1440),
  quiet_hours: quietHoursSchema,
});

export type ProfilePreferences = z.infer<typeof profilePreferencesSchema>;

export const DEFAULT_PROFILE_PREFERENCES: ProfilePreferences = {
  focus_duration_minutes: 45,
  break_duration_minutes: 5,
  snooze_minutes: 5,
  quiet_hours: [],
};

const minutes = z.string().trim().refine(value => /^\d+$/.test(value)
  && Number(value) >= 1 && Number(value) <= 1440, 'Nhập số nguyên từ 1 đến 1440 phút.');

function isBirthDate(value: string): boolean {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return false;
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return value >= '0001-01-01' && value <= today;
}

export const profileFormSchema = z.object({
  display_name: z.string().trim().max(80, 'Tên hiển thị tối đa 80 ký tự.'),
  birth_date: z.string().trim().refine(isBirthDate, 'Nhập ngày sinh hợp lệ (YYYY-MM-DD), không ở tương lai.'),
  time_zone: z.string().trim().min(1, 'Vui lòng nhập múi giờ.').refine(value => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, 'Múi giờ không hợp lệ, ví dụ Asia/Ho_Chi_Minh.'),
  focus_duration_minutes: minutes,
  break_duration_minutes: minutes,
  snooze_minutes: minutes,
  quiet_hours: quietHoursSchema,
});

export type ProfileFormValues = z.infer<typeof profileFormSchema>;
