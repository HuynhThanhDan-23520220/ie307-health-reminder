import dayjs from 'dayjs';
import { dashboardDay } from '../dashboard/dashboard.metrics';

/**
 * Khoảng thời gian [start, end) của một ngày theo múi giờ hồ sơ (hoặc giờ máy).
 * Tách riêng khỏi waterRepo để Widget dùng chung cách tính ngày mà không kéo theo
 * cả repo (tránh vòng import waterRepo → widget-sync → widget-data → waterRepo).
 */
export function waterDayRange(zone?: string | null, now = new Date(), offset = 0) {
  const day = dashboardDay(zone, now);
  const selected = day.today.add(offset, 'day');
  const dateKey = selected.format('YYYY-MM-DD');
  const start = day.zone ? dayjs.tz(`${dateKey} 00:00:00`, day.zone).toDate() : selected.startOf('day').toDate();
  const end = day.zone ? dayjs.tz(`${selected.add(1, 'day').format('YYYY-MM-DD')} 00:00:00`, day.zone).toDate() : selected.add(1, 'day').startOf('day').toDate();
  return { start, end, zone: day.zone, dateKey };
}
