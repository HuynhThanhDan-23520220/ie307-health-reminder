import React, { useRef } from 'react';
import { Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { AppText } from '../components';
import { HomeScreen } from '../features/dashboard/screens/HomeScreen';
import { AuthTestScreen } from '../features/auth/screens/AuthTestScreen';
import { RemindersScreen } from '../features/reminders/screens/RemindersScreen';
import { useNotificationEvents } from '../features/reminders/hooks/useNotificationEvents';
import { COLORS, useAppTheme } from '../theme';
import { appLinkingConfig } from './linking';
import { MainTabParamList } from './navigation.types';
import { ActivityEditingContext, ActivityLogTab } from './ActivityLogTab';

const Tab = createBottomTabNavigator<MainTabParamList>();

export const AppNavigator: React.FC = () => {
  const { getFontSize } = useAppTheme();
  const { bottom } = useSafeAreaInsets();
  const hasUnsavedActivity = useRef(false);
  const discardUnsavedActivity = useRef<() => void>(() => {});
  useNotificationEvents(); // [TV4] nghe sự kiện thông báo & mở đúng màn hình

  return (
    <NavigationContainer linking={appLinkingConfig}>
      <ActivityEditingContext.Provider value={(editing, discard) => {
        hasUnsavedActivity.current = editing;
        if (discard) discardUnsavedActivity.current = discard;
      }}>
      <Tab.Navigator
        initialRouteName="HomeTab"
        screenListeners={({ navigation, route }) => ({
          tabPress: event => {
            if (!hasUnsavedActivity.current || route.name === 'ActivityLogTab') return;

            event.preventDefault();
            Alert.alert(
              'Bạn có vận động chưa lưu',
              'Rời tab này sẽ bỏ nội dung chưa lưu. Bạn muốn tiếp tục không?',
              [
                { text: 'Tiếp tục ghi', style: 'cancel' },
                {
                  text: 'Bỏ nội dung',
                  style: 'destructive',
                  onPress: () => {
                    hasUnsavedActivity.current = false;
                    discardUnsavedActivity.current();
                    navigation.navigate(route.name as never);
                  },
                },
              ],
            );
          },
        })}
        screenOptions={({ route }) => ({
          tabBarIcon: ({ color }) => <AppText color={color} variant="title">{{ HomeTab: "⌂", ActivityLogTab: "▤", RemindersTab: "◷", ProfileAuthTab: "◎" }[route.name]}</AppText>,
          headerShown: true,
          headerStyle: {
            backgroundColor: COLORS.background,
            borderBottomColor: COLORS.divider,
            borderBottomWidth: 1,
            elevation: 0,
            shadowOpacity: 0,
          },
          headerTitleStyle: {
            color: COLORS.textPrimary,
            fontSize: getFontSize('subtitle'),
            fontWeight: 'bold',
          },
          tabBarActiveTintColor: COLORS.primary,
          tabBarInactiveTintColor: COLORS.textMuted,
          tabBarStyle: {
            backgroundColor: COLORS.surface,
            borderTopColor: COLORS.divider,
            borderTopWidth: 1,
            // Giữ nguyên phần bấm của tab khi Android hiện thanh điều hướng ba nút.
            height: 62 + bottom,
            paddingBottom: 6 + bottom,
            paddingTop: 6,
          },
          tabBarLabelStyle: {
            fontSize: getFontSize('caption'),
            fontWeight: '600',
          },
        })}
      >
        <Tab.Screen
          name="HomeTab"
          component={HomeScreen}
          options={{
            title: 'Trang chủ',
            headerTitle: 'LittleSteps',
          }}
        />
        <Tab.Screen
          name="ActivityLogTab"
          component={ActivityLogTab}
          options={{
            title: 'Nhật ký',
            headerTitle: 'Nhật ký vận động',
          }}
        />
        <Tab.Screen
          name="RemindersTab"
          component={RemindersScreen}
          options={{
            title: 'Lịch nhắc',
            headerTitle: 'Lịch nhắc',
          }}
        />
        <Tab.Screen
          name="ProfileAuthTab"
          component={AuthTestScreen}
          options={{
            title: 'Tài khoản',
            headerTitle: 'Tài khoản',
          }}
        />
      </Tab.Navigator>
      </ActivityEditingContext.Provider>
    </NavigationContainer>
  );
};
