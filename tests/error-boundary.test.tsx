import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ErrorBoundary } from '../src/components';

function BuggyComponent({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error('Lỗi render thử nghiệm');
  }
  return <Text>Màn hình hoạt động bình thường</Text>;
}

test('ErrorBoundary bắt lỗi render, hiện thông báo và khôi phục khi bấm Thử lại', async () => {
  const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  let shouldThrow = true;

  try {
    const view = await render(
      <ErrorBoundary onReset={() => { shouldThrow = false; }}>
        <BuggyComponent shouldThrow={shouldThrow} />
      </ErrorBoundary>,
    );

    expect(screen.getByText('Đã có sự cố hiển thị')).toBeOnTheScreen();
    expect(screen.getByText('Lỗi render thử nghiệm')).toBeOnTheScreen();
    expect(screen.queryByText('Màn hình hoạt động bình thường')).toBeNull();

    await view.rerender(
      <ErrorBoundary onReset={() => { shouldThrow = false; }}>
        <BuggyComponent shouldThrow={false} />
      </ErrorBoundary>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));

    expect(screen.getByText('Màn hình hoạt động bình thường')).toBeOnTheScreen();
    expect(screen.queryByText('Đã có sự cố hiển thị')).toBeNull();
  } finally {
    consoleErrorSpy.mockRestore();
  }
});
