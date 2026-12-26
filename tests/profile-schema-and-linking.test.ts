jest.mock('expo-linking', () => ({
  createURL: (path: string) => `littlesteps://${path.replace(/^\//, '')}`,
}));

import { appLinkingConfig } from '../src/app/linking';
import { DEFAULT_PROFILE_PREFERENCES, profileFormSchema, profilePreferencesSchema } from '../src/features/profile/profileSchema';

const validForm = {
  display_name: 'An',
  birth_date: '2000-02-29',
  time_zone: 'Asia/Ho_Chi_Minh',
  focus_duration_minutes: '45',
  break_duration_minutes: '5',
  snooze_minutes: '5',
  quiet_hours: [],
};

describe('profileSchema', () => {
  test('chấp nhận hồ sơ hợp lệ và ngày sinh để trống', () => {
    expect(profileFormSchema.safeParse(validForm).success).toBe(true);
    expect(profileFormSchema.safeParse({ ...validForm, birth_date: '' }).success).toBe(true);
    expect(profilePreferencesSchema.safeParse(DEFAULT_PROFILE_PREFERENCES).success).toBe(true);
  });

  test('từ chối ngày sinh sai định dạng, không tồn tại hoặc ở tương lai', () => {
    expect(profileFormSchema.safeParse({ ...validForm, birth_date: '29-02-2000' }).success).toBe(false);
    expect(profileFormSchema.safeParse({ ...validForm, birth_date: '2023-02-29' }).success).toBe(false);
    expect(profileFormSchema.safeParse({ ...validForm, birth_date: '2999-01-01' }).success).toBe(false);
    expect(profileFormSchema.safeParse({ ...validForm, birth_date: '0000-01-01' }).success).toBe(false);
  });

  test('từ chối múi giờ không hợp lệ, tên quá dài và số phút ngoài khoảng', () => {
    expect(profileFormSchema.safeParse({ ...validForm, time_zone: 'Invalid/Zone' }).success).toBe(false);
    expect(profileFormSchema.safeParse({ ...validForm, time_zone: '   ' }).success).toBe(false);
    expect(profileFormSchema.safeParse({ ...validForm, display_name: 'a'.repeat(81) }).success).toBe(false);
    expect(profileFormSchema.safeParse({ ...validForm, focus_duration_minutes: '0' }).success).toBe(false);
    expect(profileFormSchema.safeParse({ ...validForm, break_duration_minutes: '1441' }).success).toBe(false);
    expect(profileFormSchema.safeParse({ ...validForm, snooze_minutes: '5.5' }).success).toBe(false);
  });
});

describe('appLinkingConfig.config.screens', () => {
  test('parse tham số log đúng với giá trị hợp lệ và không hợp lệ', () => {
    const log = appLinkingConfig.config?.screens.ActivityLogTab as {
      path: string;
      parse: { prefillMinutes: (v: string) => number; openWaterLog: (v: string) => boolean };
    };
    expect(log.path).toBe('log');
    expect(log.parse.prefillMinutes('15')).toBe(15);
    expect(log.parse.prefillMinutes('abc')).toBe(5);
    expect(log.parse.openWaterLog('true')).toBe(true);
    expect(log.parse.openWaterLog('false')).toBe(false);
  });

  test('parse tham số reminders đúng với giá trị hợp lệ và không hợp lệ', () => {
    const reminders = appLinkingConfig.config?.screens.RemindersTab as {
      path: string;
      parse: { openCreateModal: (v: string) => boolean; snoozeMinutes: (v: string) => number };
    };
    expect(reminders.path).toBe('reminders');
    expect(reminders.parse.openCreateModal('true')).toBe(true);
    expect(reminders.parse.openCreateModal('no')).toBe(false);
    expect(reminders.parse.snoozeMinutes('10')).toBe(10);
    expect(reminders.parse.snoozeMinutes('')).toBe(5);
  });
});
