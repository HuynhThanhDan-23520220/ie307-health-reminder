import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LayoutProvider } from '../src/theme';
import { AppNavigator } from '../src/app/AppNavigator';
import { enableScreens } from 'react-native-screens';
import { supabase } from '../src/services/supabase';

// Native screen transitions do not run in Jest; exercise the JS navigation stack.
enableScreens(false);

// Jest has no native Expo manifest; keep navigation real and stub only its URL origin.
jest.mock('expo-linking', () => ({
  ...jest.requireActual('expo-linking'),
  createURL: (path: string) => `breakflow://${path.replace(/^\//, '')}`,
}));

jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

jest.mock('expo-crypto', () => {
  let sequence = 0;
  return {
    ...jest.requireActual('expo-crypto'),
    randomUUID: () => `00000000-0000-4000-8000-${String(++sequence).padStart(12, '0')}`,
  };
});

// [TV4] AppNavigator giờ nạp màn hình Lịch nhắc → kéo theo Supabase/AsyncStorage (native).
// Test điều hướng không cần backend nên giả lập client Supabase giống các test Auth.
jest.mock('../src/services/supabase', () => ({
  supabase: {
    auth: { getSession: jest.fn(async () => ({ data: { session: null }, error: null })) },
    from: jest.fn(),
  },
}));

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('mở trang chủ và chuyển dữ liệu từ thao tác nhanh sang nhật ký', async () => {
  const insert = jest.fn().mockResolvedValue({ error: null });
  jest.mocked(supabase.from).mockReturnValue({ insert } as unknown as ReturnType<typeof supabase.from>);
  await render(<SafeAreaProvider><LayoutProvider><AppNavigator /></LayoutProvider></SafeAreaProvider>);

  expect(await screen.findByText('BreakFlow • Vận động & Tập trung')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Vươn vai 5p'));
  await act(() => jest.advanceTimersByTimeAsync(1000));

  const durationLabel = 'Thời lượng vận động, đơn vị phút';
  expect(await screen.findByLabelText(durationLabel)).toHaveDisplayValue('5');

  await fireEvent.press(screen.getByRole('button', { name: 'Lưu vận động' }));
  await act(() => jest.advanceTimersByTimeAsync(1000));
  expect(supabase.from).toHaveBeenCalledWith('activities');
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({
    duration_minutes: 5,
    request_id: expect.any(String),
  }));
  expect(await screen.findByText('25 / 30 phút')).toBeOnTheScreen();

  // A second identical amount is a new navigation event, not a duplicate render.
  // AppButton intentionally ignores repeated presses within 600 ms.
  await act(() => jest.advanceTimersByTimeAsync(601));
  await fireEvent.press(screen.getByText('Vươn vai 5p'));
  await act(() => jest.advanceTimersByTimeAsync(1000));
  expect(await screen.findByLabelText(durationLabel)).toHaveDisplayValue('5');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu vận động' }));
  await act(() => jest.advanceTimersByTimeAsync(1000));
  expect(insert).toHaveBeenCalledTimes(2);
  expect(insert.mock.calls[1][0].request_id).not.toBe(insert.mock.calls[0][0].request_id);
  expect(await screen.findByText('30 / 30 phút')).toBeOnTheScreen();
});
