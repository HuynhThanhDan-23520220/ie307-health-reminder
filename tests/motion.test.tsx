import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Animated } from 'react-native';
import { AppButton } from '../src/components/common/AppButton';
import { LayoutProvider } from '../src/theme';

afterEach(() => {
  jest.restoreAllMocks();
});

test('giảm chuyển động tắt hiệu ứng ngay, nút vẫn nhận thao tác và chặn bấm lặp', async () => {
  const onPress = jest.fn();
  const remove = jest.fn();
  let changeMotion!: (enabled: boolean) => void;
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation((event, handler) => {
    if (event === 'reduceMotionChanged') changeMotion = handler as (enabled: boolean) => void;
    return { remove };
  });
  const timing = jest.spyOn(Animated, 'timing');
  const page = await render(
    <LayoutProvider><AppButton title="Lưu" onPress={onPress} /></LayoutProvider>,
  );
  const button = screen.getByRole('button', { name: 'Lưu' });
  await fireEvent(button, 'pressIn');
  expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 0.96 }));
  await act(() => changeMotion(true));
  timing.mockClear();
  await fireEvent(button, 'pressOut');
  await fireEvent(button, 'pressIn');
  expect(timing).not.toHaveBeenCalled();
  await fireEvent.press(button);
  await fireEvent.press(button);
  expect(onPress).toHaveBeenCalledTimes(1);
  await page.unmount();
  expect(remove).toHaveBeenCalled();
}, 15000);

test('nút đang lưu không chạy hiệu ứng và không gửi thêm yêu cầu', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  const onPress = jest.fn();
  const timing = jest.spyOn(Animated, 'timing');
  await render(
    <LayoutProvider><AppButton title="Lưu" onPress={onPress} loading /></LayoutProvider>,
  );
  const button = screen.getByRole('button', { name: 'Lưu' });
  timing.mockClear();
  await fireEvent(button, 'pressIn');
  await fireEvent.press(button);
  expect(timing).not.toHaveBeenCalled();
  expect(onPress).not.toHaveBeenCalled();
});
