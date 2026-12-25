import { readProfile } from '../../profile/profile.service';
import { listReminders, type ReminderSchedule } from './reminder-api';
import { getSyncMarker, syncAllSchedules } from './reminder-scheduler';

const MAX_ATTEMPTS = 3;
/** Quay lại app liên tục thì không tải lại lịch quá 1 lần mỗi phút. */
export const AUTO_SYNC_INTERVAL_MS = 60_000;

export type ReminderSyncResult = {
  list: ReminderSchedule[];
  /** Lỗi khi đặt thông báo trên máy. Danh sách từ server vẫn dùng để hiển thị được. */
  error: unknown;
};

/**
 * [TV4] Supabase là nguồn dữ liệu gốc: tải danh sách lịch rồi cập nhật thông báo trên máy cho khớp.
 * Tải lỗi (mất mạng...) thì ném lỗi TRƯỚC khi động vào lịch trên máy → lịch cũ vẫn nhắc bình thường.
 */
export async function syncRemindersFromServer(userId?: string): Promise<ReminderSyncResult> {
  let list: ReminderSchedule[] = [];
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const marker = getSyncMarker();
    list = await listReminders();
    try {
      const result = userId ? await readProfile(userId) : undefined;
      if (result && !result.cacheSaved) throw new Error("Chưa lưu được tùy chọn nhắc nhở trên thiết bị.");
      // 'stale': người dùng vừa sửa lịch trong lúc đang tải → tải lại bản mới.
      if ((await syncAllSchedules(list, marker, result?.profile.quiet_hours)) !== 'stale') return { list, error: null };
    } catch (error) {
      return { list, error };
    }
  }
  // Người dùng sửa lịch liên tục: từng thao tác đã tự cập nhật máy, lần mở app sau sẽ đồng bộ lại.
  return { list, error: null };
}

/** Tạo hàm đồng bộ ngầm: không chạy chồng, giãn cách tối thiểu 1 phút sau lần thành công. */
export function createAutoSync(userId?: string) {
  let running = false;
  let lastSuccess: number | null = null;
  return async () => {
    if (running || (lastSuccess !== null && Date.now() - lastSuccess < AUTO_SYNC_INTERVAL_MS)) return;
    running = true;
    try {
      const { error } = await syncRemindersFromServer(userId);
      if (error) throw error;
      lastSuccess = Date.now();
    } catch (error) {
      // Chạy ngầm nên không làm phiền người dùng; lần mở app kế tiếp sẽ thử lại.
      console.warn('Chưa đồng bộ được lịch nhắc:', error instanceof Error ? error.message : String(error));
    } finally {
      running = false;
    }
  };
}
