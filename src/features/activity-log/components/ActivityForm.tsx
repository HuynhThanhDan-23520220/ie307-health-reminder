import { useCallback, useEffect, useRef, useState } from "react";
import { View, TextInput, Pressable, ScrollView, Keyboard, KeyboardAvoidingView, Dimensions, Platform, type TextInputInstance, type ScrollViewInstance } from "react-native";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AppCard, AppText, AppButton } from "../../../components";
import { COLORS, SPACING, RADIUS } from "../../../theme";
import { activitySchema, ActivityInput } from "../activitySchema";

const DURATION_CHIPS = [10, 15, 30];
const pad2 = (n: number) => String(n).padStart(2, "0");

type Props = {
  initial?: Partial<ActivityInput>;
  submitLabel: string;
  onSubmit: (values: ActivityInput) => Promise<void>; // ném lỗi nếu lưu thất bại
  onCancel?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
};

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
        ...(minWidth !== undefined ? { minWidth } : {}),
        maxWidth: "100%",
        paddingVertical: SPACING.sm,
        paddingHorizontal: SPACING.lg,
        justifyContent: "center",
        borderRadius: RADIUS.full,
        borderWidth: 1,
        borderColor: selected ? COLORS.primary : COLORS.border,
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
        borderWidth: 1, borderColor: COLORS.border,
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
  const box = {
    borderWidth: 1.5, borderColor: valid ? COLORS.border : COLORS.danger,
    borderRadius: RADIUS.md, backgroundColor: COLORS.surface,
    fontSize: 28, fontWeight: "700", color: COLORS.textPrimary,
    textAlign: "center", minHeight: 56,
  } as const;

  return (
    <View style={{ gap: SPACING.md }}>
      <AppText variant="bodySmall" color={COLORS.textSecondary} align="center">
        Ngày / Tháng / Năm
      </AppText>
      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACING.sm }}>
        <TextInput ref={dayInput} style={[box, { flex: 1 }]} keyboardType="number-pad" maxFontSizeMultiplier={1.3}
          value={f.d} onChangeText={update("d", 2)} onFocus={() => focusField(dayInput.current)()} accessibilityLabel="Ngày" />
        <AppText variant="title" weight="bold">/</AppText>
        <TextInput ref={monthInput} style={[box, { flex: 1 }]} keyboardType="number-pad" maxFontSizeMultiplier={1.3}
          value={f.mo} onChangeText={update("mo", 2)} onFocus={() => focusField(monthInput.current)()} accessibilityLabel="Tháng" />
        <AppText variant="title" weight="bold">/</AppText>
        <TextInput ref={yearInput} style={[box, { flex: 1.6 }]} keyboardType="number-pad" maxFontSizeMultiplier={1.3}
          value={f.y} onChangeText={update("y", 4)} onFocus={() => focusField(yearInput.current)()} accessibilityLabel="Năm" />
      </View>

      <AppText variant="bodySmall" color={COLORS.textSecondary} align="center" textBreakStrategy="simple">
        Giờ : Phút (24 giờ)
      </AppText>
      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACING.sm, justifyContent: "center" }}>
        <TextInput ref={hourInput} style={[box, { width: 90 }]} keyboardType="number-pad" maxFontSizeMultiplier={1.3}
          value={f.h} onChangeText={update("h", 2)} onFocus={() => focusField(hourInput.current)()} accessibilityLabel="Giờ" />
        <AppText variant="title" weight="bold">:</AppText>
        <TextInput ref={minuteInput} style={[box, { width: 90 }]} keyboardType="number-pad" maxFontSizeMultiplier={1.3}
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

export default function ActivityForm({ initial, submitLabel, onSubmit, onCancel, onDirtyChange }: Props) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const durationInput = useRef<TextInputInstance>(null);
  const noteInput = useRef<TextInputInstance>(null);
  const focusedInput = useRef<TextInputInstance | null>(null);
  const scrollOffset = useRef(0);
  const keyboardTop = useRef<number | null>(null);

  const { control, handleSubmit, formState: { errors, isDirty, isSubmitting } } = useForm<ActivityInput>({
    resolver: zodResolver(activitySchema),
    defaultValues: {
      durationMinutes: initial?.durationMinutes ?? 30,
      occurredAt: initial?.occurredAt ?? new Date(),
      note: initial?.note ?? "",
    },
  });

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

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
    const showSubscription = Keyboard.addListener("keyboardDidShow", (event) => {
      const screenY = event.endCoordinates.screenY;
      keyboardTop.current = screenY > 0 ? screenY : (Dimensions.get("screen").height - event.endCoordinates.height);
      requestAnimationFrame(() => requestAnimationFrame(scrollFocusedInputIntoView));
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
    requestAnimationFrame(() => requestAnimationFrame(scrollFocusedInputIntoView));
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
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: SPACING.xxxl }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        onScroll={(event) => { scrollOffset.current = event.nativeEvent.contentOffset.y; }}
        scrollEventThrottle={16}
      >
      {/* Thời lượng */}
      <AppCard style={{ gap: SPACING.md }}>
        <AppText variant="subtitle" weight="bold">Bạn vận động bao lâu?</AppText>
        <Controller
          control={control}
          name="durationMinutes"
          render={({ field: { value, onChange } }) => {
            const num = Number.isFinite(value) ? value : 0;
            return (
              <View style={{ gap: SPACING.md }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <RoundButton label="−" a11y="Giảm 5 phút" onPress={() => onChange(Math.max(1, num - 5))} />
                  <View style={{ alignItems: "center", flexShrink: 1 }}>
                    <TextInput
                      ref={durationInput}
                      keyboardType="number-pad"
                      maxFontSizeMultiplier={1.5}
                      value={Number.isFinite(value) ? String(value) : ""}
                      onChangeText={(t) => onChange(t === "" ? NaN : Number(t.replace(/[^0-9]/g, "")))}
                      onFocus={() => focusField(durationInput.current)()}
                      accessibilityLabel="Thời lượng vận động, đơn vị phút"
                      style={{ fontSize: 44, fontWeight: "800", color: COLORS.textPrimary, textAlign: "center", minWidth: 100 }}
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

      {/* Thời điểm */}
      <AppCard style={{ gap: SPACING.md }}>
        <AppText variant="subtitle" weight="bold">Bạn vận động lúc nào?</AppText>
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
      <AppCard style={{ gap: SPACING.md }}>
        <AppText variant="subtitle" weight="bold">Ghi chú (không bắt buộc)</AppText>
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
                padding: SPACING.md, fontSize: 17, minHeight: 80,
                color: COLORS.textPrimary, backgroundColor: COLORS.surface,
                textAlignVertical: "top",
              }}
            />
          )}
        />
        {errors.note && <AppText color={COLORS.danger}>{errors.note.message}</AppText>}
      </AppCard>

      {submitError && (
        <AppCard backgroundColor={COLORS.dangerLight} borderColor={COLORS.danger}>
          <AppText color={COLORS.danger} weight="600">{submitError}</AppText>
        </AppCard>
      )}

      <AppButton
        title={submitError ? "Thử lại" : submitLabel}
        variant="primary"
        loading={isSubmitting}
        onPress={() => { void handleSubmit(submit)(); }}
        style={{ marginBottom: SPACING.md }}
      />

      {onCancel && <AppButton title="Hủy" variant="outline" onPress={onCancel} />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
