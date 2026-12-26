import React, { useCallback, useMemo, useRef } from 'react';
import { Alert, Linking, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import House from 'lucide-react-native/icons/house';
import BookOpen from 'lucide-react-native/icons/book-open';
import Bell from 'lucide-react-native/icons/bell';
import UserRound from 'lucide-react-native/icons/user-round';
import { getStateFromPath, NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { HomeScreen } from '../features/dashboard/screens/HomeScreen';
import { AuthTestScreen } from '../features/auth/screens/AuthTestScreen';
import { RemindersScreen } from '../features/reminders/screens/RemindersScreen';
import { useNotificationEvents } from '../features/reminders/hooks/useNotificationEvents';
import { ReminderEditingContext } from '../features/reminders/reminder-editing-context';
import { COLORS, FONTS, RADIUS, SPACING, useAppTheme } from '../theme';
import { appLinkingConfig } from './linking';
import { MainTabParamList } from './navigation.types';
import { ActivityEditingContext, ActivityLogTab } from './ActivityLogTab';
import { ProfileEditingContext } from '../features/profile/profile-editing-context';

const Tab = createBottomTabNavigator<MainTabParamList>();

const tabIcons = {
  HomeTab: House,
  ActivityLogTab: BookOpen,
  RemindersTab: Bell,
  ProfileAuthTab: UserRound,
};

export const AppNavigator: React.FC<{ userId?: string }> = ({ userId }) => {
  const { responsive, fontsLoaded, getFontSize, reduceMotion } = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, SPACING.sm);
  const side = Math.max(insets.left, insets.right, (responsive.width - responsive.contentMaxWidth) / 2);
  const hasUnsavedActivity = useRef(false);
  const discardUnsavedActivity = useRef<() => void>(() => {});
  const isEditingReminder = useRef(false);
  const discardReminderEdit = useRef<() => void>(() => {});
  const isEditingProfile = useRef(false);
  const discardProfileEdit = useRef<() => void>(() => {});
  useNotificationEvents(userId); // [TV4] nghe sự kiện thông báo & mở đúng màn hình

  // [TV4] Đang sửa lịch nhắc mà rời tab Lịch nhắc → hỏi trước, giống cảnh báo của tab Nhật ký.
  const confirmDiscardReminder = useCallback((proceed: () => void) => {
    Alert.alert(
      'Bạn đang sửa lịch nhắc',
      'Thay đổi chưa được lưu. Bạn có muốn bỏ thay đổi để mở màn hình khác không?',
      [
        { text: 'Tiếp tục sửa', style: 'cancel' },
        {
          text: 'Bỏ thay đổi',
          style: 'destructive',
          onPress: () => {
            isEditingReminder.current = false;
            discardReminderEdit.current();
            proceed();
          },
        },
      ],
    );
  }, []);

  const reportReminderEditing = useCallback((editing: boolean, discard?: () => void) => {
    isEditingReminder.current = editing;
    if (discard) discardReminderEdit.current = discard;
  }, []);

  const confirmDiscardProfile = useCallback((proceed: () => void) => {
    Alert.alert(
      'Bạn đang chỉnh sửa hồ sơ',
      'Thay đổi chưa được lưu. Bạn có muốn bỏ thay đổi để mở màn hình khác không?',
      [
        { text: 'Tiếp tục chỉnh sửa', style: 'cancel' },
        {
          text: 'Bỏ thay đổi',
          style: 'destructive',
          onPress: () => {
            isEditingProfile.current = false;
            discardProfileEdit.current();
            proceed();
          },
        },
      ],
    );
  }, []);

  const reportProfileEditing = useCallback((editing: boolean, discard?: () => void) => {
    isEditingProfile.current = editing;
    if (discard) discardProfileEdit.current = discard;
  }, []);

  const confirmDiscard = useCallback((proceed: () => void) => {
    Alert.alert(
      'Bạn có nội dung chưa lưu',
      'Rời màn hình sẽ bỏ nội dung đang ghi. Bạn có muốn tiếp tục không?',
      [
        { text: 'Tiếp tục chỉnh sửa', style: 'cancel' },
        {
          text: 'Bỏ nội dung',
          style: 'destructive',
          onPress: () => {
            hasUnsavedActivity.current = false;
            discardUnsavedActivity.current();
            proceed();
          },
        },
      ],
    );
  }, []);

  const linking = useMemo(() => ({
    ...appLinkingConfig,
    subscribe(listener: (url: string) => void) {
      // Chạm thông báo không phát sự kiện tabPress. Hỏi trước khi thay form đang ghi.
      const subscription = Linking.addEventListener('url', ({ url }) => {
        if (isEditingReminder.current) {
          const prefix = appLinkingConfig.prefixes.find(value => url.startsWith(value));
          const state = prefix && getStateFromPath(url.slice(prefix.length), appLinkingConfig.config);
          if (state && state.routes[0]?.name !== 'RemindersTab') {
            confirmDiscardReminder(() => listener(url));
            return;
          }
        }
        if (isEditingProfile.current) {
          const prefix = appLinkingConfig.prefixes.find(value => url.startsWith(value));
          const state = prefix && getStateFromPath(url.slice(prefix.length), appLinkingConfig.config);
          if (state && state.routes[0]?.name !== 'ProfileAuthTab') {
            confirmDiscardProfile(() => listener(url));
            return;
          }
        }
        if (hasUnsavedActivity.current) {
          const prefix = appLinkingConfig.prefixes.find(value => url.startsWith(value));
          const state = prefix && getStateFromPath(url.slice(prefix.length), appLinkingConfig.config);
          if (state && state.routes[0]?.name === 'ActivityLogTab') {
            confirmDiscard(() => listener(url));
            return;
          }
        }
        listener(url);
      });
      return () => subscription.remove();
    },
  }), [confirmDiscard, confirmDiscardProfile, confirmDiscardReminder]);

  return (
    <NavigationContainer linking={linking}>
      <ActivityEditingContext.Provider value={(editing, discard) => {
        hasUnsavedActivity.current = editing;
        if (discard) discardUnsavedActivity.current = discard;
      }}>
      <ReminderEditingContext.Provider value={reportReminderEditing}>
      <ProfileEditingContext.Provider value={reportProfileEditing}>
        <Tab.Navigator
          initialRouteName="HomeTab"
          screenListeners={({ navigation, route }) => ({
            tabPress: event => {
              if (isEditingReminder.current && route.name !== 'RemindersTab') {
                event.preventDefault();
                confirmDiscardReminder(() => navigation.navigate(route.name as never));
                return;
              }
              if (isEditingProfile.current && route.name !== 'ProfileAuthTab') {
                event.preventDefault();
                confirmDiscardProfile(() => navigation.navigate(route.name as never));
                return;
              }
              if (!hasUnsavedActivity.current || route.name === 'ActivityLogTab') return;

              event.preventDefault();
              confirmDiscard(() => navigation.navigate(route.name as never));
            },
          })}
          screenOptions={({ route }) => ({
            headerShown: false,
            animation: reduceMotion ? 'none' : 'fade',
            sceneStyle: styles.scene,
            tabBarHideOnKeyboard: true,
            tabBarLabelPosition: 'below-icon',
            tabBarActiveTintColor: COLORS.primaryDark,
            tabBarInactiveTintColor: COLORS.textMuted,
            tabBarActiveBackgroundColor: COLORS.primaryLight,
            tabBarItemStyle: styles.item,
            tabBarIconStyle: styles.icon,
            tabBarIcon: ({ color, focused }) => {
              const Icon = tabIcons[route.name];
              return <Icon color={color} size={22} strokeWidth={focused ? 2.4 : 1.8} />;
            },
            // Giữ nhãn gốc để trình đọc màn hình thông báo cả vị trí của tab.
            tabBarAllowFontScaling: false,
            tabBarLabelStyle: {
              fontSize: Math.min(getFontSize('caption') * fontScale, responsive.isSmallScreen ? 11 : 13),
              lineHeight: 20,
              ...(fontsLoaded ? { fontFamily: FONTS['600'], fontWeight: 'normal' } : { fontWeight: '600' }),
            },
            // Chừa chỗ cho thanh cử chỉ mà vẫn giữ đủ diện tích để bấm từng mục.
            tabBarStyle: [styles.bar, {
              height: 66 + bottom,
              paddingBottom: bottom,
              paddingHorizontal: side + (responsive.isSmallScreen ? 0 : SPACING.xs),
            }],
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
              headerTitle: 'Nhật ký sức khỏe',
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
      </ProfileEditingContext.Provider>
      </ReminderEditingContext.Provider>
      </ActivityEditingContext.Provider>
    </NavigationContainer>
  );
};

const styles = StyleSheet.create({
  scene: { backgroundColor: COLORS.background },
  bar: {
    backgroundColor: COLORS.surface,
    paddingTop: SPACING.sm,
    borderTopColor: COLORS.divider,
    borderTopWidth: 1,
    elevation: 0,
  },
  item: { marginHorizontal: 2, borderRadius: RADIUS.lg, overflow: 'hidden' },
  icon: { height: 25 },
});
