/**
 * Reset root stack when opening screens from the hamburger menu.
 * Back from those screens should return to Home / ShopHome, not stale detail history.
 */

import { Platform } from 'react-native';
import { CommonActions, DrawerActions } from '@react-navigation/native';
import { syncWebPath } from './authNavigation';
import {
  notifications,
  partnerDashboard,
  partnerProfile,
  partnerPublicPreview,
  partnerRepairs,
  partnerCalendar,
  partnerClients,
  partnerPromotions,
  partnerWarehouse,
  partnerInvoicing,
  partnerUpgrade,
  partnerServices,
  partnerNotifications,
  partnerSwitchCenter,
  profile,
  repairRequests,
  serviceHistory,
  vehicleAdd,
  vehicles,
} from './webRoutes';

export function getRootNavigation(navigation) {
  let current = navigation;
  while (current.getParent?.()) {
    current = current.getParent();
  }
  return current;
}

export function isShopDrawerNavigation(navigation) {
  return navigation.getState?.()?.type === 'drawer';
}

export function isRootNavigation(navigation) {
  return !navigation.getParent?.();
}

const SHOP_DASHBOARD_HOME_ROUTE = {
  name: 'ShopHome',
  state: { routes: [{ name: 'ShopDashboard' }], index: 0 },
};

/** ShopDashboard lives inside ShopDrawer — never flat-navigate from root stack. */
export function navigateToShopDashboard(navigation) {
  if (isShopDrawerNavigation(navigation)) {
    navigation.dispatch(DrawerActions.jumpTo('ShopDashboard'));
    return;
  }
  const root = getRootNavigation(navigation);
  if (Platform.OS === 'web') {
    root.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [SHOP_DASHBOARD_HOME_ROUTE],
      })
    );
    syncWebPath(partnerDashboard());
    requestAnimationFrame(() => syncWebPath(partnerDashboard()));
    return;
  }
  root.navigate('ShopHome', { screen: 'ShopDashboard' });
}

/**
 * Open the partner hamburger drawer from any screen.
 *
 * Complaints / Payments / Warehouse / etc. live on the root stack (outside
 * ShopDrawer) on web — there is no drawer ancestor. In that case jump to
 * ShopDashboard with openDrawer so ShopHomeScreen opens the menu.
 */
export function openPartnerDrawerMenu(navigation) {
  let current = navigation;
  while (current) {
    if (typeof current.openDrawer === 'function') {
      current.openDrawer();
      return;
    }
    if (typeof current.dispatch === 'function' && current.getState?.()?.type === 'drawer') {
      current.dispatch(DrawerActions.openDrawer());
      return;
    }
    current = current.getParent?.();
  }

  const root = getRootNavigation(navigation);
  const dashboardWithDrawer = {
    name: 'ShopHome',
    state: {
      routes: [{ name: 'ShopDashboard', params: { openDrawer: true } }],
      index: 0,
    },
  };
  if (Platform.OS === 'web') {
    root.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [dashboardWithDrawer],
      })
    );
    syncWebPath(partnerDashboard());
    requestAnimationFrame(() => syncWebPath(partnerDashboard()));
    return;
  }
  root.navigate('ShopHome', {
    screen: 'ShopDashboard',
    params: { openDrawer: true },
  });
}

const WEB_PATH_BY_SCREEN = {
  ClientVehicles: vehicles(),
  CreateVehicle: vehicleAdd(),
  ClientActivity: notifications(),
  ClientNotifications: notifications(),
  ClientRepairs: repairRequests(),
  ClientServiceHistory: serviceHistory(),
  ClientProfile: profile(),
};

const SHOP_WEB_PATH_BY_SCREEN = {
  ShopProfile: (params) => {
    if (params?.expandSection === 'public_preview') {
      return partnerPublicPreview();
    }
    return partnerProfile(params);
  },
  RepairsList: () => partnerRepairs(),
  AuthorizedClients: () => partnerClients(),
  ShopPromotions: () => partnerPromotions(),
  ShopInvoicing: () => partnerInvoicing(),
  ShopSubscriptionUpgrade: () => partnerUpgrade(),
  ShopServiceMenu: () => partnerServices(),
  NotificationsList: () => partnerNotifications(),
  ChooseShop: () => partnerSwitchCenter(),
  ShopWarehouse: () => partnerWarehouse(),
  ShopCalendar: () => partnerCalendar(),
};

function resolveDrawerWebPath(screenName, params) {
  if (screenName === 'ClientRepairs' && (params?.initialTab === 'offers' || params?.tab === 'offers')) {
    return repairRequests({ tab: 'offers' });
  }
  return WEB_PATH_BY_SCREEN[screenName] || null;
}

function resolveShopDrawerWebPath(screenName, params) {
  const resolver = SHOP_WEB_PATH_BY_SCREEN[screenName];
  return resolver ? resolver(params) : null;
}

export function resetFromClientDrawer(navigation, screenName, params) {
  const root = getRootNavigation(navigation);
  const target = params ? { name: screenName, params } : { name: screenName };
  root.dispatch(
    CommonActions.reset({
      index: 1,
      routes: [{ name: 'Home' }, target],
    })
  );
  if (Platform.OS === 'web') {
    const webPath = resolveDrawerWebPath(screenName, params);
    if (webPath) {
      syncWebPath(webPath);
      requestAnimationFrame(() => syncWebPath(webPath));
    }
  }
}

export function resetFromShopDrawer(navigation, screenName, params) {
  const root = getRootNavigation(navigation);
  if (params !== undefined) {
    root.navigate(screenName, params);
  } else {
    root.navigate(screenName);
  }
  if (Platform.OS === 'web') {
    const webPath = resolveShopDrawerWebPath(screenName, params);
    if (webPath) {
      syncWebPath(webPath);
      requestAnimationFrame(() => syncWebPath(webPath));
    }
  }
}

/** Shop Repairs tab lives inside ShopDrawer — reset stack + select that drawer route. */
export function resetShopDrawerRepairs(navigation) {
  const root = getRootNavigation(navigation);
  root.dispatch(
    CommonActions.reset({
      index: 0,
      routes: [
        {
          name: 'ShopHome',
          state: {
            index: 1,
            routes: [{ name: 'ShopDashboard' }, { name: 'RepairsList' }],
          },
        },
      ],
    })
  );
  if (Platform.OS === 'web') {
    syncWebPath(partnerRepairs());
    requestAnimationFrame(() => syncWebPath(partnerRepairs()));
  }
}

/** Shop Calendar lives inside ShopDrawer — reset stack + select calendar with localized web path. */
export function resetShopDrawerCalendar(navigation, params = {}) {
  const routeParams = {
    returnTo: 'ShopDashboard',
    backLabel: 'Home',
    ...params,
  };
  const root = getRootNavigation(navigation);
  root.dispatch(
    CommonActions.reset({
      index: 0,
      routes: [
        {
          name: 'ShopHome',
          state: {
            index: 1,
            routes: [{ name: 'ShopDashboard' }, { name: 'ShopCalendar', params: routeParams }],
          },
        },
      ],
    })
  );
  if (Platform.OS === 'web') {
    syncWebPath(partnerCalendar());
    requestAnimationFrame(() => syncWebPath(partnerCalendar()));
  }
}
