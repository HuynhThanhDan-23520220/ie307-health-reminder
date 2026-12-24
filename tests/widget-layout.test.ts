import { littleStepsWidgetLayout as androidLayout } from '../src/features/widget/LittleStepsWidget.android';
import { littleStepsWidgetLayout as iosLayout } from '../src/features/widget/LittleStepsWidget.ios';
import { NO_PROGRESS, toWidgetProps, WIDGET_LINKS, type LittleStepsWidgetProps } from '../src/features/widget/widget-props';
import type { WidgetSnapshot } from '../src/features/widget/widget-data';

/**
 * Hàm vẽ widget có directive 'widget' nên Babel biến nó thành chuỗi; trên máy thật chuỗi
 * này chạy trong runtime riêng của widget, nơi component và modifier của @expo/ui là biến
 * toàn cục. Test chạy lại chuỗi đó với các bản giả lập để kiểm tra nội dung hiển thị.
 */
type Node = { type: string; props: Record<string, unknown> };
type Modifier = { modifier: string; args: unknown[] };

const ANDROID_NAMES = ['Column', 'Row', 'Text', 'Spacer', 'LinearProgressIndicator', 'background', 'cornerRadius',
  'fillMaxSize', 'fillMaxWidth', 'height', 'openURL', 'padding', 'paddingAll', 'width'];
const IOS_NAMES = ['VStack', 'HStack', 'Text', 'Link', 'ProgressView', 'containerBackground', 'font', 'foregroundStyle',
  'frame', 'lineLimit', 'tint', 'widgetURL'];
const COMPONENTS = new Set(['Column', 'Row', 'Text', 'Spacer', 'LinearProgressIndicator', 'VStack', 'HStack', 'Link', 'ProgressView']);

function loadLayout(source: unknown, allowed: string[]) {
  expect(typeof source).toBe('string');
  const used = new Set<string>();
  const stubs: Record<string, unknown> = {
    _jsx: (type: string, props: Record<string, unknown>) => ({ type, props }),
    _jsxs: (type: string, props: Record<string, unknown>) => ({ type, props }),
  };
  for (const name of allowed) {
    stubs[name] = COMPONENTS.has(name) ? name : (...args: unknown[]) => ({ modifier: name, args });
  }
  const scope = new Proxy(stubs, {
    has: (_target, key) => typeof key === 'string' && !(key in globalThis),
    get: (target, key) => {
      if (typeof key !== 'string') return undefined;
      used.add(key);
      if (!(key in target)) throw new Error(`Widget dùng biến ngoài danh sách cho phép: ${key}`);
      return target[key];
    },
  });
  const factory = new Function('scope', `with (scope) { return (${source as string}); }`);
  const layout = factory(scope) as (props: LittleStepsWidgetProps, env?: unknown) => Node;
  return { render: (props: LittleStepsWidgetProps, env?: unknown) => layout(props, env), used };
}

function children(node: Node): Node[] {
  const value = node.props.children;
  return (Array.isArray(value) ? value : [value]).flat(Infinity)
    .filter((child): child is Node => child !== null && typeof child === 'object');
}
function walk(node: Node): Node[] {
  return [node, ...children(node).flatMap(walk)];
}
function texts(node: Node) {
  return walk(node).filter(n => n.type === 'Text').map(n => String(n.props.children));
}
function urls(node: Node) {
  const fromModifiers = walk(node).flatMap(n => (n.props.modifiers as Modifier[] | undefined) ?? [])
    .filter(m => m.modifier === 'openURL' || m.modifier === 'widgetURL').map(m => m.args[0]);
  const fromLinks = walk(node).filter(n => n.type === 'Link').map(n => n.props.destination);
  return [...fromModifiers, ...fromLinks];
}
function progressValues(node: Node) {
  return walk(node).filter(n => n.type === 'LinearProgressIndicator' || n.type === 'ProgressView')
    .map(n => n.props.progress ?? n.props.value);
}

const NOW = new Date('2026-12-23T07:05:00Z');
const snapshot = (patch: Partial<WidgetSnapshot> = {}): WidgetSnapshot => ({
  userId: 'u', dateKey: '2026-12-23', validUntil: new Date('2026-12-23T17:00:00Z').getTime(),
  activityMinutes: 25, activityGoal: 30, waterMl: 1250, waterGoal: 2000, updatedAt: NOW.getTime(), ...patch,
});

beforeEach(() => jest.useFakeTimers({ now: NOW }));
afterEach(() => jest.useRealTimers());

describe('toWidgetProps', () => {
  test('tính chữ, phần trăm và giới hạn thanh tiến độ trong 0–1', () => {
    const props = toWidgetProps(snapshot({ activityMinutes: 45 }));
    expect(props.signedIn).toBe(true);
    expect(props.activity).toEqual({ valueText: '45/30 phút', progress: 1, percentText: '150%', hintText: 'Đã đạt mục tiêu' });
    expect(props.water).toEqual({ valueText: '1.250/2.000 ml', progress: 0.625, percentText: '63%', hintText: 'Còn 750 ml' });
    expect(props.updatedText).toMatch(/^Cập nhật \d{2}:\d{2}$/);
    expect(props.links).toEqual(WIDGET_LINKS);
  });

  test('chưa đặt mục tiêu thì không có thanh tiến độ', () => {
    expect(toWidgetProps(snapshot({ waterGoal: null })).water)
      .toEqual({ valueText: '1.250 ml', progress: NO_PROGRESS, percentText: '', hintText: 'Chưa đặt mục tiêu' });
  });

  test('chưa đăng nhập thì không mang số liệu nào', () => {
    const props = toWidgetProps(null);
    expect(props).toMatchObject({ signedIn: false, validUntil: 0, updatedText: '' });
    expect(props.activity.valueText).toBe('');
    expect(props.water.valueText).toBe('');
  });

  // Bộ chuyển kiểu native của Expo (AnyTypeConverter) ném NullArgumentException khi gặp
  // null → createWidget/updateSnapshot thất bại và widget báo "No layout found".
  test.each([
    ['chưa đăng nhập', null],
    ['đủ mục tiêu', snapshot()],
    ['chưa đặt mục tiêu', snapshot({ activityGoal: null, waterGoal: null })],
  ])('props gửi xuống native không chứa null (%s)', (_label, input) => {
    const findNull = (value: unknown, path: string): string | null => {
      if (value === null || value === undefined) return path;
      if (typeof value === 'object') {
        for (const [key, child] of Object.entries(value)) {
          const found = findNull(child, `${path}.${key}`);
          if (found) return found;
        }
      }
      return null;
    };
    expect(findNull(toWidgetProps(input), 'props')).toBeNull();
  });
});

describe('giao diện widget Android', () => {
  const { render, used } = loadLayout(androidLayout, ANDROID_NAMES);

  test('hiện tiến độ vận động, nước và link cho từng vùng chạm', () => {
    const tree = render(toWidgetProps(snapshot()));
    expect(texts(tree)).toEqual(expect.arrayContaining([
      '🌱 LittleSteps', 'Cập nhật 14:05',
      '🏃 Vận động', '· Còn 5 phút', '25/30 phút', '83%',
      '💧 Nước uống', '· Còn 750 ml', '1.250/2.000 ml', '63%',
    ]));
    expect(progressValues(tree)).toEqual([25 / 30, 0.625]);
    expect(urls(tree)).toEqual([WIDGET_LINKS.home, WIDGET_LINKS.activity, WIDGET_LINKS.water]);
  });

  test('chưa đăng nhập: chỉ mời đăng nhập, chạm mở tab Tài khoản', () => {
    const tree = render(toWidgetProps(null));
    expect(texts(tree)).toEqual(['🌱', 'LittleSteps', 'Đăng nhập để xem tiến độ hôm nay', 'Chạm để đăng nhập']);
    expect(urls(tree)).toEqual([WIDGET_LINKS.auth]);
  });

  test('số liệu của ngày cũ thì không hiện số và thanh tiến độ', () => {
    const tree = render(toWidgetProps(snapshot({ validUntil: NOW.getTime() - 1 })));
    expect(texts(tree)).toEqual(expect.arrayContaining([
      'Mở app để cập nhật', '· Chưa cập nhật hôm nay', '—',
    ]));
    expect(texts(tree)).not.toContain('25/30 phút');
    expect(progressValues(tree)).toEqual([]);
  });

  test('chưa đặt mục tiêu nước thì chỉ có thanh tiến độ vận động', () => {
    const tree = render(toWidgetProps(snapshot({ waterGoal: null })));
    expect(texts(tree)).toEqual(expect.arrayContaining(['1.250 ml', '· Chưa đặt mục tiêu']));
    expect(progressValues(tree)).toEqual([25 / 30]);
  });

  test('chỉ dùng component/modifier đã có trong runtime của widget', () => {
    // Biến ngoài danh sách sẽ làm loadLayout ném lỗi khi vẽ; ở đây kiểm tra thêm
    // các tên thực sự được dùng đều nằm trong danh sách cho phép.
    render(toWidgetProps(null));
    expect([...used].every(name => name.startsWith('_jsx') || ANDROID_NAMES.includes(name))).toBe(true);
  });
});

describe('giao diện widget iOS', () => {
  const { render } = loadLayout(iosLayout, IOS_NAMES);

  test('cỡ vừa: chạm từng dòng mở đúng màn hình', () => {
    const tree = render(toWidgetProps(snapshot()), { widgetFamily: 'systemMedium', date: NOW });
    expect(texts(tree)).toEqual(expect.arrayContaining([
      'LittleSteps · Hôm nay', 'Vận động', '25/30 phút · 83%', 'Còn 5 phút',
      'Nước uống', '1.250/2.000 ml · 63%', 'Còn 750 ml',
    ]));
    expect(urls(tree)).toEqual([WIDGET_LINKS.home, WIDGET_LINKS.activity, WIDGET_LINKS.water]);
    expect(progressValues(tree)).toEqual([25 / 30, 0.625]);
  });

  test('cỡ nhỏ: một link cho cả widget, mở Trang chủ', () => {
    const tree = render(toWidgetProps(snapshot()), { widgetFamily: 'systemSmall', date: NOW });
    expect(texts(tree)).toEqual(expect.arrayContaining(['Hôm nay', 'Vận động', '25/30 phút · 83%']));
    expect(urls(tree)).toEqual([WIDGET_LINKS.home]);
  });

  test('dùng giờ do hệ thống đưa vào (env.date) để nhận ra ngày cũ', () => {
    const tomorrow = new Date('2026-12-24T01:00:00Z');
    const tree = render(toWidgetProps(snapshot()), { widgetFamily: 'systemMedium', date: tomorrow });
    expect(texts(tree)).toContain('Mở app để cập nhật');
    expect(progressValues(tree)).toEqual([]);
  });

  test('chưa đăng nhập: chạm mở tab Tài khoản', () => {
    const tree = render(toWidgetProps(null), { widgetFamily: 'systemMedium' });
    expect(texts(tree)).toContain('Đăng nhập để xem tiến độ hôm nay');
    expect(urls(tree)).toEqual([WIDGET_LINKS.auth]);
  });
});
