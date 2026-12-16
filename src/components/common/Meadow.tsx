import { useId } from 'react';
import Svg, { Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';
import { COLORS } from '../../theme';

// Các thẻ có thể xuất hiện cùng lúc, mỗi hình cần mã riêng cho dải màu trên web.
export function Meadow({ sprout = false }: { sprout?: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const hill = 'hill' + id;
  const leaf = 'leaf' + id;
  return (
    <Svg width="100%" height="100%" viewBox="0 0 350 100" preserveAspectRatio="none" accessible={false}>
      <Defs>
        <LinearGradient id={hill} x1="0%" y1="0%" x2="75%" y2="100%">
          <Stop offset="0" stopColor="#CFECA7" />
          <Stop offset="1" stopColor="#479765" />
        </LinearGradient>
        <LinearGradient id={leaf} x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0" stopColor="#458B49" />
          <Stop offset="1" stopColor={COLORS.primaryDark} />
        </LinearGradient>
      </Defs>
      <Path fill={'url(#' + hill + ')'} d="M0 12 C70 9 101 81 188 70 S290 4 350 12 V101 H0Z" />
      <Path fill="#569D68" d="M0 54 Q74 14 172 72 T350 35 V101 H0Z" />
      <Path fill={COLORS.emerald} d="M0 84 Q68 46 169 79 Q260 65 350 24 V101 H0Z" />
      {sprout && (
        <G>
          <Path d="M175 70 Q176 38 161 30" fill="none" stroke={COLORS.primary} strokeWidth={3} />
          <Path d="M173 46 Q135 48 132 14 Q168 12 173 46Z" fill="#60A555" />
          <Path d="M174 42 Q175 7 219 4 Q214 40 174 42Z" fill="#B3D965" />
          <Path d="M174 46 Q158 28 141 20 M174 45 Q185 27 210 12" stroke="#397847" strokeWidth={2} fill="none" />
        </G>
      )}
      <Path fill="#DCED96" d="M10 101 Q161 23 315 98 L350 101Z" />
      <Path fill={'url(#' + hill + ')'} d="M83 101 Q209 33 350 84 V101Z" />
      <G fill={'url(#' + leaf + ')'}>
        <Path d="M311 101 Q293 42 350 30 Q348 86 311 101Z" />
        <Path d="M311 101 Q255 101 242 59 Q291 51 311 101Z" />
        <Path d="M289 101 Q238 104 218 81 Q261 69 289 101Z M311 101 Q320 66 350 64 V101Z" />
        <Path d="M0 101 V64 Q29 69 35 101Z M22 101 Q37 71 69 76 Q54 99 22 101Z" />
      </G>
      <Path d="M309 101 Q314 73 340 42 M309 101 Q286 74 253 65 M285 100 L229 85 M31 100 L57 82"
        fill="none" stroke="#94C878" strokeWidth={1.4} opacity={0.72} />
    </Svg>
  );
}
