import { getStateFromPath } from '@react-navigation/native';
import { appLinkingConfig } from '../src/app/linking';
import { WIDGET_LINKS } from '../src/features/widget/widget-props';

// Jest không có manifest Expo; chỉ cần cấu hình đường dẫn, không cần scheme thật.
jest.mock('expo-linking', () => ({ createURL: () => 'littlesteps://' }));

function params(url: string) {
  const path = url.replace(/^littlesteps:\/\//, '');
  const state = getStateFromPath(path, appLinkingConfig.config);
  const route = state?.routes[state.routes.length - 1];
  return { name: route?.name, params: route?.params };
}

test('link Nước uống của Widget dùng chung openWaterLog với thông báo nhắc uống nước', () => {
  expect(params(WIDGET_LINKS.water)).toEqual({ name: 'ActivityLogTab', params: { openWaterLog: true } });
});

test('link Vận động của Widget mở form ghi với 5 phút', () => {
  expect(params(WIDGET_LINKS.activity)).toEqual({ name: 'ActivityLogTab', params: { prefillMinutes: 5 } });
});

test('link tiêu đề và link đăng nhập của Widget mở đúng tab', () => {
  expect(params(WIDGET_LINKS.home).name).toBe('HomeTab');
  expect(params(WIDGET_LINKS.auth).name).toBe('ProfileAuthTab');
});
