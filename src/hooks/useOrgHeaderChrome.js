/**
 * Org workspace header actions: calendar (→ Fleet Deadlines), notifications, company account + unread badge.
 */

import { useCallback, useContext, useState } from 'react';
import { DrawerActions, useFocusEffect, useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { listOrgFleet } from '../api/fleet';
import { WebSocketContext } from '../context/WebSocketManager';
import { isWsConnected } from '../notifications/wsConnectionState';
import { STORAGE_KEYS } from '../constants/storageKeys';
import {
  navigateToNotifications,
  navigateToOrgCalendar,
  navigateToOrgCompanyAccount,
} from '../navigation/webNavigation';
import {
  isServiceCenterOnlyOrg,
  organizationMembershipFor,
  orgShowsFleetSurfaces,
  readOrganizationMemberships,
  resolveActiveOrganizationId,
} from '../utils/orgWorkspace';
import { isDriverMembership } from '../utils/orgRoleHome';

function urgencyCount(fleetRows) {
  return (Array.isArray(fleetRows) ? fleetRows : []).filter((row) => {
    const status = row?.readiness?.status;
    return status === 'not_ready' || status === 'expiring_soon';
  }).length;
}

export default function useOrgHeaderChrome({ loadCalendarBadge = true } = {}) {
  const navigation = useNavigation();
  const { unreadCount, refreshUnreadFromRest } = useContext(WebSocketContext);
  const [calendarBadgeCount, setCalendarBadgeCount] = useState(0);
  const [isDriver, setIsDriver] = useState(false);
  const [activeOrgId, setActiveOrgId] = useState(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;

      const load = async () => {
        try {
          const rows = await readOrganizationMemberships();
          const orgId = await AsyncStorage.getItem(STORAGE_KEYS.CURRENT_ORGANIZATION_ID);
          const active = organizationMembershipFor(rows, orgId) || rows[0] || null;
          if (!cancelled) {
            setIsDriver(isDriverMembership(active));
            setActiveOrgId(active?.id ?? null);
          }

          if (loadCalendarBadge) {
            const token = await AsyncStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
            const skipFleetBadge =
              !active?.id ||
              !token ||
              isDriverMembership(active) ||
              isServiceCenterOnlyOrg(active) ||
              !orgShowsFleetSurfaces(active);
            if (!skipFleetBadge) {
              const resolved = await resolveActiveOrganizationId(active.id);
              const data = await listOrgFleet(token, resolved, {});
              const list = Array.isArray(data?.results)
                ? data.results
                : Array.isArray(data)
                  ? data
                  : [];
              if (!cancelled) setCalendarBadgeCount(urgencyCount(list));
            } else if (!cancelled) {
              setCalendarBadgeCount(0);
            }
          }
        } catch {
          /* keep prior badge */
        }
        // Live badge from Channels while WS is up — skip REST on every screen focus.
        if (!isWsConnected() && typeof refreshUnreadFromRest === 'function') {
          refreshUnreadFromRest();
        }
      };

      load();
      return () => {
        cancelled = true;
      };
    }, [loadCalendarBadge, refreshUnreadFromRest]),
  );

  const openCalendar = useCallback(() => {
    navigateToOrgCalendar(navigation);
  }, [navigation]);

  const openNotifications = useCallback(() => {
    navigateToNotifications(navigation, {
      returnTo: 'OrgHome',
      backLabelKey: 'org.home.title',
    });
  }, [navigation]);

  const openProfile = useCallback(() => {
    // Org chrome profile → Company hub on personal Account tab first.
    navigateToOrgCompanyAccount(navigation, { orgId: activeOrgId, tab: 'account' });
  }, [activeOrgId, navigation]);

  const openMenu = useCallback(() => {
    let current = navigation;
    while (current) {
      if (typeof current.openDrawer === 'function') {
        current.openDrawer();
        return;
      }
      current = current.getParent?.();
    }
    navigation.dispatch?.(DrawerActions.openDrawer());
  }, [navigation]);

  const unread = unreadCount || 0;
  // In Working mode, surface personal unread on the hamburger so drivers open the drawer.
  const menuBadge = isDriver ? unread : 0;

  return {
    unreadCount: unread,
    menuBadge,
    calendarBadgeCount,
    openCalendar,
    openNotifications,
    openProfile,
    openMenu,
  };
}
