import { Column, LinearProgressIndicator, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import {
  background,
  cornerRadius,
  fillMaxSize,
  fillMaxWidth,
  height,
  openURL,
  padding,
  paddingAll,
  width,
} from '@expo/ui/jetpack-compose/modifiers';
import type { LittleStepsWidgetProps } from './widget-props';

/**
 * Giao diện widget trên Android (Jetpack Glance, vẽ qua @expo/ui/jetpack-compose).
 *
 * Bố cục: tiêu đề + giờ cập nhật, rồi hai ô "Vận động" và "Nước uống". Mỗi ô có nền
 * nhạt theo màu chỉ số, số liệu chữ lớn, phần trăm, thanh tiến độ và dòng gợi ý.
 * Toàn bộ nội dung được căn giữa theo chiều dọc để widget cao hơn vẫn cân đối.
 *
 * LƯU Ý: directive 'widget' khiến Babel biến hàm này thành chuỗi để chạy trong
 * runtime riêng của widget. Bên trong chỉ được dùng `props`, các component/modifier
 * của @expo/ui và JS chuẩn; không gọi hàm hay hằng số khác của app.
 */
export function littleStepsWidgetLayout(props: LittleStepsWidgetProps) {
  'widget';
  const colors = {
    background: '#FAFAF3',
    title: '#103728',
    text: '#39594D',
    muted: '#6B7F73',
    activity: '#24643F',
    activitySoft: '#E8F4EA',
    activityTrack: '#CFE6D4',
    water: '#235978',
    waterSoft: '#E6F1F8',
    waterTrack: '#CBE1EF',
  };

  if (!props.signedIn) {
    return (
      <Column
        horizontalAlignment="center"
        verticalAlignment="center"
        modifiers={[fillMaxSize(), background(colors.background), cornerRadius(24), paddingAll(16), openURL(props.links.auth)]}
      >
        <Text style={{ fontSize: 28 }}>🌱</Text>
        <Spacer modifiers={[height(6)]} />
        <Text color={colors.title} maxLines={1} style={{ fontSize: 17, fontWeight: 'bold' }}>LittleSteps</Text>
        <Spacer modifiers={[height(4)]} />
        <Text color={colors.text} maxLines={2} style={{ fontSize: 13, textAlign: 'center' }}>
          Đăng nhập để xem tiến độ hôm nay
        </Text>
        <Spacer modifiers={[height(10)]} />
        <Column modifiers={[background(colors.activity), cornerRadius(16), padding(14, 6, 14, 6)]}>
          <Text color="#FFFFFF" maxLines={1} style={{ fontSize: 12, fontWeight: 'bold' }}>Chạm để đăng nhập</Text>
        </Column>
      </Column>
    );
  }

  const stale = Date.now() >= props.validUntil;

  function metricTile(
    icon: string,
    title: string,
    metric: LittleStepsWidgetProps['activity'],
    color: string,
    soft: string,
    track: string,
    url: string,
  ) {
    const showBar = !stale && metric.progress >= 0;
    const hint = stale ? 'Chưa cập nhật hôm nay' : metric.hintText;
    return (
      <Column modifiers={[fillMaxWidth(), background(soft), cornerRadius(16), padding(12, 8, 12, 9), openURL(url)]}>
        <Row verticalAlignment="center" modifiers={[fillMaxWidth()]}>
          <Text color={color} maxLines={1} style={{ fontSize: 12, fontWeight: 'bold' }}>{`${icon} ${title}`}</Text>
          {hint ? <Spacer modifiers={[width(6)]} /> : null}
          {hint ? <Text color={colors.muted} maxLines={1} style={{ fontSize: 11 }}>{`· ${hint}`}</Text> : null}
        </Row>
        <Spacer modifiers={[height(2)]} />
        <Row verticalAlignment="bottom" modifiers={[fillMaxWidth()]}>
          <Text color={colors.title} maxLines={1} style={{ fontSize: 19, fontWeight: 'bold' }}>
            {stale ? '—' : metric.valueText}
          </Text>
          {!stale && metric.percentText ? <Spacer modifiers={[width(8)]} /> : null}
          {!stale && metric.percentText ? (
            <Text color={color} maxLines={1} style={{ fontSize: 14, fontWeight: 'bold' }}>{metric.percentText}</Text>
          ) : null}
        </Row>
        {showBar ? <Spacer modifiers={[height(6)]} /> : null}
        {showBar ? (
          <LinearProgressIndicator
            progress={metric.progress}
            color={color}
            trackColor={track}
            modifiers={[fillMaxWidth(), height(6), cornerRadius(3)]}
          />
        ) : null}
      </Column>
    );
  }

  return (
    <Column
      horizontalAlignment="start"
      verticalAlignment="center"
      modifiers={[fillMaxSize(), background(colors.background), cornerRadius(24), paddingAll(12)]}
    >
      <Row verticalAlignment="center" modifiers={[fillMaxWidth(), padding(4, 0, 4, 0), openURL(props.links.home)]}>
        <Text color={colors.title} maxLines={1} style={{ fontSize: 15, fontWeight: 'bold' }}>🌱 LittleSteps</Text>
        <Spacer modifiers={[width(8)]} />
        <Text color={colors.muted} maxLines={1} style={{ fontSize: 11 }}>
          {stale ? 'Mở app để cập nhật' : props.updatedText}
        </Text>
      </Row>
      <Spacer modifiers={[height(8)]} />
      {metricTile('🏃', 'Vận động', props.activity, colors.activity, colors.activitySoft, colors.activityTrack, props.links.activity)}
      <Spacer modifiers={[height(8)]} />
      {metricTile('💧', 'Nước uống', props.water, colors.water, colors.waterSoft, colors.waterTrack, props.links.water)}
    </Column>
  );
}
