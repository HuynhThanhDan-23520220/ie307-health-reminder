import React, { useState } from 'react';
import { StyleSheet, TextInput, TextInputProps } from 'react-native';
import { COLORS, FONTS, RADIUS, SPACING, useAppTheme } from '../../theme';

export function AppInput({ style, onFocus, onBlur, editable, ...props }: TextInputProps) {
  const [focused, setFocused] = useState(false);
  const { fontsLoaded } = useAppTheme();
  return (
    <TextInput
      placeholderTextColor={COLORS.textMuted}
      selectionColor={COLORS.primary}
      {...props}
      editable={editable}
      onFocus={event => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={event => {
        setFocused(false);
        onBlur?.(event);
      }}
      style={[
        styles.input,
        fontsLoaded && styles.font,
        focused && styles.focused,
        editable === false && styles.disabled,
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: 52,
    fontSize: 16,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  font: { fontFamily: FONTS.normal },
  // Giữ nguyên độ dày viền để ô nhập không nhảy khi mở bàn phím.
  focused: { borderColor: COLORS.primary, backgroundColor: COLORS.background },
  disabled: { backgroundColor: COLORS.surfaceMuted, color: COLORS.textMuted },
});
