import { z } from "zod";

export const activityTypeSchema = z.enum(["walk", "stretch", "standing", "other"]);
export const activitySourceSchema = z.enum(["manual", "notification", "focus_session", "unknown"]);
export type ActivityType = z.infer<typeof activityTypeSchema>;
export type ActivitySource = z.infer<typeof activitySourceSchema>;

export const ACTIVITY_TYPE_LABELS: Record<ActivityType, string> = {
  walk: "Đi bộ",
  stretch: "Vươn vai",
  standing: "Đứng nghỉ",
  other: "Vận động khác",
};

export const ACTIVITY_SOURCE_LABELS: Record<ActivitySource, string> = {
  manual: "Ghi thủ công",
  notification: "Thông báo",
  focus_session: "Phiên tập trung",
  unknown: "Không xác định",
};

// TODO: chuyển sang shared/ khi TV2 có bản chuẩn
export const activitySchema = z.object({
  activityType: activityTypeSchema.optional(),
  durationMinutes: z
    .number({ message: "Nhập số phút" })
    .int("Phải là số nguyên")
    .min(1, "Tối thiểu 1 phút")
    .max(600, "Tối đa 600 phút"),
  occurredAt: z
    .date()
    .refine(
      (d) => d.getTime() <= Date.now() + 60_000,
      "Không được chọn thời điểm ở tương lai"
    ),
  note: z.string().trim().max(200, "Tối đa 200 ký tự").optional(),
});

export type ActivityInput = z.infer<typeof activitySchema>;
