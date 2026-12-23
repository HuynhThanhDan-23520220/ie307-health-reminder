import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, useWindowDimensions } from 'react-native';
import { FONT_SIZES, FontSizeVariant, SPACING } from './tokens';


export interface ResponsiveMetrics {
  width: number;
  height: number;
  isSmallScreen: boolean;          // Màn hình nhỏ (< 360dp)
  isTabletOrLarge: boolean;        // Màn hình lớn / Tablet (>= 768dp)
  horizontalPadding: number;       // Padding lề ngang tự động theo màn hình
  contentMaxWidth: number;         // Giới hạn độ rộng nội dung trên màn hình lớn
  useTwoColumnRow: boolean;        // Tự động xếp 2 cột hay 1 cột tùy độ rộng màn hình
}

export interface LayoutContextValue {
  fontsLoaded: boolean;
  reduceMotion: boolean;
  responsive: ResponsiveMetrics;
  getFontSize: (variant?: FontSizeVariant) => number;
  getLineHeight: (variant?: FontSizeVariant) => number;
}

const LayoutContext = createContext<LayoutContextValue | undefined>(undefined);

export const LayoutProvider: React.FC<{ children: React.ReactNode; fontsLoaded?: boolean }> = ({
  children, fontsLoaded = false,
}) => {
  const { width, height, fontScale } = useWindowDimensions();

  // Chờ thiết bị trả lời rồi mới bật hiệu ứng. Nếu người dùng vừa đổi cài đặt,
  // ưu tiên sự kiện mới nhất thay vì kết quả truy vấn ban đầu.
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    let useInitialValue = true;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', enabled => {
      useInitialValue = false;
      setReduceMotion(enabled);
    });
    AccessibilityInfo.isReduceMotionEnabled()
      .then(enabled => {
        if (useInitialValue) setReduceMotion(enabled);
      })
      .catch(() => { /* Giữ giao diện tĩnh nếu máy không hỗ trợ. */ });
    return () => {
      useInitialValue = false;
      subscription?.remove();
    };
  }, []);

  const value = useMemo<LayoutContextValue>(() => {
    const isSmallScreen = width < 360;
    const isTabletOrLarge = width >= 768;

    // Nếu màn hình quá nhỏ hoặc người dùng đang để cỡ chữ hệ thống quá to (> 1.25x),
    // tự động chuyển hàng 2 cột thành 1 cột dọc để không bị tràn chữ
    const useTwoColumnRow = !isSmallScreen && fontScale <= 1.25;

    // Điều chỉnh nhẹ kích thước chữ trên màn hình nhỏ để giao diện gọn gàng
    const screenScaleFactor = isSmallScreen ? 0.94 : 1.0;

    const getFontSize = (variant: FontSizeVariant = 'body'): number => {
      return Math.round(FONT_SIZES[variant] * screenScaleFactor);
    };

    const getLineHeight = (variant: FontSizeVariant = 'body'): number => {
      return Math.ceil(getFontSize(variant) * (variant === 'clock' ? 1.2 : 1.45));
    };

    return {
      fontsLoaded,
      reduceMotion,
      responsive: {
        width,
        height,
        isSmallScreen,
        isTabletOrLarge,
        horizontalPadding: isSmallScreen ? SPACING.md : SPACING.xl,
        contentMaxWidth: isTabletOrLarge ? 680 : width,
        useTwoColumnRow,
      },
      getFontSize,
      getLineHeight,
    };
  }, [width, height, fontScale, fontsLoaded, reduceMotion]);

  return <LayoutContext.Provider value={value}>{children}</LayoutContext.Provider>;
};

export const useAppTheme = (): LayoutContextValue => {
  const context = useContext(LayoutContext);
  if (!context) {
    throw new Error('useAppTheme phải được sử dụng bên trong <LayoutProvider>');
  }
  return context;
};
