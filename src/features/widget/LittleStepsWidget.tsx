import type { LittleStepsWidgetProps } from './widget-props';

/**
 * Bản mặc định cho nền tảng không có widget (web).
 * Android dùng LittleStepsWidget.android.tsx, iOS dùng LittleStepsWidget.ios.tsx.
 */
export const littleStepsWidgetLayout: ((props: LittleStepsWidgetProps) => React.JSX.Element) | null = null;
