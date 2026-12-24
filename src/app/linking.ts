import { LinkingOptions } from '@react-navigation/native';
import * as Linking from 'expo-linking';
import { ACTIVITY_LOG_LINK_TABS, MainTabParamList } from './navigation.types';

/**
 * ============================================================================
 * CẤU HÌNH DEEP LINKING (URL STATE)
 * Hỗ trợ TV4 mở đúng màn hình của TV1/TV3 khi người dùng nhấn vào
 * Notification Action hoặc Home Screen Widget (Chủ đề Seminar 14)
 * ============================================================================
 * Ví dụ URL Deep Link:
 * - littlesteps://home
 * - littlesteps://log?prefillMinutes=5&activityType=stretch
 * - littlesteps://log?tab=water   (Widget: mở thẳng tab Nước uống)
 * - littlesteps://reminders?openCreateModal=true
 */
export const appLinkingConfig: LinkingOptions<MainTabParamList> = {
  prefixes: [Linking.createURL('/'), 'littlesteps://'],
  config: {
    screens: {
      HomeTab: 'home',
      ActivityLogTab: {
        path: 'log',
        parse: {
          prefillMinutes: (val: string) => Number(val) || 5,
          // Chỉ nhận các tab con hợp lệ; giá trị lạ thì bỏ qua (mở form ghi như cũ).
          tab: (val: string) => (ACTIVITY_LOG_LINK_TABS as readonly string[]).includes(val) ? val : undefined,
        },
      },
      RemindersTab: {
        path: 'reminders',
        parse: {
          openCreateModal: (val: string) => val === 'true',
          snoozeMinutes: (val: string) => Number(val) || 5,
        },
      },
      ProfileAuthTab: 'auth',
    },
  },
};
