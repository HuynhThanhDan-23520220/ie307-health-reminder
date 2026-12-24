import { supabase } from '../../services/supabase';
import { loadWidgetSnapshot } from './widget-data';
import { getLittleStepsWidget } from './widget-native';
import { toWidgetProps } from './widget-props';

/** Gom các lần ghi liên tiếp (ví dụ bấm +250 ml nhiều lần) thành một lần đọc dữ liệu. */
export const WIDGET_REFRESH_DEBOUNCE_MS = 300;

let timer: ReturnType<typeof setTimeout> | undefined;
let midnightTimer: ReturnType<typeof setTimeout> | undefined;
let waiting: (() => void)[] = [];
let queue: Promise<void> = Promise.resolve();
/** Tăng mỗi khi widget bị xóa (đăng xuất) để bỏ kết quả của lần cập nhật đang chạy dở. */
let generation = 0;

async function pushLatest() {
  const widget = getLittleStepsWidget();
  if (!widget) return;
  const started = generation;
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  const snapshot = userId ? await loadWidgetSnapshot(userId) : null;

  // Trong lúc đọc dữ liệu, người dùng có thể đã đăng xuất hoặc đổi tài khoản:
  // khi đó không được đẩy số liệu cũ lên widget.
  if (started !== generation) return;
  if (userId) {
    const { data: latest } = await supabase.auth.getSession();
    if (latest.session?.user.id !== userId || started !== generation) return;
  }
  widget.updateSnapshot(toWidgetProps(snapshot));

  clearTimeout(midnightTimer);
  // Sang ngày mới thì tự đọc lại để widget về số liệu của ngày mới (khi app còn chạy).
  // Chỉ hẹn khi mốc hết ngày còn ở tương lai, tránh vòng lặp đọc lại liên tục.
  if (snapshot && snapshot.validUntil > Date.now()) {
    midnightTimer = setTimeout(() => void requestWidgetRefresh(0), snapshot.validUntil - Date.now() + 1000);
  }
}

function flush() {
  timer = undefined;
  const done = waiting;
  waiting = [];
  // Chạy tuần tự để kết quả cũ không ghi đè kết quả mới.
  queue = queue.then(pushLatest).catch(error => {
    // Lỗi mạng: giữ nguyên nội dung widget hiện tại, không làm hỏng thao tác chính.
    if (__DEV__) console.warn('[widget] Không cập nhật được widget', error);
  });
  void queue.then(() => done.forEach(resolve => resolve()));
}

/**
 * Yêu cầu đọc lại số liệu hôm nay và cập nhật widget.
 *
 * - Không bao giờ ném lỗi; gọi kiểu `void requestWidgetRefresh()` sau khi ghi thành công.
 * - Trả về Promise xong khi widget đã cập nhật: task nền (nút trên thông báo) nên `await`
 *   để hệ điều hành không dừng task trước khi widget kịp cập nhật.
 * - Expo Go / web (không có widget) thì bỏ qua ngay, không gọi mạng.
 */
export function requestWidgetRefresh(delayMs = WIDGET_REFRESH_DEBOUNCE_MS): Promise<void> {
  if (!getLittleStepsWidget()) return Promise.resolve();
  return new Promise(resolve => {
    waiting.push(resolve);
    clearTimeout(timer);
    timer = setTimeout(flush, delayMs);
  });
}

/** Hủy kết quả của các lần cập nhật đang chạy dở và lịch đọc lại lúc nửa đêm. */
export function invalidatePendingWidgetRefresh() {
  generation++;
  clearTimeout(midnightTimer);
}

/**
 * Xóa số liệu của tài khoản cũ khỏi widget (đăng xuất / đổi tài khoản).
 *
 * Chạy đồng bộ, không gọi mạng nên an toàn trong callback `onAuthStateChange`.
 * Widget về trạng thái "Đăng nhập để xem tiến độ hôm nay"; dữ liệu đang đọc dở của
 * tài khoản cũ bị bỏ, không thể ghi đè lên sau đó.
 */
export function clearWidgetData() {
  invalidatePendingWidgetRefresh();
  const widget = getLittleStepsWidget();
  if (!widget) return;
  try {
    widget.updateSnapshot(toWidgetProps(null));
  } catch (error) {
    // Không để lỗi widget chặn luồng đăng xuất.
    if (__DEV__) console.warn('[widget] Không xóa được dữ liệu widget', error);
  }
}

/** Chỉ dùng trong test. */
export function resetWidgetSyncForTests() {
  clearTimeout(timer);
  clearTimeout(midnightTimer);
  timer = undefined;
  midnightTimer = undefined;
  waiting = [];
  queue = Promise.resolve();
  generation = 0;
}
