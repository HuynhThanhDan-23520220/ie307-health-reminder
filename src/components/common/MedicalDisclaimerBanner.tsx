import React from 'react';
import { View, StyleSheet } from 'react-native';
import { COLORS, RADIUS, SPACING } from '../../theme';
import { AppText } from './AppText';

/**
 * Khung hiển thị Tuyên bố Miễn trừ Trách nhiệm Y tế (Medical Disclaimer)
 */
export const MedicalDisclaimerBanner: React.FC = () => {
  return (
    <View style={styles.container}>
      <AppText variant="bodySmall" weight="600" color={COLORS.textPrimary} style={styles.title}>
        Lưu ý sức khỏe
      </AppText>
      <AppText variant="caption" color={COLORS.textSecondary}>
        Các gợi ý vận động và giải lao giữa giờ chỉ hỗ trợ xây dựng thói quen hằng ngày, không thay
        thế tư vấn y khoa.
      </AppText>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.divider,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginTop: SPACING.xs,
    marginBottom: SPACING.lg,
  },
  title: {
    marginBottom: 2,
  },
});
