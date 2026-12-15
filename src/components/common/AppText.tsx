import React from 'react';
import { Text, TextProps, StyleSheet } from 'react-native';
import { COLORS, FONTS, FontSizeVariant, useAppTheme } from '../../theme';

export interface AppTextProps extends TextProps {
  variant?: FontSizeVariant;
  color?: string;
  weight?: 'normal' | '500' | '600' | 'bold';
  align?: 'auto' | 'left' | 'right' | 'center';
}

/**
 * Typography Component chuẩn cho toàn dự án:
 * Tự động đồng bộ font size & line height theo kích thước màn hình.
 */
export const AppText: React.FC<AppTextProps> = ({
  variant = 'body',
  color = COLORS.textPrimary,
  weight = 'normal',
  align = 'auto',
  style,
  children,
  ...rest
}) => {
  const { getFontSize, getLineHeight, fontsLoaded } = useAppTheme();
  const family = variant === 'clock' ? FONTS.clock : FONTS[weight];

  return (
    <Text
      maxFontSizeMultiplier={2}
      style={[
        styles.base,
        {
          fontSize: getFontSize(variant),
          lineHeight: getLineHeight(variant),
          color,
          ...(fontsLoaded ? { fontFamily: family } : { fontWeight: weight }),
          textAlign: align,
        },
        style,
      ]}
      {...rest}
    >
      {children}
    </Text>
  );
};

// Giữ alias để tương thích nếu TV3/TV4 gọi AccessibleText
export const AccessibleText = AppText;

const styles = StyleSheet.create({
  base: {
    flexShrink: 1,
  },
});
