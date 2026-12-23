import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { AppText } from '../common/AppText';
import { COLORS, RADIUS, SPACING } from '../../theme';

export function ScreenHeading({ title, home = false }: { title: string; home?: boolean }) {
  return (
    <View style={styles.heading}>
      {home && <Image source={require('../../../assets/brand/icon.png')} accessible={false} style={styles.logo} />}
      <AppText accessibilityRole="header" variant="title" weight="bold" color={COLORS.primary}>
        {title}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingBottom: SPACING.md },
  logo: { width: 30, height: 30, borderRadius: RADIUS.sm },
});
