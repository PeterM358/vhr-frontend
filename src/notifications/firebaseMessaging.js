import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { devLog, safeWarn } from '../utils/logger';
import { hasSeenNotification, markNotificationSeen } from './notificationDedup';
import { handleNotificationOpen } from './notificationOpenRouting';
import { isWsConnected } from './wsConnectionState';

/** Native FCM via @react-native-firebase/messaging (not available on web / many simulators). */
let messagingInstance = null;
let messagingModuleMissing = false;
let foregroundUnsub = null;
let tokenRefreshUnsub = null;
let notificationOpenedUnsub = null;
let listenersInitialized = false;
let backgroundHandlerRegistered = false;

function isFirebaseMessagingConfigured() {
  const flags = Constants.expoConfig?.extra?.firebaseMessagingEnabled;
  if (flags && typeof flags === 'object') {
    if (Platform.OS === 'ios' && flags.ios === true) return true;
    if (Platform.OS === 'android' && flags.android === true) return true;
  }
  // Fallback: try native modules even if Expo extra was baked false.
  if (Platform.OS === 'ios' || Platform.OS === 'android') {
    try {
      require('@react-native-firebase/app');
      require('@react-native-firebase/messaging');
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

function loadMessagingModular() {
  // Main package entry registers the messaging namespace; /lib/modular alone does not.
  return require('@react-native-firebase/messaging');
}

function getNativeMessaging() {
  if (Platform.OS === 'web') {
    return null;
  }
  if (messagingModuleMissing) {
    return null;
  }
  if (!isFirebaseMessagingConfigured()) {
    return null;
  }
  if (messagingInstance) {
    return messagingInstance;
  }
  try {
    const { getApp } = require('@react-native-firebase/app');
    const { getMessaging } = loadMessagingModular();
    messagingInstance = getMessaging(getApp());
    return messagingInstance;
  } catch (err) {
    // Do NOT permanently disable — early index.js init can run before Firebase is ready.
    // Only lock out when the native module itself is missing.
    const message = String(err?.message || err || '');
    if (/cannot find module|not found|Native module/i.test(message)) {
      messagingModuleMissing = true;
    }
    safeWarn('Firebase messaging module unavailable', err);
    return null;
  }
}

export function isMessagingAvailable() {
  return getNativeMessaging() != null;
}

function notificationIdFromMessage(remoteMessage) {
  const data = remoteMessage?.data || {};
  return data.notification_id ?? remoteMessage?.messageId ?? null;
}

function eventKeyFromMessage(remoteMessage) {
  const data = remoteMessage?.data || {};
  return data.event_key || null;
}

function shouldSuppressForegroundAlert(remoteMessage) {
  const notificationId = notificationIdFromMessage(remoteMessage);
  const eventKey = eventKeyFromMessage(remoteMessage);
  if (hasSeenNotification(notificationId, eventKey)) {
    devLog('[notification] suppress duplicate foreground alert', eventKey || notificationId);
    return true;
  }
  if (isWsConnected()) {
    devLog('[notification] suppress foreground FCM alert — WebSocket connected');
    return true;
  }
  return false;
}

async function ensureAndroidChannels() {
  if (Platform.OS !== 'android') return;
  try {
    const Notifications = require('expo-notifications');
    await Notifications.setNotificationChannelAsync('default', {
      name: 'General',
      importance: Notifications.AndroidImportance.DEFAULT,
      showBadge: true,
    });
    await Notifications.setNotificationChannelAsync('urgent', {
      name: 'Urgent alerts',
      importance: Notifications.AndroidImportance.HIGH,
      showBadge: true,
    });
    devLog('[notification] Android channels ensured (runtime — no rebuild required)');
  } catch (err) {
    safeWarn('Android notification channels setup skipped', err);
  }
}

async function syncLauncherBadgeFromMessage(remoteMessage) {
  const raw = remoteMessage?.data?.unread_count;
  if (raw == null || raw === '') return;
  const count = Number(raw);
  if (!Number.isFinite(count) || count < 0) return;
  try {
    const Notifications = require('expo-notifications');
    await Notifications.setBadgeCountAsync(Math.max(0, Math.floor(count)));
  } catch (err) {
    safeWarn('Launcher badge sync from push failed', err);
  }
}

/** Register background handler — call once from app entry (index.js). */
export function registerBackgroundMessageHandler() {
  if (backgroundHandlerRegistered) {
    return;
  }
  const messaging = getNativeMessaging();
  if (!messaging) {
    return;
  }
  try {
    const { setBackgroundMessageHandler } = loadMessagingModular();
    setBackgroundMessageHandler(messaging, async (remoteMessage) => {
      const notificationId = notificationIdFromMessage(remoteMessage);
      const eventKey = eventKeyFromMessage(remoteMessage);
      devLog('[notification] background push received', eventKey || notificationId || 'unknown');
      if (notificationId != null || eventKey) {
        markNotificationSeen(notificationId, eventKey);
      }
      await syncLauncherBadgeFromMessage(remoteMessage);
    });
    backgroundHandlerRegistered = true;
  } catch (err) {
    safeWarn('Background message handler not registered', err);
  }
}

/**
 * Ask iOS/Android for notification permission.
 * Uses expo-notifications for the system dialog (reliable), then RNFB requestPermission.
 */
export async function requestFirebasePermission() {
  // Always try the system prompt via expo-notifications first on native.
  // This creates the Settings → Notifications row even if FCM init is delayed.
  if (Platform.OS === 'ios' || Platform.OS === 'android') {
    try {
      const Notifications = require('expo-notifications');
      const current = await Notifications.getPermissionsAsync();
      if (current.status !== 'granted') {
        devLog('[push-token] requesting system notification permission (expo-notifications)');
        const asked = await Notifications.requestPermissionsAsync();
        devLog('[push-token] system permission', asked.status);
      } else {
        devLog('[push-token] system notification permission already granted');
      }
    } catch (err) {
      safeWarn('expo-notifications permission request failed', err);
    }
  }

  const messaging = getNativeMessaging();
  if (!messaging) {
    return false;
  }
  try {
    const {
      AuthorizationStatus,
      hasPermission,
      requestPermission,
      registerDeviceForRemoteMessages,
    } = loadMessagingModular();

    if (Platform.OS === 'ios' && typeof registerDeviceForRemoteMessages === 'function') {
      try {
        await registerDeviceForRemoteMessages(messaging);
      } catch (err) {
        safeWarn('registerDeviceForRemoteMessages failed', err);
      }
    }

    if (Platform.OS === 'ios') {
      const current = await hasPermission(messaging);
      const authorized =
        current === AuthorizationStatus.AUTHORIZED ||
        current === AuthorizationStatus.PROVISIONAL;
      if (authorized) {
        devLog('[push-token] iOS FCM permission already granted');
        return true;
      }
      devLog('[push-token] requesting iOS FCM notification permission');
    }
    const authStatus = await requestPermission(messaging);
    const granted =
      authStatus === AuthorizationStatus.AUTHORIZED ||
      authStatus === AuthorizationStatus.PROVISIONAL;
    devLog('[push-token] FCM permission result', granted ? 'granted' : 'denied');
    return granted;
  } catch (err) {
    safeWarn('Firebase permission request failed', err);
    return false;
  }
}

function attachForegroundListener(messaging) {
  if (foregroundUnsub) return;
  const { onMessage } = loadMessagingModular();
  foregroundUnsub = onMessage(messaging, async (remoteMessage) => {
    const notificationId = notificationIdFromMessage(remoteMessage);
    const eventKey = eventKeyFromMessage(remoteMessage);
    devLog('[notification] foreground push received', eventKey || notificationId || 'unknown');
    if (notificationId != null || eventKey) {
      markNotificationSeen(notificationId, eventKey);
    }
    await syncLauncherBadgeFromMessage(remoteMessage);
    if (shouldSuppressForegroundAlert(remoteMessage)) {
      return;
    }
    const { Alert } = require('react-native');
    const title = remoteMessage?.notification?.title || remoteMessage?.data?.title || 'Notification';
    const body = remoteMessage?.notification?.body || remoteMessage?.data?.body || '';
    if (title || body) {
      Alert.alert(title, body);
    }
  });
}

function attachNotificationOpenListeners(messaging) {
  if (notificationOpenedUnsub) return;

  const { getInitialNotification, onNotificationOpenedApp } = loadMessagingModular();

  notificationOpenedUnsub = onNotificationOpenedApp(messaging, async (remoteMessage) => {
    await handleNotificationOpen(remoteMessage);
  });

  getInitialNotification(messaging)
    .then(async (remoteMessage) => {
      if (remoteMessage) {
        devLog('[notification-open] cold start from terminated state');
        await handleNotificationOpen(remoteMessage);
      }
    })
    .catch((err) => safeWarn('getInitialNotification failed', err));
}

/**
 * Initialize native FCM listeners (foreground, open, token refresh hooks).
 * Safe to call once after auth bootstrap.
 */
export function initializeNativePushNotifications({ onTokenRefresh } = {}) {
  const messaging = getNativeMessaging();
  if (!messaging || listenersInitialized) {
    return () => {};
  }
  listenersInitialized = true;

  // Retry background handler registration now that Firebase is likely ready.
  registerBackgroundMessageHandler();

  ensureAndroidChannels();
  attachForegroundListener(messaging);
  attachNotificationOpenListeners(messaging);

  if (typeof onTokenRefresh === 'function') {
    const { onTokenRefresh: onTokenRefreshModular } = loadMessagingModular();
    tokenRefreshUnsub = onTokenRefreshModular(messaging, (token) => {
      devLog('[push-token] refreshed');
      onTokenRefresh(token);
    });
  }

  return cleanupNativePushNotifications;
}

export function cleanupNativePushNotifications() {
  if (typeof foregroundUnsub === 'function') {
    foregroundUnsub();
    foregroundUnsub = null;
  }
  if (typeof tokenRefreshUnsub === 'function') {
    tokenRefreshUnsub();
    tokenRefreshUnsub = null;
  }
  if (typeof notificationOpenedUnsub === 'function') {
    notificationOpenedUnsub();
    notificationOpenedUnsub = null;
  }
  listenersInitialized = false;
}

export async function getFirebaseToken({ forceRefresh = false } = {}) {
  const messaging = getNativeMessaging();
  if (!messaging) {
    return null;
  }
  try {
    const { deleteToken, getToken, registerDeviceForRemoteMessages } = loadMessagingModular();
    if (Platform.OS === 'ios' && typeof registerDeviceForRemoteMessages === 'function') {
      try {
        await registerDeviceForRemoteMessages(messaging);
      } catch (err) {
        safeWarn('registerDeviceForRemoteMessages before getToken failed', err);
      }
    }
    // Logout/deactivate leaves an Unregistered FCM id on the device; getToken() can
    // keep returning it forever. Force a new registration after login.
    if (forceRefresh && typeof deleteToken === 'function') {
      try {
        await deleteToken(messaging);
        devLog('[push-token] deleted cached FCM token before refresh');
      } catch (err) {
        safeWarn('FCM deleteToken before refresh failed', err);
      }
    }
    const token = await getToken(messaging);
    if (token) {
      devLog('[push-token] obtained', forceRefresh ? '(forced refresh)' : '');
    }
    return token || null;
  } catch (err) {
    safeWarn('Failed to get FCM token', err);
    return null;
  }
}

/**
 * Subscribe to FCM token rotation. Returns unsubscribe function or null.
 * @param {(token: string) => void} onRefresh
 */
export function subscribeToTokenRefresh(onRefresh) {
  const messaging = getNativeMessaging();
  if (!messaging || typeof onRefresh !== 'function') {
    return null;
  }
  try {
    const { onTokenRefresh } = loadMessagingModular();
    return onTokenRefresh(messaging, onRefresh);
  } catch (err) {
    safeWarn('Token refresh listener failed', err);
    return null;
  }
}

/** @deprecated use initializeNativePushNotifications */
export function registerFirebaseListeners() {
  initializeNativePushNotifications();
}
