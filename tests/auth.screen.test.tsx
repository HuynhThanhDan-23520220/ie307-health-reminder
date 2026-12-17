import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as Linking from 'expo-linking';
import App from '../App';
import { supabase } from '../src/services/supabase';

jest.mock('expo-linking', () => ({
  createURL: jest.fn((path: string) => 'littlesteps://' + path),
  getInitialURL: jest.fn(async () => null),
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
}));

jest.mock('../src/services/supabase', () => ({
  supabase: {
    from: jest.fn(),
    auth: {
      getSession: jest.fn(),
      onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
      signInWithPassword: jest.fn(),
      signUp: jest.fn(),
      signOut: jest.fn(),
      startAutoRefresh: jest.fn(),
      stopAutoRefresh: jest.fn(),
    },
  },
}));

jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(supabase.auth.getSession).mockResolvedValue({ data: { session: null }, error: null });
});

test('App mở form đăng nhập LittleSteps và gửi đăng nhập bằng dữ liệu đã nhập', async () => {
  const user = { id: 'test-user', aud: 'authenticated', created_at: '', app_metadata: {}, user_metadata: {} };
  jest.mocked(supabase.auth.signInWithPassword).mockResolvedValue({
    data: { user, session: { access_token: 'test-access', refresh_token: 'test-refresh', token_type: 'bearer', expires_in: 3600, user } }, error: null,
  });
  await render(<App />);
  expect(screen.getByLabelText('LittleSteps')).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText('Email'), 'test@example.com');
  await fireEvent.changeText(screen.getByLabelText('Mật khẩu'), 'password');
  await fireEvent.press(screen.getByRole('button', { name: 'Đăng nhập' }));
  expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'test@example.com', password: 'password' });
});

test('mỗi ô mật khẩu được ẩn riêng và trở về mặc định khi chuyển biểu mẫu', async () => {
  await render(<App />);
  const password = () => screen.getByLabelText('Mật khẩu');
  expect(password().props.secureTextEntry).toBe(true);
  await fireEvent.changeText(password(), 'test-password');
  await fireEvent.press(screen.getByRole('button', { name: 'Hiện mật khẩu' }));
  expect(password().props.secureTextEntry).toBe(false);
  await fireEvent.press(screen.getByRole('button', { name: 'Tạo tài khoản' }));
  expect(password().props.value).toBe('');
  expect(password().props.secureTextEntry).toBe(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Hiện mật khẩu' }));
  expect(screen.getByLabelText('Nhập lại mật khẩu').props.secureTextEntry).toBe(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Ẩn mật khẩu' }));
  expect(password().props.secureTextEntry).toBe(true);
});

test('form đăng ký chặn mật khẩu khác nhau và hiển thị yêu cầu xác nhận email', async () => {
  const user = { id: 'new-user', aud: 'authenticated', created_at: '', app_metadata: {}, user_metadata: {}, identities: [{ id: 'new-identity', identity_id: 'new-identity', user_id: 'new-user', provider: 'email' }] };
  jest.mocked(supabase.auth.signUp).mockResolvedValue({ data: { user, session: null }, error: null });
  await render(<App />);
  await fireEvent.press(screen.getByRole('button', { name: 'Tạo tài khoản' }));
  await fireEvent.changeText(screen.getByLabelText('Email'), 'new@example.com');
  await fireEvent.changeText(screen.getByLabelText('Mật khẩu'), 'new-password');
  await fireEvent.changeText(screen.getByLabelText('Nhập lại mật khẩu'), 'different');
  await fireEvent.press(screen.getByRole('button', { name: 'Đăng ký' }));
  expect(screen.getByText('Hai mật khẩu không khớp.')).toBeOnTheScreen();
  expect(supabase.auth.signUp).not.toHaveBeenCalled();

  await fireEvent.changeText(screen.getByLabelText('Nhập lại mật khẩu'), 'new-password');
  await act(async () => { await fireEvent.press(screen.getByRole('button', { name: 'Đăng ký' })); });
  expect(supabase.auth.signUp).toHaveBeenCalledWith({ email: 'new@example.com', password: 'new-password', options: { emailRedirectTo: 'littlesteps://auth/confirm-email' } });
  expect(screen.getByText('Nếu new@example.com đủ điều kiện đăng ký, bạn sẽ nhận được email xác nhận. Hãy kiểm tra hộp thư và thư rác. Nếu đã có tài khoản, vui lòng đăng nhập hoặc đặt lại mật khẩu.')).toBeOnTheScreen();
  expect(screen.queryByText('Đã có phiên đăng nhập')).toBeNull();
  expect(screen.getByRole('header', { name: 'Xác nhận email' })).toBeOnTheScreen();
  expect(screen.queryByLabelText('Nhập lại mật khẩu')).toBeNull();
  expect(screen.queryByLabelText('Mật khẩu')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Đến đăng nhập' }));
  expect(screen.getByLabelText('Email').props.value).toBe('new@example.com');
  expect(screen.getByLabelText('Mật khẩu').props.value).toBe('');
  expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeOnTheScreen();
});

test('đăng ký bằng email đã xác nhận nhận phản hồi giả lập và hiển thị thông báo trung lập', async () => {
  const user = { id: 'obfuscated-user', aud: 'authenticated', created_at: '', app_metadata: {}, user_metadata: {}, identities: [] };
  jest.mocked(supabase.auth.signUp).mockResolvedValue({ data: { user, session: null }, error: null });
  await render(<App />);
  await fireEvent.press(screen.getByRole('button', { name: 'Tạo tài khoản' }));
  await fireEvent.changeText(screen.getByLabelText('Email'), 'existing@example.com');
  await fireEvent.changeText(screen.getByLabelText('Mật khẩu'), 'new-password');
  await fireEvent.changeText(screen.getByLabelText('Nhập lại mật khẩu'), 'new-password');
  await fireEvent.press(screen.getByRole('button', { name: 'Đăng ký' }));
  expect(await screen.findByText('Nếu existing@example.com đủ điều kiện đăng ký, bạn sẽ nhận được email xác nhận. Hãy kiểm tra hộp thư và thư rác. Nếu đã có tài khoản, vui lòng đăng nhập hoặc đặt lại mật khẩu.')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Đến đăng nhập' })).toBeOnTheScreen();
  expect(screen.queryByText('Đã có phiên đăng nhập')).toBeNull();
});

test('link xác nhận mở lại form đăng nhập mà không tự đăng nhập', async () => {
  await render(<App />);
  await fireEvent.press(screen.getByRole('button', { name: 'Tạo tài khoản' }));
  await act(async () => {
    for (const [, handle] of jest.mocked(Linking.addEventListener).mock.calls) {
      handle({ url: 'littlesteps://auth/confirm-email?code=example' });
    }
  });
  expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeOnTheScreen();
  expect(screen.queryByLabelText('Mật khẩu mới')).toBeNull();
  expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled();
});

test('mở ứng dụng từ liên kết xác nhận hết hạn chỉ báo lỗi ở màn hình đăng nhập', async () => {
  jest.mocked(Linking.getInitialURL).mockResolvedValue('littlesteps://auth/confirm-email#error=access_denied');
  try {
    await render(<App />);
    expect(await screen.findByText('Liên kết xác nhận không hợp lệ hoặc đã hết hạn.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeOnTheScreen();
    expect(screen.queryByLabelText('Mật khẩu mới')).toBeNull();
    expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled();
  } finally {
    jest.mocked(Linking.getInitialURL).mockResolvedValue(null);
  }
});

test('mở tab Tài khoản, đọc hồ sơ theo UID và về form đăng nhập khi đăng xuất', async () => {
  const user = { id: 'profile-test-user', email: 'test@example.com', aud: 'authenticated', created_at: '', app_metadata: {}, user_metadata: {} };
  jest.mocked(supabase.auth.getSession).mockResolvedValue({
    data: { session: { access_token: 'test-access', refresh_token: 'test-refresh', token_type: 'bearer', expires_in: 3600, user } }, error: null,
  });
  const eq = jest.fn().mockResolvedValue({ data: [{ user_id: user.id, display_name: 'Hồ sơ thử', time_zone: 'Asia/Ho_Chi_Minh' }], error: null });
  const select = jest.fn(() => ({ eq }));
  (supabase.from as jest.Mock).mockReturnValue({ select });
  jest.mocked(supabase.auth.signOut).mockImplementation(async () => {
    jest.mocked(supabase.auth.onAuthStateChange).mock.calls[0][0]('SIGNED_OUT', null);
    return { error: null };
  });

  await render(<App />);
  await fireEvent.press(await screen.findByRole('button', { name: /^Tài khoản, tab/ }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Đọc hồ sơ' }));
  expect(supabase.from).toHaveBeenCalledWith('profiles');
  expect(eq).toHaveBeenCalledWith('user_id', user.id);
  expect(await screen.findByText('Hồ sơ thử')).toBeOnTheScreen();
  expect(screen.getByText('Asia/Ho_Chi_Minh')).toBeOnTheScreen();
  expect(screen.queryByText(/profile-test-user/)).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Đăng xuất' }));
  expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  expect(screen.queryByText(/Hồ sơ thử/)).toBeNull();
  expect(screen.getByLabelText('Email')).toBeOnTheScreen();
});
