import React, { ComponentRef, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  Modal, NativeScrollEvent, NativeSyntheticEvent, Pressable,
  ScrollView, StyleSheet, useWindowDimensions, View,
} from 'react-native';
import Clock from 'lucide-react-native/icons/clock';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import { Meadow } from '../../../components/common/Meadow';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { AppButton, AppText } from '../../../components';
import { COLORS, FONTS, FONT_SIZES, MIN_TOUCH_TARGET_SIZE, RADIUS, SPACING, useAppTheme } from '../../../theme';

const ROW = MIN_TOUCH_TARGET_SIZE;
const pad = (n: number) => String(n).padStart(2, '0');

interface Dimensions {
  screenHeight: number;
  screenWidth: number;
  fontScale: number;
  insetTop?: number;
  insetBottom?: number;
}

// Reserve space for the title, preview, column labels and buttons before sizing the wheels.
export function computePickerLayout({
  screenHeight, screenWidth, fontScale, insetTop = 0, insetBottom = 0,
}: Dimensions) {
  const small = screenWidth < 360;
  const stacked = small || fontScale > 1.25;
  const line = (size: number, cap = 2) =>
    Math.ceil(Math.round(size * (small ? 0.94 : 1)) * 1.35 * Math.min(fontScale, cap));
  const availableHeight = screenHeight - insetTop - insetBottom - 2 * SPACING.lg;
  const header = line(FONT_SIZES.subtitle) + line(FONT_SIZES.hero, 1.4) + SPACING.xs;
  const button = Math.max(ROW, line(FONT_SIZES.body) + 2 * (SPACING.sm + 3));
  const footer = stacked ? 2 * button + SPACING.sm : button;
  const spacing = 2 * SPACING.xl + 3 * SPACING.md;
  const room = availableHeight - header - line(FONT_SIZES.caption) - footer - spacing;
  const visibleRows = room >= 5 * ROW ? 5 : room >= 3 * ROW ? 3 : 0;
  const verticalPadding = Math.floor(visibleRows / 2) * ROW;
  return {
    stacked, availableHeight, visibleRows, verticalPadding, selectionBandTop: verticalPadding,
    wheelHeight: visibleRows * ROW, mode: visibleRows ? 'wheel' : 'stepper',
  };
}

type Layout = ReturnType<typeof computePickerLayout>;
type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;

interface ColumnProps {
  unit: 'giờ' | 'phút';
  value: number;
  layout: Layout;
  onSelect: (value: number) => void;
  onMoving: (moving: boolean) => void;
}

/**
 * Bánh xe quay vòng như báo thức iPhone: danh sách số được lặp lại nhiều vòng (24 giờ × 5, 60 phút × 3).
 * Dừng ở vòng nào thì lặng lẽ chuyển về đúng số đó ở VÒNG GIỮA. Các vòng giống hệt nhau nên mắt không thấy,
 * và phía trên/dưới luôn còn số để kéo tiếp.
 */
const LOOPS = { giờ: 5, phút: 3 } as const;
/** Chờ bánh xe đứng yên hẳn rồi mới chuyển vòng, để không cắt ngang đà cuộn. */
const RECENTER_DELAY_MS = 80;
const wrap = (index: number, count: number) => ((index % count) + count) % count;

/** Vòng phụ: chỉ để nhìn và chạm, không vẽ lại khi đổi số và ẩn với trình đọc màn hình (tránh đọc trùng). */
const SpareLoop = React.memo(function SpareLoop({ count, onPick }: { count: number; onPick: (value: number) => void }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: count }, (_, index) => (
        <Pressable key={index} accessible={false} style={styles.item} onPress={() => onPick(index)}>
          <AppText variant="subtitle" color={COLORS.textSecondary} style={styles.digits}>{pad(index)}</AppText>
        </Pressable>
      ))}
    </View>
  );
});

function TimeColumn({ unit, value, layout, onSelect, onMoving }: ColumnProps) {
  const count = unit === 'giờ' ? 24 : 60;
  const loops = LOOPS[unit];
  const middle = Math.floor(loops / 2) * count;
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const [initialOffset] = useState(() => ({ x: 0, y: (middle + value) * ROW }));
  const releaseFrame = useRef<number | null>(null);
  const recenterTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelRelease = useCallback(() => {
    if (releaseFrame.current !== null) cancelAnimationFrame(releaseFrame.current);
    if (recenterTimer.current !== null) clearTimeout(recenterTimer.current);
    releaseFrame.current = null;
    recenterTimer.current = null;
  }, []);
  // Resizing can unmount a wheel mid-drag, before its native end event.
  useEffect(() => () => {
    cancelRelease();
    onMoving(false);
  }, [cancelRelease, onMoving]);

  const moveToMiddle = useCallback((next: number) => {
    list.current?.scrollTo?.({ y: (middle + next) * ROW, animated: false });
  }, [middle]);

  const pick = useCallback((next: number) => {
    cancelRelease();
    moveToMiddle(next);
    onSelect(next);
    onMoving(false);
  }, [cancelRelease, moveToMiddle, onMoving, onSelect]);

  if (layout.mode === 'stepper') {
    return (
      <View style={styles.stepper}>
        {[-1, 1].map(delta => (
          <Pressable
            key={delta}
            accessibilityRole="button"
            accessibilityLabel={`${delta < 0 ? 'Giảm' : 'Tăng'} ${unit}`}
            accessibilityValue={{ text: pad(value) }}
            style={styles.stepButton}
            onPress={() => onSelect(wrap(value + delta, count))}
          >
            <AppText weight="bold" color={COLORS.primary}>{delta < 0 ? '−' : '+'}</AppText>
          </Pressable>
        ))}
      </View>
    );
  }

  const begin = () => {
    cancelRelease();
    onMoving(true);
  };

  const beginDrag = (event?: ScrollEvent) => {
    begin();
    // Vuốt liên tục, chưa kịp dừng để về vòng giữa: gần hết danh sách thì lùi/tiến đúng số vòng chẵn.
    const y = event?.nativeEvent?.contentOffset?.y;
    if (y === undefined) return;
    const index = Math.round(y / ROW);
    if (index >= count / 2 && index < (loops - 0.5) * count) return;
    const shift = middle - Math.floor(index / count) * count;
    list.current?.scrollTo?.({ y: y + shift * ROW, animated: false });
  };

  const finish = (offset: number) => {
    cancelRelease();
    const index = Math.round(offset / ROW);
    const next = wrap(index, count);
    onSelect(next);
    onMoving(false);
    if (index !== middle + next) {
      recenterTimer.current = setTimeout(() => {
        recenterTimer.current = null;
        moveToMiddle(next);
      }, RECENTER_DELAY_MS);
    }
  };

  const endDrag = ({ nativeEvent }: ScrollEvent) => {
    const offset = nativeEvent.contentOffset.y;
    if (!nativeEvent.velocity?.y) return finish(offset);
    // Give native momentum a frame to take over. A fling at the boundary may never start it.
    cancelRelease();
    releaseFrame.current = requestAnimationFrame(() => finish(offset));
  };

  return (
    <ScrollView
      ref={list}
      accessibilityLabel={`Danh sách ${unit}`}
      style={styles.wheel}
      contentOffset={initialOffset}
      contentContainerStyle={{ paddingVertical: layout.verticalPadding }}
      onContentSizeChange={() => moveToMiddle(value)}
      showsVerticalScrollIndicator={false}
      snapToInterval={ROW}
      decelerationRate="fast"
      onScrollBeginDrag={beginDrag}
      onScrollEndDrag={endDrag}
      onMomentumScrollBegin={begin}
      onMomentumScrollEnd={event => finish(event.nativeEvent.contentOffset.y)}
    >
      {Array.from({ length: loops }, (_, loop) => loop * count !== middle
        ? <SpareLoop key={loop} count={count} onPick={pick} />
        : (
          <View key={loop}>
            {Array.from({ length: count }, (_item, index) => {
              const selected = index === value;
              return (
                <Pressable
                  key={index}
                  accessibilityRole="button"
                  accessibilityLabel={`${pad(index)} ${unit}`}
                  accessibilityState={{ selected }}
                  style={styles.item}
                  onPress={() => pick(index)}
                >
                  <AppText
                    variant="subtitle"
                    weight={selected ? 'bold' : 'normal'}
                    color={selected ? COLORS.primary : COLORS.textSecondary}
                    style={styles.digits}
                  >
                    {pad(index)}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        ))}
    </ScrollView>
  );
}

interface PickerProps {
  accessibilityLabel?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

// Each opening mounts a fresh draft. Late scroll events can only update the old dialog.
function TimeDialog({ value, onChange, onClose }: PickerProps & { onClose: () => void }) {
  const { fontsLoaded, reduceMotion } = useAppTheme();
  const [hh, mm] = value.split(':');
  const [hour, setHour] = useState(Number(hh));
  const [minute, setMinute] = useState(Number(mm));
  const [hourMoving, setHourMoving] = useState(false);
  const [minuteMoving, setMinuteMoving] = useState(false);
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useContext(SafeAreaInsetsContext);
  const layout = computePickerLayout({
    screenWidth: width, screenHeight: height, fontScale,
    insetTop: insets?.top, insetBottom: insets?.bottom,
  });
  const time = `${pad(hour)}:${pad(minute)}`;
  const compact = layout.mode === 'stepper';
  const button = layout.stacked ? styles.full : styles.column;
  const content = (
    <View style={styles.sheet}>
      <View style={styles.header}>
        <AppText variant="subtitle" weight="600" align="center">
          {width / fontScale < 260 ? 'Chọn giờ' : 'Chọn giờ nhắc (24 giờ)'}
        </AppText>
        <AppText variant="hero" weight="bold" color={COLORS.primary}
          style={[styles.digits, fontsLoaded && { fontFamily: FONTS.clock }]} maxFontSizeMultiplier={1.4}>
          {time}
        </AppText>
      </View>
      <View style={styles.row}>
        <AppText variant="caption" align="center" style={styles.column}>Giờ</AppText>
        <View style={styles.separator} />
        <AppText variant="caption" align="center" style={styles.column}>Phút</AppText>
      </View>
      <View style={[styles.row, !compact && { height: layout.wheelHeight }]}>
        {!compact && <View pointerEvents="none" style={[styles.band, { top: layout.selectionBandTop }]} />}
        <TimeColumn unit="giờ" layout={layout} value={hour} onSelect={setHour} onMoving={setHourMoving} />
        <AppText align="center" weight="bold" style={styles.separator}>:</AppText>
        <TimeColumn unit="phút" layout={layout} value={minute} onSelect={setMinute} onMoving={setMinuteMoving} />
      </View>
      <View style={[styles.actions, !layout.stacked && styles.row]}>
        <AppButton title="Hủy" variant="outline" debounceMs={0} style={button} onPress={onClose} />
        <AppButton
          title="Xác nhận"
          debounceMs={0}
          style={button}
          disabled={!compact && (hourMoving || minuteMoving)}
          onPress={() => { onChange(time); onClose(); }}
        />
      </View>
    </View>
  );

  return (
    <Modal transparent animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={onClose} testID="reminder-time-picker-modal">
      <View style={[styles.backdrop, { paddingTop: insets?.top, paddingBottom: insets?.bottom }]}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.card, { maxHeight: layout.availableHeight }]}>
          {compact ? <ScrollView>{content}</ScrollView> : content}
        </View>
      </View>
    </Modal>
  );
}

export function ReminderTimePicker({ value, onChange, disabled = false, accessibilityLabel = 'Chọn giờ nhắc' }: PickerProps) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.picker}>
      <Pressable
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityValue={{ text: value }}
        accessibilityHint="Mở bộ chọn giờ và phút theo định dạng 24 giờ"
        accessibilityState={{ disabled, expanded: open }}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.trigger, { opacity: disabled ? 0.55 : pressed ? 0.8 : 1 }]}
      >
        <View pointerEvents="none" style={styles.hills}>
          <Meadow />
        </View>
        <AppText variant="bodySmall" weight="600" color={COLORS.hydration} align="center">
          Giờ địa phương (24 giờ)
        </AppText>
        <View style={styles.clockRow}>
          <Clock size={26} color={COLORS.primary} accessible={false} />
          <AppText variant="clock" weight="bold" style={styles.digits} maxFontSizeMultiplier={1.4}>
            {value}
          </AppText>
          <ChevronRight size={26} color={COLORS.primary} accessible={false} />
        </View>
      </Pressable>
      {open && <TimeDialog value={value} onChange={onChange} onClose={() => setOpen(false)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { marginTop: SPACING.sm },
  trigger: {
    backgroundColor: COLORS.hydrationLight, borderRadius: RADIUS.xl, overflow: 'hidden',
    paddingTop: SPACING.md, paddingBottom: SPACING.xxl, alignItems: 'center',
  },
  // Giữ phần đồi phía dưới để không che giờ khi người dùng tăng cỡ chữ.
  hills: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 34 },
  clockRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.md },
  digits: { fontVariant: ['tabular-nums'] },
  backdrop: {
    flex: 1, backgroundColor: 'rgba(6, 57, 39, 0.45)', justifyContent: 'flex-end',
    alignItems: 'center',
  },
  card: { width: '100%', maxWidth: 440, backgroundColor: COLORS.background, borderTopLeftRadius: RADIUS.xxl, borderTopRightRadius: RADIUS.xxl, overflow: 'hidden' },
  sheet: { padding: SPACING.xl, gap: SPACING.md },
  header: { alignItems: 'center', gap: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center' },
  column: { flex: 1 },
  // Giới hạn vùng cuộn theo chiều cao hàng để các số không đè lên tiêu đề và nút bấm.
  wheel: { flex: 1, alignSelf: 'stretch', minHeight: 0 },
  full: { width: '100%' },
  separator: { width: 24 },
  band: {
    position: 'absolute', left: 0, right: 0, height: ROW, backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primarySoft, borderTopWidth: 1, borderBottomWidth: 1, borderRadius: RADIUS.sm,
  },
  item: { height: ROW, justifyContent: 'center', alignItems: 'center' },
  stepper: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: SPACING.xs },
  stepButton: {
    minWidth: ROW, minHeight: ROW, borderWidth: 1, borderColor: COLORS.border,
    backgroundColor: COLORS.primaryLight, borderRadius: RADIUS.full, justifyContent: 'center', alignItems: 'center',
  },
  actions: { gap: SPACING.sm },
});
