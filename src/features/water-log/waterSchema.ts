import { z } from 'zod';

export const waterSourceSchema = z.enum(['manual', 'notification']);
export type WaterSource = z.infer<typeof waterSourceSchema>;
export const waterSchema = z.object({
  amountMl: z.number().int().min(1).max(2147483647),
  occurredAt: z.date().refine(date => date.getTime() <= Date.now() + 60_000, 'Không được chọn thời điểm trong tương lai.'),
});
export type WaterInput = z.infer<typeof waterSchema>;
export const WATER_PRESETS = [100, 200, 300] as const;

const pad = (n: number) => String(n).padStart(2, '0');
export function toWaterDateFields(date: Date) {
  return { date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`, time: `${pad(date.getHours())}:${pad(date.getMinutes())}` };
}

export function parseWaterDate(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  const result = new Date(y, m - 1, d, h, min);
  const fields = toWaterDateFields(result);
  return fields.date === date && fields.time === time ? result : null;
}
