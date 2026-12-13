import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, FONT_SIZES, MIN_TOUCH_TARGET_SIZE, RADIUS, SPACING } from '../../theme/tokens';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Bắt lỗi render trong cây component con để app không bị văng đột ngột,
 * hiển thị giao diện thay thế và cho phép người dùng thử lại.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Đã xảy ra lỗi hiển thị ngoài ý muốn.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    if (__DEV__) {
      console.error('[ErrorBoundary]', error, info.componentStack);
    }
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
    this.props.onReset?.();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <View style={styles.container} accessibilityRole="alert">
        <View style={styles.card}>
          <Text style={styles.title}>Đã có sự cố hiển thị</Text>
          <Text style={styles.body}>
            Ứng dụng vừa gặp lỗi ở màn hình này. Bạn có thể bấm thử lại để khôi phục.
          </Text>
          {this.state.errorMessage ? (
            <Text style={styles.detail}>{this.state.errorMessage}</Text>
          ) : null}
          <Pressable
            onPress={this.handleReset}
            accessibilityRole="button"
            accessibilityLabel="Thử lại"
            style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
          >
            <Text style={styles.buttonText}>Thử lại</Text>
          </Pressable>
        </View>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.danger,
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  title: {
    fontSize: FONT_SIZES.title,
    fontWeight: '700',
    color: COLORS.danger,
  },
  body: {
    fontSize: FONT_SIZES.body,
    color: COLORS.textPrimary,
    lineHeight: 22,
  },
  detail: {
    fontSize: FONT_SIZES.bodySmall,
    color: COLORS.textSecondary,
    backgroundColor: COLORS.dangerLight,
    padding: SPACING.sm,
    borderRadius: RADIUS.sm,
  },
  button: {
    minHeight: MIN_TOUCH_TARGET_SIZE,
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  buttonPressed: {
    opacity: 0.85,
  },
  buttonText: {
    fontSize: FONT_SIZES.body,
    fontWeight: '700',
    color: COLORS.textOnPrimary,
  },
});
