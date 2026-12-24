import { HStack, Link, ProgressView, Text, VStack } from '@expo/ui/swift-ui';
import {
  containerBackground,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  tint,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import type { WidgetEnvironment } from 'expo-widgets';
import type { LittleStepsWidgetProps } from './widget-props';

/**
 * Giao diện widget trên iOS (WidgetKit, vẽ qua @expo/ui/swift-ui).
 *
 * LƯU Ý: directive 'widget' khiến Babel biến hàm này thành chuỗi để chạy trong
 * runtime riêng của widget. Bên trong chỉ được dùng `props`, `env`, các component/
 * modifier của @expo/ui và JS chuẩn; không gọi hàm hay hằng số khác của app.
 *
 * Cỡ nhỏ (systemSmall) chỉ cho phép một link cho cả widget (widgetURL), nên chạm vào
 * sẽ mở Trang chủ. Cỡ vừa (systemMedium) đặt hai chỉ số cạnh nhau, chạm từng ô (Link).
 */
export function littleStepsWidgetLayout(props: LittleStepsWidgetProps, env: WidgetEnvironment) {
  'widget';
  const colors = {
    background: '#FAFAF3',
    title: '#103728',
    text: '#39594D',
    muted: '#526659',
    activity: '#24643F',
    water: '#235978',
  };
  const fullWidth = frame({ maxWidth: 10000, alignment: 'leading' });

  if (!props.signedIn) {
    return (
      <VStack
        alignment="leading"
        spacing={6}
        modifiers={[fullWidth, containerBackground(colors.background, 'widget'), widgetURL(props.links.auth)]}
      >
        <Text modifiers={[font({ size: 16, weight: 'bold' }), foregroundStyle(colors.title)]}>LittleSteps</Text>
        <Text modifiers={[font({ size: 13 }), foregroundStyle(colors.text)]}>Đăng nhập để xem tiến độ hôm nay</Text>
      </VStack>
    );
  }

  const now = env.date ? env.date.getTime() : Date.now();
  const stale = now >= props.validUntil;
  const small = env.widgetFamily === 'systemSmall';

  function metricBlock(title: string, metric: LittleStepsWidgetProps['activity'], color: string) {
    const value = stale ? 'chưa cập nhật' : metric.valueText;
    const percent = !stale && metric.percentText ? ` · ${metric.percentText}` : '';
    const hint = stale ? '' : metric.hintText;
    return (
      <VStack alignment="leading" spacing={3} modifiers={[fullWidth]}>
        <Text modifiers={[font({ size: small ? 11 : 13, weight: 'semibold' }), foregroundStyle(color), lineLimit(1)]}>
          {title}
        </Text>
        <Text modifiers={[font({ size: small ? 13 : 16, weight: 'bold' }), foregroundStyle(colors.title), lineLimit(1)]}>
          {`${value}${percent}`}
        </Text>
        {!stale && metric.progress >= 0 ? (
          <ProgressView value={metric.progress} modifiers={[tint(color)]} />
        ) : null}
        {!small && hint ? (
          <Text modifiers={[font({ size: 10 }), foregroundStyle(colors.muted), lineLimit(1)]}>{hint}</Text>
        ) : null}
      </VStack>
    );
  }

  const header = (
    <VStack alignment="leading" spacing={1} modifiers={[fullWidth]}>
      <Text modifiers={[font({ size: small ? 13 : 15, weight: 'bold' }), foregroundStyle(colors.title), lineLimit(1)]}>
        {small ? 'Hôm nay' : 'LittleSteps · Hôm nay'}
      </Text>
      <Text modifiers={[font({ size: 10 }), foregroundStyle(colors.muted), lineLimit(1)]}>
        {stale ? 'Mở app để cập nhật' : props.updatedText}
      </Text>
    </VStack>
  );

  if (small) {
    return (
      <VStack
        alignment="leading"
        spacing={8}
        modifiers={[fullWidth, containerBackground(colors.background, 'widget'), widgetURL(props.links.home)]}
      >
        {header}
        {metricBlock('Vận động', props.activity, colors.activity)}
        {metricBlock('Nước uống', props.water, colors.water)}
      </VStack>
    );
  }

  return (
    <VStack alignment="leading" spacing={10} modifiers={[fullWidth, containerBackground(colors.background, 'widget')]}>
      <Link destination={props.links.home}>{header}</Link>
      <HStack alignment="top" spacing={14} modifiers={[fullWidth]}>
        <Link destination={props.links.activity}>{metricBlock('Vận động', props.activity, colors.activity)}</Link>
        <Link destination={props.links.water}>{metricBlock('Nước uống', props.water, colors.water)}</Link>
      </HStack>
    </VStack>
  );
}
