// LittleSteps dùng xanh đậm cho chữ và thao tác chính, màu sáng làm nền thẻ.
export const COLORS = {
  primary: '#084B35',
  primaryLight: '#E4F3DA',
  primarySoft: '#B9E76A',
  primaryDark: '#063927',
  accent: '#945020',
  accentLight: '#FFE4CB',
  accentSoft: '#FFBC89',
  butter: '#FFE482',

  emerald: '#24643F',
  emeraldLight: '#E5F5E9',
  hydration: '#235978',
  hydrationLight: '#E0F0FA',

  success: '#21633F',
  successLight: '#E5F5E9',
  warning: '#834112',
  warningLight: '#FFF2C2',
  danger: '#AE3036',
  dangerLight: '#FFE9E7',

  background: '#FAFAF3',
  surface: '#FFFFFF',
  surfaceMuted: '#EAF0E6',
  textPrimary: '#103728',
  textSecondary: '#39594D',
  textMuted: '#526659',
  textOnPrimary: '#FFFFFF',
  border: '#829588',
  divider: '#DAE5D9',
} as const;

export const FONTS = {
  normal: 'BeVietnamPro_400Regular',
  '500': 'BeVietnamPro_500Medium',
  '600': 'BeVietnamPro_600SemiBold',
  bold: 'BeVietnamPro_700Bold',
  clock: 'DMSans_700Bold',
} as const;

export const BENTO = {
  plain: COLORS.surface,
  mint: COLORS.primaryLight,
  peach: COLORS.accentLight,
  sky: COLORS.hydrationLight,
  butter: COLORS.butter,
} as const;

export const SHADOWS = {
  card: '0px 2px 3px rgba(6,57,39,0.04), 0px 5px 14px rgba(6,57,39,0.05)',
  action: '0px 3px 8px rgba(6,57,39,0.12)',
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const RADIUS = {
  sm: 10,
  md: 14,
  lg: 16,
  xl: 20,
  xxl: 24,
  full: 9999,
} as const;

export const FONT_SIZES = {
  caption: 12,
  bodySmall: 14,
  body: 15,
  subtitle: 17,
  title: 20,
  heading: 26,
  hero: 32,
  clock: 48,
} as const;

export type FontSizeVariant = keyof typeof FONT_SIZES;

export const MIN_TOUCH_TARGET_SIZE = 48;
