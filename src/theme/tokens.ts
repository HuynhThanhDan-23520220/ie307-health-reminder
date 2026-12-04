/**
 * ============================================================================
 * DESIGN SYSTEM & TOKENS
 * Cảm hứng đồng hồ để bàn: nền trắng ngà, chữ đen mực, cam đậm cho hành động chính
 * ============================================================================
 */

export const COLORS = {
  // Màu chủ đạo: Cam đậm (hành động chính & trạng thái tới giờ nghỉ)
  primary: '#C83E0B',
  primaryLight: '#FBECE5',
  primarySoft: '#E6BFB0',
  primaryDark: '#9A2E07',

  // Màu nhấn đồng bộ với cam đậm
  accent: '#C83E0B',
  accentLight: '#FBECE5',
  accentSoft: '#E6BFB0',

  // Alias giữ tương thích các import cũ
  emerald: '#166534',
  emeraldLight: '#E7F5EC',
  hydration: '#C83E0B',
  hydrationLight: '#FBECE5',

  // Màu trạng thái
  success: '#166534',
  successLight: '#E7F5EC',
  warning: '#B45309',
  warningLight: '#FEF3C7',
  danger: '#B91C1C',
  dangerLight: '#FDECEC',

  // Màu nền & Bề mặt (Trắng ngà & Trắng sạch)
  background: '#F6F3EC',
  surface: '#FFFFFF',
  surfaceMuted: '#ECE7DC',

  // Màu chữ (Tương phản rõ trên nền trắng ngà / trắng)
  textPrimary: '#141413',
  textSecondary: '#524E47',
  textMuted: '#6B665D',
  textOnPrimary: '#FFFFFF',

  // Viền & phân cách
  border: '#CFC9BC',
  divider: '#DED9CE',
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
  md: 12,
  lg: 16,
  xl: 20,
  full: 9999,
} as const;

export const FONT_SIZES = {
  caption: 12,
  bodySmall: 13,
  body: 15,
  subtitle: 17,
  title: 20,
  heading: 24,
  hero: 32,
  clock: 48,
} as const;

export type FontSizeVariant = keyof typeof FONT_SIZES;

export const MIN_TOUCH_TARGET_SIZE = 48;
