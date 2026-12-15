import React from 'react';
import { View, ViewProps, StyleSheet } from 'react-native';
import { BENTO, COLORS, RADIUS, SHADOWS, SPACING, useAppTheme } from '../../theme';

export interface AppCardProps extends ViewProps {
  tone?: keyof typeof BENTO;
  backgroundColor?: string;
  borderColor?: string;
  padding?: number;
}

/**
 * Khung thẻ (Card) bo góc hiện đại dùng chung cho Trang chủ,
 * Form nhập vận động và Lịch nhắc.
 */
export const AppCard: React.FC<AppCardProps> = ({
  tone = 'plain',
  backgroundColor = BENTO[tone],
  borderColor = tone === 'plain' ? COLORS.divider : 'transparent',
  padding,
  style,
  children,
  ...rest
}) => {
  const { responsive } = useAppTheme();
  const effectivePadding = padding ?? (responsive.isSmallScreen ? SPACING.lg : SPACING.xl);

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor,
          borderColor,
          padding: effectivePadding,
        },
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: RADIUS.xl,
    boxShadow: SHADOWS.card,
    borderWidth: 1,
    marginBottom: SPACING.md,
  },
});
