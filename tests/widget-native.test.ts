import { Platform } from 'react-native';

const originalOS = Platform.OS;
afterEach(() => {
  Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  jest.resetModules();
});

function load() {
  // Nạp lại sau jest.doMock để mỗi test giả lập một môi trường khác nhau.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('../src/features/widget/widget-native') as typeof import('../src/features/widget/widget-native');
}

test('development build: đăng ký widget đúng tên, giao diện và trạng thái ban đầu chưa đăng nhập', () => {
  const createWidget = jest.fn(() => ({ updateSnapshot: jest.fn(), reload: jest.fn() }));
  jest.doMock('expo-widgets', () => ({ createWidget }));
  const { getLittleStepsWidget } = load();

  const widget = getLittleStepsWidget();
  expect(widget).not.toBeNull();
  expect(getLittleStepsWidget()).toBe(widget); // chỉ đăng ký một lần
  expect(createWidget).toHaveBeenCalledTimes(1);
  const [name, layout, initialProps] = createWidget.mock.calls[0] as unknown as [string, unknown, { signedIn: boolean }];
  expect(name).toBe('LittleStepsProgress');
  expect(typeof layout).toBe('string'); // hàm vẽ đã được Babel đóng gói thành chuỗi
  expect(initialProps.signedIn).toBe(false);
});

test('Expo Go không có native module widget: trả về null, không làm app lỗi', () => {
  jest.doMock('expo-widgets', () => { throw new Error("Cannot find native module 'ExpoWidgets'"); });
  const { getLittleStepsWidget } = load();
  expect(getLittleStepsWidget()).toBeNull();
});

test('web không có widget và không nạp expo-widgets', () => {
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  const createWidget = jest.fn();
  jest.doMock('expo-widgets', () => ({ createWidget }));
  const { getLittleStepsWidget } = load();
  expect(getLittleStepsWidget()).toBeNull();
  expect(createWidget).not.toHaveBeenCalled();
});
