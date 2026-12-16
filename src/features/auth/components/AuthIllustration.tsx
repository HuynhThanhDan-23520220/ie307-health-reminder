import { Image, StyleSheet, View } from 'react-native';
import { Meadow } from '../../../components/common/Meadow';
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
        <View style={styles.sun} />
      </View>

      {/* Tách phần minh họa khỏi chữ để tiêu đề vẫn co giãn theo cỡ chữ của máy. */}
      <View style={{ height: responsive.isSmallScreen ? 76 : 100 }} pointerEvents="none">
        <Meadow sprout={!Icon} />
        {Icon && <View style={styles.symbol}><Icon size={32} color={COLORS.primary} accessible={false} /></View>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { overflow: 'hidden', borderRadius: RADIUS.xxl, backgroundColor: COLORS.hydrationLight },
  brand: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, padding: SPACING.md },
  sun: { marginLeft: 'auto', width: 32, height: 32, borderRadius: RADIUS.full, backgroundColor: COLORS.butter },
  logo: { width: 34, height: 34, borderRadius: RADIUS.sm },
  symbol: {
    position: 'absolute', top: 2, alignSelf: 'center', backgroundColor: COLORS.butter,
    width: 60, height: 60, borderRadius: RADIUS.full, alignItems: 'center', justifyContent: 'center',
  },
});
