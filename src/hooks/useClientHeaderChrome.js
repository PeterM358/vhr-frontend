/**
 * Client header actions — unread badge + open notifications.
 */

import { useCallback, useContext } from 'react';
import { Platform } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';

import { WebSocketContext } from '../context/WebSocketManager';
import { isWsConnected } from '../notifications/wsConnectionState';
import { navigateToNotifications } from '../navigation/webNavigation';

export default function useClientHeaderChrome() {
  const navigation = useNavigation();
  const { unreadCount, refreshUnreadFromRest } = useContext(WebSocketContext);

  useFocusEffect(
    useCallback(() => {
      if (!isWsConnected() && typeof refreshUnreadFromRest === 'function') {
        refreshUnreadFromRest();
      }
    }, [refreshUnreadFromRest]),
  );

  const openNotifications = useCallback(() => {
    if (Platform.OS === 'web') {
      navigateToNotifications(navigation);
      return;
    }
    navigation.navigate('NotificationsList');
  }, [navigation]);

  return {
    unreadCount: unreadCount || 0,
    openNotifications,
  };
}
