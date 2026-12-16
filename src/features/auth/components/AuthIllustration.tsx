import { Image, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import KeyRound from 'lucide-react-native/icons/key-round';
import LockKeyhole from 'lucide-react-native/icons/lock-keyhole';
import Mail from 'lucide-react-native/icons/mail';
import { AppText } from '../../../components';
import { COLORS, RADIUS, SPACING, useAppTheme } from '../../../theme';

const symbols = { reset: LockKeyhole, forgot: KeyRound, email: Mail };

export function AuthIllustration({ mode }: { mode?: keyof typeof symbols }) {
  const { responsive } = useAppTheme();
  const Icon = mode && symbols[mode];
  return (
    <View style={styles.banner}>
      <View style={styles.brand}>
        <Image source={require('../../../../assets/brand/icon.png')} style={styles.logo} accessible={false} />
        <AppText accessibilityLabel="LittleSteps" variant="title" weight="bold">LittleSteps</AppText>
      </View>
      <View style={styles.sun} />
      {/* Tách phần minh họa khỏi chữ để tiêu đề vẫn co giãn theo cỡ chữ của máy. */}
      <View style={{ height: responsive.isSmallScreen ? 76 : 100 }} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 350 100" preserveAspectRatio="none" accessible={false}>
          <Path fill="#BFDFA6" d="M0 12 Q55 18 116 60 T245 46 Q300 10 350 8 V100 H0Z" />
          <Path fill="#68AB71" d="M0 55 Q60 15 160 62 Q220 96 350 37 V100 H0Z" />
          <Path fill={COLORS.emerald} d="M140 100 Q238 72 281 46 T350 29 V100Z" />
          {!Icon && <>
            <Path d="M175 75 Q175 39 165 28" fill="none" stroke={COLORS.primary} strokeWidth={4} />
            <Path d="M173 46 Q132 48 134 16 Q167 14 173 46Z" fill={COLORS.emerald} />
            <Path d="M174 42 Q175 7 217 5 Q214 39 174 42Z" fill="#75AE39" />
          </>}
          <Path fill="#D8EB9B" d="M40 100 Q150 36 278 82 L350 100Z" />
          <Path fill={COLORS.primary} d="M350 58 Q316 56 307 93 Q296 60 262 70 Q265 96 309 100 H350Z" />
          <Path fill={COLORS.background} d="M0 98 Q67 74 167 90 T350 82 V102 H0Z" />
        </Svg>
        {Icon && <View style={styles.symbol}><Icon size={32} color={COLORS.primary} accessible={false} /></View>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { overflow: 'hidden', borderTopLeftRadius: RADIUS.xxl, borderTopRightRadius: RADIUS.xxl, backgroundColor: COLORS.hydrationLight },
  brand: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, padding: SPACING.md },
  sun: { position: 'absolute', top: 22, right: 22, width: 36, height: 36, borderRadius: RADIUS.full, backgroundColor: COLORS.butter },
  logo: { width: 34, height: 34, borderRadius: RADIUS.sm },
  symbol: {
    position: 'absolute', top: 2, alignSelf: 'center', backgroundColor: COLORS.butter,
    width: 60, height: 60, borderRadius: RADIUS.full, alignItems: 'center', justifyContent: 'center',
  },
});
