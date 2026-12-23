import { useState } from 'react';
import { Pressable, StyleSheet, View, type TextInputProps } from 'react-native';
import Eye from 'lucide-react-native/icons/eye';
import EyeOff from 'lucide-react-native/icons/eye-off';
import LockKeyhole from 'lucide-react-native/icons/lock-keyhole';
import Mail from 'lucide-react-native/icons/mail';
import { AppInput, AppText } from '../../../components';
import { COLORS, MIN_TOUCH_TARGET_SIZE, SPACING } from '../../../theme';

type Props = TextInputProps & { accessibilityLabel: string };

export function AuthField({ accessibilityLabel, secureTextEntry, ...props }: Props) {
  // Mỗi ô mật khẩu có nút xem riêng, không dùng chung trạng thái với ô xác nhận.
  const [visible, setVisible] = useState(false);
  const Icon = secureTextEntry ? LockKeyhole : Mail;
  const VisibilityIcon = visible ? EyeOff : Eye;

  return (
    <View style={{ gap: SPACING.xs }}>
      <AppText variant="bodySmall" weight="600">{accessibilityLabel}</AppText>
      <View>
        <AppInput
          {...props}
          accessibilityLabel={accessibilityLabel}
          secureTextEntry={secureTextEntry && !visible}
          style={[styles.input, secureTextEntry && styles.password]}
        />
        <View pointerEvents="none" style={styles.icon}>
          <Icon size={19} color={COLORS.emerald} accessible={false} />
        </View>
        {secureTextEntry && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={(visible ? 'Ẩn ' : 'Hiện ') + accessibilityLabel.toLowerCase()}
            onPress={() => setVisible(current => !current)}
            style={styles.toggle}
          >
            <VisibilityIcon size={21} color={COLORS.primary} accessible={false} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  input: { width: '100%', minWidth: 0, paddingLeft: 42 },
  password: { paddingRight: MIN_TOUCH_TARGET_SIZE },
  icon: { position: 'absolute', left: SPACING.md, top: 0, bottom: 0, justifyContent: 'center' },
  toggle: {
    position: 'absolute', right: 0, top: 0, bottom: 0, width: MIN_TOUCH_TARGET_SIZE,
    alignItems: 'center', justifyContent: 'center',
  },
});
