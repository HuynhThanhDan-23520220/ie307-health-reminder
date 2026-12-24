import dayjs from "dayjs";
import { supabase } from "../../services/supabase";
import { requestWidgetRefresh } from "../widget/widget-sync";
import { activityTypeSchema, activitySourceSchema, type ActivityInput, type ActivityType, type ActivitySource } from "./activitySchema";
import { dashboardDay } from "../dashboard/dashboard.metrics";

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

export type ActivitySummaryRow = Pick<ActivityRow, "occurred_at" | "duration_minutes">;
export type ActivityHistoryPeriod = "day" | "week" | "month";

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
    const rows: ActivityRow[] = [];
    const pageSize = 500;
    for (;;) {
      const { data, error, count } = await supabase
        .from("activities")
        .select("id, duration_minutes, occurred_at, note, activity_type, source", { count: "exact" })
        .gte("occurred_at", from.toISOString())
        .lt("occurred_at", to.toISOString())
        .order("occurred_at", { ascending: false })
        .order("id", { ascending: false })
        .range(rows.length, rows.length + pageSize - 1);
      if (error) throw error;
      if (!data?.length) break;
      rows.push(...data);
      if (count != null ? rows.length >= count : data.length < pageSize) break;
    }
    return rows.map(toModel);
  },

  /** Dữ liệu gọn cho thống kê Dashboard, không tải ghi chú/loại vận động. */
  async listForDashboard(end: Date): Promise<ActivitySummaryRow[]> {
    const rows: ActivitySummaryRow[] = [];
    const pageSize = 500;
    for (;;) {
      const { data, error, count } = await supabase.from("activities")
        .select("occurred_at,duration_minutes", { count: "exact" })
        .lt("occurred_at", end.toISOString())
        .order("occurred_at", { ascending: true })
        .order("id", { ascending: true })
        .range(rows.length, rows.length + pageSize - 1);
      if (error) throw error;
      if (!data?.length) break;
      rows.push(...data);
      if (count != null ? rows.length >= count : data.length < pageSize) break;
    }
    return rows;
  },

  /** Lịch sử một ngày theo múi giờ tài khoản; offset âm là ngày trước. */
  async listDay(userId: string, offset = 0) {
    return activityRepo.listPeriod(userId, "day", offset);
  },

  /** Lịch sử theo ngày/tuần/tháng trong múi giờ tài khoản. */
  async listPeriod(userId: string, period: ActivityHistoryPeriod, offset = 0) {
    const { data: profile, error } = await supabase.from("profiles")
      .select("time_zone").eq("user_id", userId).maybeSingle();
    if (error) throw error;
    const day = dashboardDay(profile?.time_zone);
    const selected = period === "day"
      ? day.today.add(offset, "day")
      : period === "week"
        ? day.today.subtract((day.today.day() + 6) % 7, "day").add(offset, "week")
        : day.today.startOf("month").add(offset, "month");
    const startKey = selected.format("YYYY-MM-DD");
    const nextDateKey = (period === "day" ? selected.add(1, "day")
      : period === "week" ? selected.add(1, "week") : selected.add(1, "month")).format("YYYY-MM-DD");
    // Nửa đêm theo múi giờ hồ sơ rồi chuyển sang UTC, kể cả khi ngày có đổi DST.
    const start = day.zone
      ? dayjs.tz(`${startKey} 00:00:00`, day.zone).toDate()
      : selected.startOf("day").toDate();
    const end = day.zone
      ? dayjs.tz(`${nextDateKey} 00:00:00`, day.zone).toDate()
      : selected.add(1, period).startOf("day").toDate();
    const label = period === "day" ? startKey
      : period === "week" ? `${startKey} – ${selected.add(6, "day").format("YYYY-MM-DD")}`
        : selected.format("MM/YYYY");
    return { items: await activityRepo.list(start, end), label, zone: day.zone };
  },

  // requestId giữ nguyên khi thử lại để không bị lưu trùng
  async create(input: ActivityInput, requestId: string, source: ActivitySource = "manual"): Promise<void> {
    const payload = {
      request_id: requestId,
      duration_minutes: input.durationMinutes,
      occurred_at: input.occurredAt.toISOString(),
      note: input.note || null,
      activity_type: activityTypeSchema.parse(input.activityType ?? "other"),
      source: activitySourceSchema.parse(source),
    };
    const { error } = await supabase.from("activities").insert(payload);
    if (!error) {
      void requestWidgetRefresh();
      return;
    }
    if (error.code !== "23505") throw error;
    // Chỉ xác nhận retry thành công nếu request_id trùng và dữ liệu cũng trùng.
    const existing = await supabase.from("activities")
      .select("duration_minutes,occurred_at,note,activity_type,source")
      .eq("request_id", requestId).maybeSingle();
    if (existing.error) throw existing.error;
    const row = existing.data;
    if (!row || row.duration_minutes !== payload.duration_minutes ||
      new Date(row.occurred_at).getTime() !== input.occurredAt.getTime() ||
      (row.note ?? null) !== payload.note || row.activity_type !== payload.activity_type || row.source !== payload.source) {
      throw new Error("Mã yêu cầu đã được dùng cho bản ghi vận động khác. Hãy kiểm tra nhật ký.");
    }
    // Lần trước đã lưu được rồi: vẫn cập nhật widget phòng khi lần trước chưa kịp.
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
