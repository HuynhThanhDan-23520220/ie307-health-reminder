import React from 'react';
import { useFonts } from 'expo-font';
import { BeVietnamPro_400Regular } from '@expo-google-fonts/be-vietnam-pro/400Regular';
import { BeVietnamPro_500Medium } from '@expo-google-fonts/be-vietnam-pro/500Medium';
import { BeVietnamPro_600SemiBold } from '@expo-google-fonts/be-vietnam-pro/600SemiBold';
import { BeVietnamPro_700Bold } from '@expo-google-fonts/be-vietnam-pro/700Bold';
import { DMSans_700Bold } from '@expo-google-fonts/dm-sans/700Bold';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { ErrorBoundary } from './src/components';
import { LayoutProvider } from './src/theme';
import { AuthProvider } from './src/features/auth/providers/AuthProvider';
import { useAuth } from './src/features/auth/hooks/useAuth';
import { AuthTestScreen } from './src/features/auth/screens/AuthTestScreen';
import { AppNavigator } from './src/app/AppNavigator';
import { useWidgetSync } from './src/features/widget/useWidgetSync';

function Root() {
  const { session, isInitializing } = useAuth();
  useWidgetSync(isInitializing ? undefined : session?.user.id);
  if (isInitializing) return null;
  if (!session) {
    return <AuthTestScreen />;
  }

  return <AppNavigator key={session.user.id} userId={session.user.id} />;
}

export default function App() {
  // Dùng phông hệ thống trong lúc tải để người dùng vẫn mở được ứng dụng.
  const [fontsLoaded] = useFonts({
    BeVietnamPro_400Regular,
    BeVietnamPro_500Medium,
    BeVietnamPro_600SemiBold,
    BeVietnamPro_700Bold,
    DMSans_700Bold,
  });
  return (
    <SafeAreaProvider>
      <LayoutProvider fontsLoaded={fontsLoaded}>
        <AuthProvider>
          <StatusBar style="dark" />
          <ErrorBoundary>
            <Root />
          </ErrorBoundary>
        </AuthProvider>
      </LayoutProvider>
    </SafeAreaProvider>
  );
}
