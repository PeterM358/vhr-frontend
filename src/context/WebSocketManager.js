// PATH: src/context/WebSocketManager.js

import React, {
  createContext,
  useState,
  useEffect,
  useRef,
  useContext,
  useCallback,
} from 'react';
import { AppState, Platform } from 'react-native';
import { AuthContext } from './AuthManager';
import { WS_BASE_URL, WS_ENABLED, wsSkipReason } from '../env';
import {
  getNotifications,
  getUnreadNotificationCount,
  invalidateNotificationsCache,
} from '../api/notifications';
import { normalizeNotification } from '../utils/normalizeNotification';
import { devLog, safeError, safeWarn } from '../utils/logger';
import { markNotificationSeen, resetNotificationDedup } from '../notifications/notificationDedup';
import { isWsConnected, setWsConnected } from '../notifications/wsConnectionState';

export const WebSocketContext = createContext();

const WS_ROUTE = '/ws/notifications/';
const MAX_RECONNECT_ATTEMPTS = 8;
const RECONNECT_BASE_MS = 1000;
const ABNORMAL_CLOSE_CODE = 1006;
const RAPID_1006_HINT_THRESHOLD = 3;
/** REST badge backup when WebSocket is down / disabled. */
const NOTIFICATIONS_POLL_MS_WS_DOWN = 60_000;
/** Rare safety net while WS is healthy — Channels is the live path. */
const NOTIFICATIONS_POLL_MS_WS_UP = 5 * 60_000;
/** Coalesce WS-triggered REST confirms so bursts do not spam badge probes. */
const WS_UNREAD_CONFIRM_DEBOUNCE_MS = 2_500;

function isUiVisible() {
  if (Platform.OS === 'web' && typeof document !== 'undefined' && document.visibilityState) {
    return document.visibilityState === 'visible';
  }
  return AppState.currentState === 'active';
}

function redactWsUrl(url) {
  return typeof url === 'string' ? url.replace(/token=[^&]+/, 'token=[redacted]') : '';
}

function logWsDev({
  enabled = WS_ENABLED,
  url = '',
  route = WS_ROUTE,
  state = '',
  reconnectAttempt = 0,
  closeCode = '',
  error = '',
}) {
  devLog(
    `[Veversal] WS enabled=${enabled} url=${redactWsUrl(url)} route=${route} state=${state} reconnect_attempt=${reconnectAttempt} close_code=${closeCode} error=${error}`
  );
}

function mergeNotificationLists(...lists) {
  const map = new Map();
  lists.flat().forEach((row) => {
    if (row?.id == null) return;
    const normalized = normalizeNotification(row);
    const existing = map.get(row.id);
    map.set(row.id, existing ? normalizeNotification({ ...existing, ...normalized }) : normalized);
  });
  return Array.from(map.values()).sort(
    (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
  );
}

/** WebSocket chat payloads (offer/repair chat) — must not touch bell unread. */
export function isWsChatPayload(data) {
  if (!data || typeof data !== 'object') return false;
  if (data.title != null && data.body != null && data.recipient != null) return false;
  if (data.text != null && data.sender != null) return true;
  if (data.message != null && data.title == null) return true;
  return false;
}

async function syncAppBadge(unreadCount) {
  try {
    const Notifications = require('expo-notifications');
    await Notifications.setBadgeCountAsync(Math.max(0, unreadCount));
  } catch (_) {
    // Optional — expo-notifications may be unavailable on web/simulator.
  }
}

export const WebSocketProvider = ({ children }) => {
  const { authToken, isAuthenticated } = useContext(AuthContext);
  const [notifications, setNotifications] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const ws = useRef(null);
  const reconnectTimer = useRef(null);
  const reconnectAttempt = useRef(0);
  const abnormalCloseCount = useRef(0);
  const intentionalClose = useRef(false);
  const suppressReconnect = useRef(false);
  const unreadConfirmTimer = useRef(null);

  const refreshUnreadFromRest = useCallback(async ({ force = false } = {}) => {
    if (!authToken) {
      setUnreadCount(0);
      return;
    }
    try {
      const unread = await getUnreadNotificationCount(authToken, { force });
      setUnreadCount(unread);
      await syncAppBadge(unread);
    } catch (error) {
      safeWarn('Failed to refresh unread count', error);
    }
  }, [authToken]);

  const refreshNotifications = useCallback(async ({ force = false } = {}) => {
    if (!authToken) return;
    try {
      const data = await getNotifications(authToken, { force });
      const rows = (Array.isArray(data) ? data : data?.results ?? []).map(normalizeNotification);
      setNotifications((prev) => mergeNotificationLists(prev, rows));
      const unread = rows.filter((row) => !row.is_read).length;
      setUnreadCount(unread);
      await syncAppBadge(unread);
    } catch (error) {
      safeWarn('Failed to refresh notifications', error);
    }
  }, [authToken]);

  const removeNotification = useCallback((id) => {
    setNotifications((prev) =>
      prev.map((row) => (row.id === id ? { ...row, is_read: true } : row))
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
  }, []);

  // Keep iOS/Android home-screen badge in sync whenever unread changes
  // (optimistic WS bump used to update the bell only).
  useEffect(() => {
    if (!isAuthenticated) {
      syncAppBadge(0);
      return;
    }
    syncAppBadge(unreadCount);
  }, [unreadCount, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || !authToken) {
      setNotifications([]);
      setChatMessages([]);
      setUnreadCount(0);
      resetNotificationDedup();
      setWsConnected(false);
      invalidateNotificationsCache();
      return undefined;
    }

    let cancelled = false;
    intentionalClose.current = false;
    reconnectAttempt.current = 0;
    abnormalCloseCount.current = 0;

    const clearReconnectTimer = () => {
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current);
        reconnectTimer.current = null;
      }
    };

    const clearUnreadConfirmTimer = () => {
      if (unreadConfirmTimer.current) {
        clearTimeout(unreadConfirmTimer.current);
        unreadConfirmTimer.current = null;
      }
    };

    /** Legacy fallback when WS payload lacks unread_count (debounced REST). */
    const scheduleUnreadConfirm = () => {
      clearUnreadConfirmTimer();
      unreadConfirmTimer.current = setTimeout(() => {
        unreadConfirmTimer.current = null;
        if (!cancelled && isUiVisible()) {
          refreshUnreadFromRest();
        }
      }, WS_UNREAD_CONFIRM_DEBOUNCE_MS);
    };

    const closeSocket = ({ intentional = true } = {}) => {
      if (ws.current) {
        if (intentional) {
          intentionalClose.current = true;
        } else {
          suppressReconnect.current = true;
        }
        ws.current.close();
        ws.current = null;
      }
      setWsConnected(false);
    };

    const scheduleReconnect = (url) => {
      if (cancelled || !WS_ENABLED) return;
      if (reconnectAttempt.current >= MAX_RECONNECT_ATTEMPTS) {
        logWsDev({
          url,
          state: 'reconnect_exhausted',
          reconnectAttempt: reconnectAttempt.current,
        });
        return;
      }
      const delay = RECONNECT_BASE_MS * 2 ** reconnectAttempt.current;
      reconnectAttempt.current += 1;
      logWsDev({
        url,
        state: 'reconnect_scheduled',
        reconnectAttempt: reconnectAttempt.current,
      });
      clearReconnectTimer();
      reconnectTimer.current = setTimeout(() => {
        reconnectTimer.current = null;
        if (!cancelled) connect(url);
      }, delay);
    };

    const connect = (url) => {
      if (cancelled || !WS_ENABLED) return;
      clearReconnectTimer();
      closeSocket({ intentional: false });
      intentionalClose.current = false;

      logWsDev({ url, state: 'connecting', reconnectAttempt: reconnectAttempt.current });

      const socket = new WebSocket(url);
      ws.current = socket;

      socket.onopen = () => {
        reconnectAttempt.current = 0;
        abnormalCloseCount.current = 0;
        setWsConnected(true);
        // Switch from 60s backup poll to rare safety net while Channels is live.
        if (typeof armPoll === 'function') armPoll();
        logWsDev({ url, state: 'open', reconnectAttempt: 0 });
      };

      socket.onmessage = (e) => {
        try {
          const data = JSON.parse(e.data);
          if (isWsChatPayload(data)) {
            setChatMessages((prev) => [...prev.slice(-49), data]);
            return;
          }
          const normalized = normalizeNotification(data);
          if (normalized?.id != null || normalized?.event_key || normalized?.data?.event_key) {
            markNotificationSeen(
              normalized.id,
              normalized.event_key || normalized.data?.event_key
            );
            devLog('[notification] websocket inbox update', normalized.id);
          }
          setNotifications((prev) => mergeNotificationLists(prev, [normalized]));
          // Pro path: server sends authoritative unread_count on the WS event —
          // no REST confirm needed. Fallback: optimistic +1 then debounced confirm.
          const serverUnread = Number(data?.unread_count);
          if (Number.isFinite(serverUnread) && serverUnread >= 0) {
            setUnreadCount(serverUnread);
          } else if (normalized && normalized.is_read !== true) {
            setUnreadCount((prev) => Math.max(0, (prev || 0) + 1));
            scheduleUnreadConfirm();
          }
        } catch (error) {
          safeError('WebSocket message parse failed', error);
        }
      };

      socket.onerror = () => {
        logWsDev({ url, state: 'error', reconnectAttempt: reconnectAttempt.current, error: 'connection_failed' });
        safeWarn('WebSocket error', 'connection failed');
      };

      socket.onclose = (e) => {
        setWsConnected(false);
        // Fall back to denser REST badge poll until Channels reconnects.
        if (typeof armPoll === 'function') armPoll();
        logWsDev({
          url,
          state: 'closed',
          reconnectAttempt: reconnectAttempt.current,
          closeCode: e.code,
        });
        if (e.code === ABNORMAL_CLOSE_CODE) {
          abnormalCloseCount.current += 1;
          if (
            __DEV__ &&
            abnormalCloseCount.current >= RAPID_1006_HINT_THRESHOLD &&
            abnormalCloseCount.current === RAPID_1006_HINT_THRESHOLD
          ) {
            safeWarn(
              'WebSocket close_code 1006 — check API port matches Daphne (EXPO_PUBLIC_DEV_API_PORT in .env.local, then npm start -- -c)'
            );
          }
        }
        if (ws.current === socket) {
          ws.current = null;
        }
        if (suppressReconnect.current) {
          suppressReconnect.current = false;
          return;
        }
        if (!cancelled && !intentionalClose.current) {
          scheduleReconnect(url);
        }
      };
    };

    // REST badge backup:
    // - WS down / disabled → every 60s while visible
    // - WS up → rare 5min safety net only (Channels pushes live updates)
    // Hidden tab/app never polls.
    let pollId = null;
    const clearPoll = () => {
      if (pollId) {
        clearInterval(pollId);
        pollId = null;
      }
    };
    const armPoll = () => {
      clearPoll();
      if (cancelled) return;
      const interval = isWsConnected()
        ? NOTIFICATIONS_POLL_MS_WS_UP
        : NOTIFICATIONS_POLL_MS_WS_DOWN;
      pollId = setInterval(() => {
        if (cancelled || !isUiVisible()) return;
        // Re-arm if WS connectivity flipped since last tick.
        const nextInterval = isWsConnected()
          ? NOTIFICATIONS_POLL_MS_WS_UP
          : NOTIFICATIONS_POLL_MS_WS_DOWN;
        if (nextInterval !== interval) {
          armPoll();
          return;
        }
        refreshUnreadFromRest();
      }, interval);
    };

    (async () => {
      try {
        const data = await getNotifications(authToken);
        const rows = (Array.isArray(data) ? data : data?.results ?? []).map(normalizeNotification);
        if (!cancelled) {
          setNotifications(rows);
          const unread = rows.filter((row) => !row.is_read).length;
          setUnreadCount(unread);
          await syncAppBadge(unread);
        }
      } catch (error) {
        safeWarn('Failed to load notifications', error);
      }
    })();

    if (WS_ENABLED) {
      const url = `${WS_BASE_URL}${WS_ROUTE}?token=${authToken}`;
      connect(url);
    } else {
      logWsDev({ state: 'skipped' });
      devLog(wsSkipReason());
    }
    armPoll();

    const onBecameVisible = () => {
      if (cancelled || !isUiVisible()) return;
      // Live inbox already comes from Channels while connected — no REST storm on focus.
      if (isWsConnected()) return;
      refreshUnreadFromRest();
    };
    const onAppStateChange = (next) => {
      if (next === 'active') onBecameVisible();
    };
    const appStateSub = AppState.addEventListener('change', onAppStateChange);
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onBecameVisible);
    }

    return () => {
      cancelled = true;
      clearPoll();
      clearReconnectTimer();
      clearUnreadConfirmTimer();
      appStateSub?.remove?.();
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onBecameVisible);
      }
      closeSocket({ intentional: true });
    };
  }, [authToken, isAuthenticated, refreshUnreadFromRest]);

  return (
    <WebSocketContext.Provider
      value={{
        notifications,
        chatMessages,
        unreadCount,
        setNotifications,
        refreshNotifications,
        refreshUnreadFromRest,
        removeNotification,
      }}
    >
      {children}
    </WebSocketContext.Provider>
  );
};
