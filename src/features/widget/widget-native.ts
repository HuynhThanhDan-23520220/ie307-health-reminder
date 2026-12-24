import { Platform } from 'react-native';
import type { Widget } from 'expo-widgets';
import { toWidgetProps, WIDGET_NAME, type LittleStepsWidgetProps } from './widget-props';

let widget: Widget<LittleStepsWidgetProps> | null | undefined;

/**
 * Trả về widget LittleSteps đã đăng ký, hoặc null nếu môi trường không hỗ trợ.
 *
 * `expo-widgets` gọi native module ngay khi được nạp. Expo Go và web không có module
 * này, nên chỉ nạp khi cần và trong try/catch: thiếu module thì app vẫn chạy bình
 * thường, chỉ không có widget. Widget chỉ hoạt động trên development build / bản cài.
 */
export function getLittleStepsWidget(): Widget<LittleStepsWidgetProps> | null {
  if (widget !== undefined) return widget;
  widget = null;
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return widget;
  try {
    // Cố ý dùng require trong try/catch: import tĩnh sẽ làm app trên Expo Go lỗi ngay khi khởi động.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createWidget } = require('expo-widgets') as typeof import('expo-widgets');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { littleStepsWidgetLayout } = require('./LittleStepsWidget') as typeof import('./LittleStepsWidget');
    if (littleStepsWidgetLayout) {
      widget = createWidget<LittleStepsWidgetProps>(WIDGET_NAME, littleStepsWidgetLayout, toWidgetProps(null));
    }
  } catch (error) {
    // Expo Go không có module widget nên lỗi ở đây là bình thường; bản dev build thì
    // log ra để biết vì sao widget không đăng ký được.
    if (__DEV__) console.warn('[widget] Không đăng ký được widget: ' + String((error as Error)?.message ?? error));
    widget = null;
  }
  return widget;
}

/** Chỉ dùng trong test: cho phép nạp lại widget giả lập. */
export function resetLittleStepsWidgetForTests() {
  widget = undefined;
}
