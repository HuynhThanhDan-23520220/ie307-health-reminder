import { supabase } from "../../services/supabase";
import { requestWidgetRefresh } from "../widget/widget-sync";
import { activityTypeSchema, activitySourceSchema, type ActivityInput, type ActivityType, type ActivitySource } from "./activitySchema";

export type Activity = {
  id: string;
  durationMinutes: number;
  occurredAt: string;
  note: string | null;
  activityType: ActivityType;
  source: ActivitySource;
};

type ActivityRow = {
  id: string;
  duration_minutes: number;
  occurred_at: string;
  note: string | null;
  activity_type: ActivityType;
  source: ActivitySource;
};

const toModel = (r: ActivityRow): Activity => ({
  id: r.id,
  durationMinutes: r.duration_minutes,
  occurredAt: r.occurred_at,
  note: r.note,
  activityType: activityTypeSchema.safeParse(r.activity_type).data ?? "other",
  source: activitySourceSchema.safeParse(r.source).data ?? "unknown",
});

export const activityRepo = {
  async list(from: Date, to: Date): Promise<Activity[]> {
    const { data, error } = await supabase
      .from("activities")
      .select("id, duration_minutes, occurred_at, note, activity_type, source")
      .gte("occurred_at", from.toISOString())
      .lt("occurred_at", to.toISOString())
      .order("occurred_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map(toModel);
  },

  // requestId giữ nguyên khi thử lại để không bị lưu trùng
  async create(input: ActivityInput, requestId: string, source: ActivitySource = "manual"): Promise<void> {
    const { error } = await supabase.from("activities").insert({
      request_id: requestId,
      duration_minutes: input.durationMinutes,
      occurred_at: input.occurredAt.toISOString(),
      note: input.note || null,
      activity_type: activityTypeSchema.parse(input.activityType ?? "other"),
      source: activitySourceSchema.parse(source),
    });
    // 23505 = trùng request_id: lần trước đã lưu được rồi
    if (error && error.code !== "23505") throw error;
    void requestWidgetRefresh();
  },

  async update(id: string, input: ActivityInput): Promise<void> {
    const { data, error } = await supabase
      .from("activities")
      .update({
        duration_minutes: input.durationMinutes,
        occurred_at: input.occurredAt.toISOString(),
        note: input.note || null,
        // Nếu caller cũ không gửi loại hoạt động, giữ nguyên loại đã lưu.
        ...(input.activityType !== undefined ? { activity_type: activityTypeSchema.parse(input.activityType) } : {}),
      })
      .eq("id", id)
      .select("id");
    if (error) throw error;
    if (data?.length !== 1) throw new Error("Không tìm thấy hoạt động để sửa.");
    void requestWidgetRefresh();
  },

  async remove(id: string): Promise<void> {
    const { data, error } = await supabase.from("activities").delete().eq("id", id).select("id");
    if (error) throw error;
    if (data?.length !== 1) throw new Error("Không tìm thấy hoạt động để xóa.");
    void requestWidgetRefresh();
  },

  // Cho TV4: lần vận động gần nhất
  async lastOccurredAt(): Promise<Date | null> {
    const { data, error } = await supabase
      .from("activities")
      .select("occurred_at")
      .order("occurred_at", { ascending: false })
      .limit(1);
    if (error) throw error;
    return data?.[0] ? new Date(data[0].occurred_at) : null;
  },
};
