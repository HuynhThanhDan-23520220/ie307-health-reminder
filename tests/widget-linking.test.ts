import { getStateFromPath } from '@react-navigation/native';
import { appLinkingConfig } from '../src/app/linking';

// Jest không có manifest Expo; chỉ cần cấu hình đường dẫn, không cần scheme thật.
jest.mock('expo-linking', () => ({ createURL: () => 'littlesteps://' }));

function logParams(path: string) {
  const state = getStateFromPath(path, appLinkingConfig.config);
  const route = state?.routes[state.routes.length - 1];
  return { name: route?.name, params: route?.params };
}

test.each(['list', 'water', 'focus'])('log?tab=%s chọn đúng tab con của Nhật ký', tab => {
  expect(logParams(`log?tab=${tab}`)).toEqual({ name: 'ActivityLogTab', params: { tab } });
});

test('tab không hợp lệ bị bỏ qua, vẫn mở Nhật ký bình thường', () => {
  const { name, params } = logParams('log?tab=hack');
  expect(name).toBe('ActivityLogTab');
  expect((params as { tab?: string } | undefined)?.tab).toBeUndefined();
});

test('liên kết vận động của Widget vẫn giữ prefillMinutes', () => {
  expect(logParams('log?prefillMinutes=5')).toEqual({ name: 'ActivityLogTab', params: { prefillMinutes: 5 } });
});
