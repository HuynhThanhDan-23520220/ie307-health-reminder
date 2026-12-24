import React from 'react';
import {
  ScrollView,
  View,
  StyleSheet,
  KeyboardAvoidingView,
  ViewStyle,
  StyleProp,
  type ScrollViewInstance,
} from 'react-native';
import { HeaderHeightContext } from '@react-navigation/elements';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, SPACING, useAppTheme } from '../../theme';
import { ScreenHeading } from './ScreenHeading';

export interface ScreenContainerProps {
  children: React.ReactNode;
  scrollable?: boolean;
  title?: string;
  home?: boolean;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  /** Tham chiếu tới ScrollView bên trong, để màn hình tự cuộn tới một vị trí (vd. khung sửa lịch nhắc). */
  scrollRef?: React.Ref<ScrollViewInstance>;
}

/**
 * Khung bố cục màn hình thích ứng (Responsive Screen Container)
 * Dùng chung cho toàn bộ màn hình của TV1, TV2, TV3, TV4.
 */
export const ScreenContainer: React.FC<ScreenContainerProps> = ({
  children,
  scrollable = true,
  title,
  home,
  style,
  contentContainerStyle,
  scrollRef,
}) => {
  const { responsive } = useAppTheme();

  // Khi đăng nhập hoặc đặt lại mật khẩu, màn hình tự chừa chỗ cho cả hai mép.
  const headerHeight = React.useContext(HeaderHeightContext) ?? 0;
  const tabHeight = React.useContext(BottomTabBarHeightContext) ?? 0;

  const innerContent = (
    <View
      style={[
        styles.responsiveFrame,
        {
          maxWidth: responsive.contentMaxWidth,
          paddingHorizontal: responsive.horizontalPadding,
        },
        contentContainerStyle,
      ]}
    >
      {title && <ScreenHeading title={title} home={home} />}
      {children}
    </View>
  );

  return (
    <SafeAreaView style={[styles.safeArea, style]} edges={{
      top: headerHeight ? 'off' : 'additive',
      bottom: tabHeight ? 'off' : 'additive',
      left: 'additive',
      right: 'additive',
    }}>
      <KeyboardAvoidingView
        style={styles.flexOne}
        keyboardVerticalOffset={headerHeight}
        // Android edge-to-edge also needs explicit keyboard avoidance.
        behavior="padding"
      >
        {scrollable ? (
          <ScrollView
            ref={scrollRef}
            style={styles.flexOne}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="none"
          >
            {innerContent}
          </ScrollView>
        ) : (
          <View style={[styles.flexOne, styles.scrollContent]}>{innerContent}</View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  flexOne: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    paddingVertical: SPACING.md,
  },
  responsiveFrame: {
    width: '100%',
    flexGrow: 1,
  },
});
