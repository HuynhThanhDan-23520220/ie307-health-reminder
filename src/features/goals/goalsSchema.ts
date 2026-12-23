import { z } from 'zod';

// Cột PostgreSQL integer là số nguyên 32-bit có dấu.
const MAX_DB_INTEGER = 2147483647;

const optionalPositiveInteger = (maximum: number, message: string) =>
  z.string().trim().refine(value => value === '' || (
    /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= maximum
  ), message);

export const goalsFormSchema = z.object({
  daily_target_minutes: optionalPositiveInteger(1440, 'Nhập số phút nguyên từ 1 đến 1440 hoặc để trống.'),
  daily_water_target_ml: optionalPositiveInteger(MAX_DB_INTEGER, 'Nhập số ml nguyên dương hợp lệ hoặc để trống.'),
});

export type GoalsFormValues = z.infer<typeof goalsFormSchema>;

export type GoalTargets = {
  daily_target_minutes: number | null;
  daily_water_target_ml: number | null;
};

export function toGoalTargets(values: GoalsFormValues): GoalTargets {
  const parsed = goalsFormSchema.parse(values);
  return {
    daily_target_minutes: parsed.daily_target_minutes === '' ? null : Number(parsed.daily_target_minutes),
    daily_water_target_ml: parsed.daily_water_target_ml === '' ? null : Number(parsed.daily_water_target_ml),
  };
}

export function toGoalsForm(goal: GoalTargets | null): GoalsFormValues {
  return {
    daily_target_minutes: goal?.daily_target_minutes?.toString() ?? '',
    daily_water_target_ml: goal?.daily_water_target_ml?.toString() ?? '',
  };
}
