import type { ReactNode } from 'react';
import { useCallback, useEffect, useRef, useState } from "react";
import { View, TextInput, Pressable, ScrollView, Keyboard, Dimensions, Platform, type TextInputInstance, type ScrollViewInstance } from "react-native";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AppCard, AppText, AppButton } from "../../../components";
import Timer from "lucide-react-native/icons/timer";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import PencilLine from "lucide-react-native/icons/pencil-line";
import Check from "lucide-react-native/icons/check";
import Footprints from "lucide-react-native/icons/footprints";
import PersonStanding from "lucide-react-native/icons/person-standing";
import type { LucideIcon } from "lucide-react-native";
import { COLORS, SPACING, RADIUS, FONTS, useAppTheme } from "../../../theme";
import { activitySchema, ActivityInput, ActivityType, ACTIVITY_TYPE_LABELS, activityTypeSchema } from "../activitySchema";

const DURATION_CHIPS = [10, 15, 30];
const pad2 = (n: number) => String(n).padStart(2, "0");
const LIGHT_MOVEMENTS: { title: string; detail: string; minutes: number; type: ActivityType; note: string; icon: LucideIcon }[] = [
  { title: "Thả lỏng vai", detail: "Kéo nhẹ tay ngang ngực, đổi bên tùy sức.", minutes: 2, type: "stretch", note: "Thả lỏng vai", icon: PersonStanding },
  { title: "Vươn vai", detail: "Vươn tay lên cao thoải mái rồi thả lỏng.", minutes: 5, type: "stretch", note: "Vươn vai", icon: PersonStanding },
  { title: "Đi bộ giải lao", detail: "Đi bộ nhẹ trong phòng hoặc hành lang.", minutes: 5, type: "walk", note: "Đi bộ giải lao", icon: Footprints },
];

type Props = {
  header?: ReactNode;
  initial?: Partial<ActivityInput>;
  submitLabel: string;
  onSubmit: (values: ActivityInput) => Promise<void>; // ném lỗi nếu lưu thất bại
  onCancel?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  markDirtyOnMount?: boolean;
};

function FieldHeading({ icon: Icon, title }: { icon: LucideIcon; title: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: SPACING.sm }}>
      <Icon size={21} color={COLORS.primary} accessible={false} />
      <AppText variant="subtitle" weight="bold" style={{ flexShrink: 1 }}>{title}</AppText>
    </View>
  );
}

function Chip({
  label,
  selected,
  onPress,
  minWidth,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  minWidth?: number | `${number}%`;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      style={{
        minHeight: 48,
        ...(minWidth !== undefined ? { minWidth } : { flexGrow: 1 }),
        maxWidth: "100%",
        paddingVertical: SPACING.sm,
        paddingHorizontal: minWidth ? SPACING.lg : SPACING.sm,
        justifyContent: "center",
        borderRadius: RADIUS.full,
        borderWidth: 1,
        borderColor: selected ? COLORS.primary : COLORS.divider,
        backgroundColor: selected ? COLORS.primary : COLORS.surface,
      }}
    >
      <AppText
        weight="600"
        align="center"
        textBreakStrategy="simple"
        color={selected ? COLORS.textOnPrimary : COLORS.textPrimary}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

function RoundButton({ label, a11y, onPress }: { label: string; a11y: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={{
        width: 52, height: 52, borderRadius: 26,
        borderWidth: 1, borderColor: COLORS.divider,
        backgroundColor: COLORS.surface,
        alignItems: "center", justifyContent: "center",
      }}
    >
      <AppText variant="heading" weight="bold" color={COLORS.primary}>{label}</AppText>
    </Pressable>
  );
}

function parseFields(f: { d: string; mo: string; y: string; h: string; mi: string }): Date | null {
  const d = Number(f.d), mo = Number(f.mo), y = Number(f.y), h = Number(f.h), mi = Number(f.mi);
  if ([f.d, f.mo, f.y, f.h, f.mi].some((s) => s === "")) return null;
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || h > 23 || mi > 59) return null;
  const date = new Date(y, mo - 1, d, h, mi);
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return date;
}

function DateTimeField({ value, onChange, focusField }: {
  value: Date;
  onChange: (d: Date) => void;
  focusField: (input: TextInputInstance | null) => () => void;
}) {
  const { responsive, fontsLoaded } = useAppTheme();
  const toFields = (v: Date) => ({
    d: pad2(v.getDate()), mo: pad2(v.getMonth() + 1), y: String(v.getFullYear()),
    h: pad2(v.getHours()), mi: pad2(v.getMinutes()),
  });
  const [f, setF] = useState(() => toFields(value));
  const dayInput = useRef<TextInputInstance>(null);
  const monthInput = useRef<TextInputInstance>(null);
  const yearInput = useRef<TextInputInstance>(null);
  const hourInput = useRef<TextInputInstance>(null);
  const minuteInput = useRef<TextInputInstance>(null);

  const update = (key: keyof typeof f, max: number) => (t: string) => {
    const next = { ...f, [key]: t.replace(/[^0-9]/g, "").slice(0, max) };
    setF(next);
    onChange(parseFields(next) ?? new Date(NaN)); // NaN => Zod chặn khi bấm Lưu
  };

  const valid = parseFields(f) !== null;
  // Cho ô nhập co theo hàng, tránh để trình duyệt lấy chiều rộng mặc định của input.
  const box = {
    minWidth: 0, width: 0,
    borderWidth: 1.5, borderColor: valid ? COLORS.border : COLORS.danger,
    borderRadius: RADIUS.md, backgroundColor: COLORS.surface,
    fontSize: responsive.isSmallScreen ? 18 : 20, paddingHorizontal: 0,
    ...(fontsLoaded ? { fontFamily: FONTS.clock } : { fontWeight: "700" as const }),
    color: COLORS.textPrimary,
    textAlign: "center", minHeight: 48,
  } as const;

  return (
    <View style={{ gap: SPACING.sm }}>
      <AppText variant="bodySmall" color={COLORS.textSecondary} align="center">
        Ngày / Tháng / Năm
      </AppText>
      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACING.xs }}>
        <TextInput ref={dayInput} style={[box, { flex: 1 }]} keyboardType="number-pad" maxFontSizeMultiplier={1.3}
          value={f.d} onChangeText={update("d", 2)} onFocus={() => focusField(dayInput.current)()} accessibilityLabel="Ngày" />
        <TextInput ref={monthInput} style={[box, { flex: 1 }]} keyboardType="number-pad" maxFontSizeMultiplier={1.3}
          value={f.mo} onChangeText={update("mo", 2)} onFocus={() => focusField(monthInput.current)()} accessibilityLabel="Tháng" />
        <TextInput ref={yearInput} style={[box, { flex: 1.8 }]} keyboardType="number-pad" maxFontSizeMultiplier={1.3}
          value={f.y} onChangeText={update("y", 4)} onFocus={() => focusField(yearInput.current)()} accessibilityLabel="Năm" />
      </View>

      <AppText variant="bodySmall" color={COLORS.textSecondary} align="center" textBreakStrategy="simple">
        Giờ : Phút (24 giờ)
      </AppText>
      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACING.sm, justifyContent: "center" }}>
        <TextInput ref={hourInput} style={[box, { flex: 1, maxWidth: 100 }]} keyboardType="number-pad" maxFontSizeMultiplier={1.3}
          value={f.h} onChangeText={update("h", 2)} onFocus={() => focusField(hourInput.current)()} accessibilityLabel="Giờ" />
        <TextInput ref={minuteInput} style={[box, { flex: 1, maxWidth: 100 }]} keyboardType="number-pad" maxFontSizeMultiplier={1.3}
          value={f.mi} onChangeText={update("mi", 2)} onFocus={() => focusField(minuteInput.current)()} accessibilityLabel="Phút" />
      </View>

      {!valid && (
        <AppText color={COLORS.danger}>
          Ngày giờ chưa hợp lệ, kiểm tra lại (giờ 0-23, phút 0-59).
        </AppText>
      )}

      <View style={{ alignItems: "center" }}>
        <Chip
          label="Đặt về bây giờ"
          minWidth="60%"
          onPress={() => {
            const now = new Date();
            setF(toFields(now));
            onChange(now);
          }}
        />
      </View>
    </View>
  );
}

export default function ActivityForm({ header, initial, submitLabel, onSubmit, onCancel, onDirtyChange, markDirtyOnMount = false }: Props) {
  const { responsive, fontsLoaded } = useAppTheme();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const initialScrollDone = useRef(false);
  const durationInput = useRef<TextInputInstance>(null);
  const noteInput = useRef<TextInputInstance>(null);
  const focusedInput = useRef<TextInputInstance | null>(null);
  const scrollOffset = useRef(0);
  const keyboardTop = useRef<number | null>(null);
  const { control, handleSubmit, setValue, formState: { errors, isDirty, isSubmitting } } = useForm<ActivityInput>({
    resolver: zodResolver(activitySchema),
    defaultValues: {
      activityType: initial?.activityType ?? "other",
      durationMinutes: initial?.durationMinutes ?? 30,
      occurredAt: initial?.occurredAt ?? new Date(),
      note: initial?.note ?? "",
    },
  });

  useEffect(() => {
    onDirtyChange?.(isDirty || markDirtyOnMount);
  }, [isDirty, markDirtyOnMount, onDirtyChange]);

  useEffect(() => {
    if (!onCancel || !fontsLoaded) return;
    let secondFrame: number | undefined;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        scrollRef.current?.scrollToEnd({ animated: false });
      });
    });
    return () => {
      cancelAnimationFrame(firstFrame);
      if (secondFrame !== undefined) cancelAnimationFrame(secondFrame);
    };
  }, [fontsLoaded, onCancel]);

  const scrollFocusedInputIntoView = useCallback(() => {
    const input = focusedInput.current;
    const bottomEdge = keyboardTop.current;
    if (!input || bottomEdge === null) return;

    input.measureInWindow((_x, y, _width, height) => {
      const overlap = y + height + SPACING.md - bottomEdge;
      if (overlap > 0) {
        scrollRef.current?.scrollTo({ y: scrollOffset.current + overlap, animated: true });
      }
    });
  }, []);

  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const showSubscription = Keyboard.addListener("keyboardDidShow", (event) => {
      keyboardTop.current = event.endCoordinates.screenY > 0
        ? event.endCoordinates.screenY
        : Dimensions.get("screen").height - event.endCoordinates.height;
      requestAnimationFrame(scrollFocusedInputIntoView);
    });
    const hideSubscription = Keyboard.addListener("keyboardDidHide", () => {
      keyboardTop.current = null;
    });
    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, [scrollFocusedInputIntoView]);

  const focusField = (input: TextInputInstance | null) => () => {
    focusedInput.current = input;
    if (Platform.OS === "ios" && keyboardTop.current !== null) requestAnimationFrame(scrollFocusedInputIntoView);
  };

  const submit = async (values: ActivityInput) => {
    setSubmitError(null);
    try {
      await onSubmit(values);
    } catch (e: any) {
      console.log("Lỗi lưu:", e);
      setSubmitError(`Chưa lưu được: ${e?.message ?? "lỗi không rõ"}. Dữ liệu của bạn vẫn còn, hãy thử lại.`);
    }
  };

  return (
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: SPACING.xxxl }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        scrollsChildToFocus={Platform.OS === "android"}
        onScroll={(event) => { scrollOffset.current = event.nativeEvent.contentOffset.y; }}
        scrollEventThrottle={16}
        onContentSizeChange={() => {
          if ((!markDirtyOnMount && !onCancel) || initialScrollDone.current) return;
          initialScrollDone.current = true;
          requestAnimationFrame(() => requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: false })));
        }}
      >
      {header}
      {/* Thời lượng */}
      <AppCard tone="mint" padding={SPACING.md} style={{ gap: SPACING.sm }}>
        <FieldHeading icon={Timer} title="Bạn vận động bao lâu?" />
        <Controller
          control={control}
          name="durationMinutes"
          render={({ field: { value, onChange } }) => {
            const num = Number.isFinite(value) ? value : 0;
            return (
              <View style={{ gap: SPACING.sm }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <RoundButton label="−" a11y="Giảm 5 phút" onPress={() => onChange(Math.max(1, num - 5))} />
                  <View style={{ alignItems: "center", flex: 1 }}>
                    <TextInput
                      ref={durationInput}
                      keyboardType="number-pad"
                      maxFontSizeMultiplier={1.5}
                      value={Number.isFinite(value) ? String(value) : ""}
                      onChangeText={(t) => onChange(t === "" ? NaN : Number(t.replace(/[^0-9]/g, "")))}
                      onFocus={() => focusField(durationInput.current)()}
                      accessibilityLabel="Thời lượng vận động, đơn vị phút"
                      style={{
                        // Số phút có thể lên tới bốn chữ số trên màn hình nhỏ.
                        fontSize: num >= 1000 ? (responsive.isSmallScreen ? 26 : 30) : 38,
                        ...(fontsLoaded ? { fontFamily: FONTS.clock } : { fontWeight: "800" }),
                        color: COLORS.primary, textAlign: "center", width: "100%", padding: 0,
                      }}
                    />
                    <AppText color={COLORS.textSecondary}>phút</AppText>
                  </View>
                  <RoundButton label="+" a11y="Tăng 5 phút" onPress={() => onChange(Math.min(1440, num + 5))} />
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm }}>
                  {DURATION_CHIPS.map((m) => (
                    <Chip key={m} label={`${m} phút`} selected={num === m} onPress={() => onChange(m)} />
                  ))}
                </View>
              </View>
            );
          }}
        />
        {errors.durationMinutes && <AppText color={COLORS.danger}>{errors.durationMinutes.message}</AppText>}
      </AppCard>

      {/* Loại vận động: nguồn ghi nhận được xác định bởi luồng gọi, không nhập trên form. */}
      <AppCard tone="plain" padding={SPACING.md} style={{ gap: SPACING.sm }}>
        <FieldHeading icon={Footprints} title="Loại vận động" />
        <Controller control={control} name="activityType" render={({ field: { value, onChange } }) => (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm }}>
            {activityTypeSchema.options.map(type => (
              <Chip key={type} label={ACTIVITY_TYPE_LABELS[type]} selected={value === type} onPress={() => onChange(type)} />
            ))}
          </View>
        )} />
        {errors.activityType && <AppText color={COLORS.danger}>{errors.activityType.message}</AppText>}
      </AppCard>

      {/* Thời điểm */}
      <AppCard tone="plain" padding={SPACING.md} style={{ gap: SPACING.sm }}>
        <FieldHeading icon={CalendarDays} title="Bạn vận động lúc nào?" />
        <Controller
          control={control}
          name="occurredAt"
          render={({ field: { value, onChange } }) => (
            <DateTimeField value={value instanceof Date ? value : new Date()} onChange={onChange} focusField={focusField} />
          )}
        />
        {errors.occurredAt && <AppText color={COLORS.danger}>{errors.occurredAt.message}</AppText>}
      </AppCard>

      {/* Ghi chú */}
      <AppCard tone="sky" padding={SPACING.md} style={{ gap: SPACING.sm }}>
        <FieldHeading icon={PencilLine} title="Ghi chú (không bắt buộc)" />
        <Controller
          control={control}
          name="note"
          render={({ field: { value, onChange } }) => (
            <TextInput
              ref={noteInput}
              value={value ?? ""}
              onChangeText={onChange}
              onFocus={() => focusField(noteInput.current)()}
              multiline
              maxFontSizeMultiplier={1.5}
              placeholder="Ví dụ: đi bộ quanh công viên"
              placeholderTextColor={COLORS.textMuted}
              style={{
                borderWidth: 1.5, borderColor: COLORS.border, borderRadius: RADIUS.md,
                padding: SPACING.md, fontSize: 16, minHeight: 64,
                color: COLORS.textPrimary, backgroundColor: COLORS.surface,
                textAlignVertical: "top",
              }}
            />
          )}
        />
        {errors.note && <AppText color={COLORS.danger}>{errors.note.message}</AppText>}
      </AppCard>

      {!onCancel && <AppCard tone="plain" padding={SPACING.md} style={{ gap: SPACING.sm }}>
        <FieldHeading icon={PersonStanding} title="Gợi ý vận động nhẹ" />
        <AppText variant="bodySmall" color={COLORS.textSecondary}>
          Chọn một gợi ý để điền nhanh vào form. Dừng lại nếu thấy khó chịu.
        </AppText>
        {LIGHT_MOVEMENTS.map(({ title, detail, minutes, type, note, icon: Icon }) => (
          <View key={title} style={{ flexDirection: "row", alignItems: "center", gap: SPACING.sm,
            borderWidth: 1, borderColor: COLORS.divider, borderRadius: RADIUS.md, padding: SPACING.sm }}>
            <Icon size={22} color={COLORS.primary} accessible={false} />
            <View style={{ flex: 1, minWidth: 0, gap: SPACING.xs }}>
              <AppText weight="600">{title}</AppText>
              <AppText variant="bodySmall" color={COLORS.textSecondary}>{detail}</AppText>
            </View>
            <AppButton title="Chọn" variant="outline" onPress={() => {
              setValue("activityType", type, { shouldDirty: true });
              setValue("durationMinutes", minutes, { shouldDirty: true });
              setValue("note", note, { shouldDirty: true });
            }} style={{ width: 82, minHeight: 40, flexGrow: 0, flexShrink: 0,
              paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs }} />
          </View>
        ))}
      </AppCard>}

      {submitError && (
        <AppCard backgroundColor={COLORS.dangerLight} borderColor={COLORS.danger}>
          <AppText color={COLORS.danger} weight="600">{submitError}</AppText>
        </AppCard>
      )}

      {/* Khi đủ rộng, đặt hai thao tác cùng hàng để không phải cuộn thêm khi sửa. */}
      <View style={{ flexDirection: onCancel && responsive.useTwoColumnRow ? "row" : "column", gap: SPACING.sm }}>
        <AppButton
          title={submitError ? "Thử lại" : submitLabel}
          variant="primary"
          icon={Check}
          loading={isSubmitting}
          onPress={() => { void handleSubmit(submit)(); }}
          style={onCancel && responsive.useTwoColumnRow ? { flex: 1 } : undefined}
        />
        {onCancel && (
          <AppButton
            title="Hủy"
            variant="outline"
            onPress={onCancel}
            style={responsive.useTwoColumnRow ? { flex: 1 } : undefined}
          />
        )}
      </View>
      </ScrollView>
  );
}
