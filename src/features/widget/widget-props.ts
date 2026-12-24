import type { WidgetSnapshot } from './widget-data';

/** Phải trùng `name` của widget trong plugin `expo-widgets` ở app.json. */
export const WIDGET_NAME = 'LittleStepsProgress';

/** Deep link cho từng vùng chạm trên widget (scheme `littlesteps` trong app.json). */
export const WIDGET_LINKS = {
  home: 'littlesteps://home',
  activity: 'littlesteps://log?prefillMinutes=5',
  water: 'littlesteps://log?openWaterLog=true',
  auth: 'littlesteps://auth',
} as const;

export type WidgetMetric = {
  /** Ví dụ "25/30 phút", hoặc "25 phút" khi chưa đặt mục tiêu. */
  valueText: string;
  /**
   * 0–1 để vẽ thanh tiến độ; NO_PROGRESS (-1) khi chưa đặt mục tiêu.
   * Không dùng null: bộ chuyển kiểu native của Expo từ chối null trong props widget.
   */
  progress: number;
  /** Ví dụ "83%"; rỗng khi chưa đặt mục tiêu. */
  percentText: string;
  /** Dòng gợi ý ngắn: "Còn 5 phút", "Đã đạt mục tiêu" hoặc "Chưa đặt mục tiêu". */
  hintText: string;
};

/**
 * Props đưa sang widget. Chỉ gồm dữ liệu thuần (chuỗi, số) vì hàm vẽ widget chạy
 * tách khỏi app và không gọi được code khác của app.
 */
export type LittleStepsWidgetProps = {
  signedIn: boolean;
  /** Hết mốc này (ms) thì widget báo số liệu là của ngày cũ. 0 khi chưa đăng nhập. */
  validUntil: number;
  /** Ví dụ "Cập nhật 14:05". */
  updatedText: string;
  activity: WidgetMetric;
  water: WidgetMetric;
  links: { home: string; activity: string; water: string; auth: string };
};

/** Giá trị progress khi không vẽ thanh tiến độ. */
export const NO_PROGRESS = -1;

const EMPTY_METRIC: WidgetMetric = { valueText: '', progress: NO_PROGRESS, percentText: '', hintText: '' };

function formatNumber(value: number) {
  // Tách hàng nghìn bằng dấu chấm theo cách viết của người Việt: 1.250 ml.
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function metric(value: number, goal: number | null, unit: string): WidgetMetric {
  if (goal === null) {
    return { valueText: `${formatNumber(value)} ${unit}`, progress: NO_PROGRESS, percentText: '', hintText: 'Chưa đặt mục tiêu' };
  }
  const ratio = value / goal;
  return {
    valueText: `${formatNumber(value)}/${formatNumber(goal)} ${unit}`,
    progress: Math.min(1, Math.max(0, ratio)),
    percentText: `${Math.round(ratio * 100)}%`,
    hintText: value >= goal ? 'Đã đạt mục tiêu' : `Còn ${formatNumber(goal - value)} ${unit}`,
  };
}

function formatTime(ms: number) {
  const date = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Chuyển snapshot thành nội dung hiển thị; null = chưa đăng nhập. */
export function toWidgetProps(snapshot: WidgetSnapshot | null): LittleStepsWidgetProps {
  const links = { ...WIDGET_LINKS };
  if (!snapshot) {
    return { signedIn: false, validUntil: 0, updatedText: '', activity: EMPTY_METRIC, water: EMPTY_METRIC, links };
  }
  return {
    signedIn: true,
    validUntil: snapshot.validUntil,
    updatedText: `Cập nhật ${formatTime(snapshot.updatedAt)}`,
    activity: metric(snapshot.activityMinutes, snapshot.activityGoal, 'phút'),
    water: metric(snapshot.waterMl, snapshot.waterGoal, 'ml'),
    links,
  };
}
