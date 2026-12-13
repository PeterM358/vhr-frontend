/**
 * Web-only path normalization and linking helpers.
 * Maps legacy URLs to canonical user-facing paths.
 */

import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CommonActions,
  getPathFromState as getPathFromStateDefault,
  getStateFromPath as getStateFromPathDefault,
} from '@react-navigation/native';
import { linkingConfig } from './linkingConfig';
import { syncWebDocumentTitle } from './webDocumentTitle';
import { storeAuthReturnUrl, syncWebPath } from './authNavigation';
import { resolveLegacyShopPath } from '../api/seo';
import { resolveIsPartnerSession } from '../utils/partnerSession';
import { resolveIsOrgOnlySession } from '../utils/orgWorkspace';
import {
  getLegacyRedirectTarget,
  getNavigationStateFromSeoPath,
  getSeoPathFromNavigationState,
} from '../utils/seo/seoPaths';
import {
  dashboard,
  documents,
  normalizeWebPath,
  notifications,
  parseRouteQuery,
  parseServiceRecordQuery,
  partnerDashboard,
  partnerProfile,
  partnerPublicPreview,
  partnerRepairs,
  partnerRepairOffer,
  partnerBookings,
  partnerCalendar,
  partnerClients,
  partnerPromotions,
  partnerWarehouse,
  partnerInvoicing,
  partnerServices,
  partnerNotifications,
  partnerSwitchCenter,
  partnerAddServiceCenter,
  partnerServiceCenters,
  partnerAnalytics,
  partnerWorkforce,
  partnerDocumentImports,
  partnerDocumentImportDetail,
  partnerComplaints,
  partnerOrganizationWorkforce,
  partnerOrganizationWorkforceMember,
  partnerOrganizationWarehouse,
  partnerOrganizationMaterialNew,
  partnerOrganizationMaterialEdit,
  partnerOrganizationToolAsset,
  partnerOrganizationToolNumber,
  partnerOrganizationWarehouseLocation,
  partnerOrganizationWarehouseZone,
  partnerOrganizationWarehouseAddress,
  partnerOrganizationTasks,
  partnerOrganizationCreateTask,
  partnerOrganizationOperations,
  profile,
  repairRequests,
  repairRequestNew,
  repairRequestDetail,
  repairDetailWebPath,
  serviceCenters,
  serviceCenterProfile,
  serviceHistory,
  vehicleAdd,
  vehicleDetail,
  vehicleServiceRecordNew,
  vehicleServiceRecordCenter,
  vehicleServiceRecordCenterAdd,
  vehicleReminderNew,
  vehicleManageServiceCenters,
  vehicleSpecs,
  vehicles,
} from './webRoutes';
import { toCanonicalPublicPath, toCanonicalAppPath, localizeCanonicalPath } from './localizedRoutes';
import { STORAGE_KEY_LOCALE, SUPPORTED_LOCALES, getLocale, syncLocaleFromWebPathname } from '../i18n';
import { isPolicySlug, policyPath } from '../policies/policySlugs';

function findFocusedRoute(state) {
  if (!state?.routes?.length) return null;
  const index = typeof state.index === 'number' ? state.index : state.routes.length - 1;
  let route = state.routes[index];
  while (route?.state?.routes?.length) {
    const nestedIndex =
      typeof route.state.index === 'number' ? route.state.index : route.state.routes.length - 1;
    route = route.state.routes[nestedIndex];
  }
  return route;
}

function buildServiceRecordPathSuffix(params = {}) {
  const query = new URLSearchParams();
  if (params.type != null && params.type !== '') {
    query.set('type', String(params.type));
  }
  const serialized = query.toString();
  return serialized ? `?${serialized}` : '';
}

function vehicleStackState(tailRoutes) {
  const homeRoute = {
    name: 'Home',
    state: { routes: [{ name: 'HomeMain' }], index: 0 },
  };
  return {
    index: tailRoutes.length,
    routes: [homeRoute, ...tailRoutes],
  };
}

/**
 * Absolute path for the focused route (leading "/").
 * React Navigation pushState requires absolute paths — relative paths stack onto the current URL.
 */
export function getCanonicalWebPath(state) {
  const route = findFocusedRoute(state);
  if (!route?.name) return null;

  const params = route.params || {};
  const vehicleId = params.vehicleId;

  switch (route.name) {
    case 'PublicHome':
      return '/';
    case 'Home':
    case 'HomeMain':
      return dashboard();
    case 'ClientVehicles':
      return vehicles();
    case 'CreateVehicle':
      return vehicleAdd();
    case 'VehicleDetail':
      return vehicleId != null ? vehicleDetail(vehicleId) : vehicles();
    case 'VehicleSpecs':
      return vehicleId != null ? vehicleSpecs(vehicleId) : vehicles();
    case 'LogServiceRecord':
      return vehicleId != null
        ? vehicleServiceRecordNew(vehicleId, { type: params.type })
        : vehicles();
    case 'AddObligationPayment':
      return vehicleId != null
        ? vehicleReminderNew({
            vehicleId,
            reminderType: params.initialReminderType || params.reminderType || params.type,
          })
        : vehicles();
    case 'ManageVehicleServiceCenters':
      return vehicleId != null ? vehicleManageServiceCenters(vehicleId) : vehicles();
    case 'ServiceRecordServiceCenter':
      return vehicleId != null ? vehicleServiceRecordCenter(vehicleId) : vehicles();
    case 'AddManualServiceCenter':
      return vehicleId != null ? vehicleServiceRecordCenterAdd(vehicleId) : vehicles();
    case 'ClientActivity':
    case 'ClientNotifications':
      return notifications();
    case 'ClientRepairs': {
      const tab = params.initialTab || params.tab;
      return tab === 'offers' ? repairRequests({ tab: 'offers' }) : repairRequests();
    }
    case 'CreateRepair': {
      const serviceCenter = params.serviceCenter ?? params.shopId;
      return repairRequestNew({
        serviceCenter,
        repairType: params.repairType,
        vehicleType: params.vehicleType,
      });
    }
    case 'RepairDetail':
      return repairDetailWebPath(params);
    case 'OffersScreen':
      return repairRequests({ tab: 'offers' });
    case 'ClientServiceHistory':
      return serviceHistory();
    case 'ClientBookings':
      return `${dashboard()}/bookings`;
    case 'ClientDocuments':
      return documents();
    case 'ClientProfile':
      return profile();
    case 'ShopMap':
      return serviceCenters({
        vehicleId: params.vehicleId,
        returnTo: params.returnTo,
        repairType: params.repairType,
        vehicleType: params.vehicleType,
        citySlug: params.citySlug,
        focusShopId: params.focusShopId ?? params.shopId,
      });
    case 'ShopDetail':
      if (params.centerSlug) {
        return serviceCenterProfile(params.centerSlug, {
          vehicleId: params.vehicleId,
          returnTo: params.returnTo,
        });
      }
      return serviceCenters({
        vehicleId: params.vehicleId,
        returnTo: params.returnTo,
      });
    case 'ShopProfile':
      if (params.expandSection === 'public_preview') {
        return partnerPublicPreview();
      }
      return partnerProfile({
        requireSetup: params.requireSetup,
        expandSection: params.expandSection,
        returnTo: params.returnTo,
        invoiceId: params.invoiceId,
      });
    case 'ShopHome':
    case 'ShopDashboard':
      return partnerDashboard();
    case 'RepairsList':
      return partnerRepairs();
    case 'ShopCalendar':
      return partnerCalendar();
    case 'AuthorizedClients':
      return partnerClients();
    case 'ShopPromotions':
      return partnerPromotions();
    case 'ShopWarehouse':
      return partnerWarehouse();
    case 'ShopInvoicing':
      return partnerInvoicing();
    case 'ShopServiceMenu':
      return partnerServices();
    case 'NotificationsList':
    case 'ShopNotificationsScreen':
      return partnerNotifications();
    case 'ChooseShop':
      return partnerSwitchCenter(params);
    case 'AddPartnerServiceCenter':
      return partnerAddServiceCenter(params);
    case 'PartnerServiceCenters':
      return partnerServiceCenters();
    case 'PartnerBookings':
      return partnerBookings();
    case 'ShopAnalytics':
      return partnerAnalytics();
    case 'ShopWorkforce':
      return partnerWorkforce();
    case 'OrgWorkforceMemberDetail': {
      const membershipId = params.membershipId;
      if (membershipId == null) {
        return partnerOrganizationWorkforce({
          organizationId: params.organizationId || params.orgId,
        });
      }
      return partnerOrganizationWorkforceMember(membershipId, {
        organizationId: params.organizationId || params.orgId,
      });
    }
    case 'OrgMaterialForm': {
      const stockId = params.stockId;
      const pathParams = {};
      if (params.organizationId != null) pathParams.organizationId = params.organizationId;
      else if (params.orgId != null) pathParams.organizationId = params.orgId;
      if (stockId == null || stockId === '' || stockId === 'new') {
        return partnerOrganizationMaterialNew(pathParams);
      }
      return partnerOrganizationMaterialEdit(stockId, pathParams);
    }
    case 'OrgToolNumber': {
      const pathParams = {};
      if (params.organizationId != null) pathParams.organizationId = params.organizationId;
      else if (params.orgId != null) pathParams.organizationId = params.orgId;
      if (params.materialId != null) pathParams.materialId = params.materialId;
      return partnerOrganizationToolNumber(pathParams);
    }
    case 'OrgToolAssetDetail': {
      const assetId = params.assetId;
      if (assetId == null) {
        return partnerOrganizationWarehouse({
          organizationId: params.organizationId || params.orgId,
          tab: 'tools',
        });
      }
      return partnerOrganizationToolAsset(assetId, {
        organizationId: params.organizationId || params.orgId,
      });
    }
    case 'OrgWarehouseLocationDetail': {
      const locationId = params.locationId;
      if (locationId == null) {
        return partnerOrganizationWarehouse({
          organizationId: params.organizationId || params.orgId,
          tab: 'list',
        });
      }
      return partnerOrganizationWarehouseLocation(locationId, {
        organizationId: params.organizationId || params.orgId,
      });
    }
    case 'OrgWarehouseZoneDetail': {
      const locationId = params.locationId;
      const zone = params.zone;
      if (locationId == null || zone == null || zone === '') {
        return partnerOrganizationWarehouse({
          organizationId: params.organizationId || params.orgId,
          tab: 'list',
        });
      }
      return partnerOrganizationWarehouseZone(locationId, zone, {
        organizationId: params.organizationId || params.orgId,
      });
    }
    case 'OrgWarehouseAddressDetail': {
      const locationId = params.locationId;
      if (locationId == null) {
        return partnerOrganizationWarehouse({
          organizationId: params.organizationId || params.orgId,
          tab: 'list',
        });
      }
      return partnerOrganizationWarehouseAddress(locationId, {
        organizationId: params.organizationId || params.orgId,
        ...(params.siteId != null ? { siteId: params.siteId } : {}),
        ...(params.zone ? { zone: params.zone } : {}),
      });
    }
    case 'ShopDocumentImports':
      return partnerDocumentImports();
    case 'ShopDocumentImportDetail': {
      const importId = params.importId;
      return importId != null ? partnerDocumentImportDetail(importId) : partnerDocumentImports();
    }
    case 'ShopComplaints':
      return partnerComplaints();
    case 'CreateOrUpdateOffer': {
      const repairId = params.repairId ?? params.existingOffer?.repair;
      if (repairId != null) {
        return partnerRepairOffer(repairId, {
          offerId: params.offerId ?? params.existingOffer?.id,
        });
      }
      return partnerRepairs();
    }
    case 'PublicPolicyPage': {
      const key = params.policyKey || params.policySlug;
      return isPolicySlug(key) ? policyPath(key) : policyPath('privacy');
    }
    default:
      return null;
  }
}

/** Parse dashboard vehicle paths (and legacy my-vehicles) into navigation state. */
export function getVehicleNavigationStateFromPath(path) {
  const trimmed = String(path || '').replace(/^\//, '').replace(/\/$/, '');
  if (!trimmed) return null;

  const [pathPart, queryPart] = trimmed.split('?');
  const query = parseServiceRecordQuery(queryPart);

  const legacy = pathPart.startsWith('my-vehicles');
  const base = legacy ? 'my-vehicles' : 'dashboard/vehicles';

  if (pathPart === base) {
    return vehicleStackState([{ name: 'ClientVehicles' }]);
  }
  if (pathPart === `${base}/add`) {
    return vehicleStackState([{ name: 'CreateVehicle' }]);
  }

  let match = pathPart.match(
    new RegExp(`^${base.replace('/', '\\/')}\\/(\\d+)\\/service-record\\/service-center\\/add$`)
  );
  if (match) {
    const id = parseInt(match[1], 10);
    if (!Number.isFinite(id)) return null;
    return vehicleStackState([
      { name: 'ClientVehicles' },
      { name: 'VehicleDetail', params: { vehicleId: id } },
      { name: 'LogServiceRecord', params: { vehicleId: id, ...query } },
      { name: 'AddManualServiceCenter', params: { vehicleId: id, ...query } },
    ]);
  }

  match = pathPart.match(
    new RegExp(`^${base.replace('/', '\\/')}\\/(\\d+)\\/service-record\\/service-center$`)
  );
  if (match) {
    const id = parseInt(match[1], 10);
    if (!Number.isFinite(id)) return null;
    return vehicleStackState([
      { name: 'ClientVehicles' },
      { name: 'VehicleDetail', params: { vehicleId: id } },
      { name: 'LogServiceRecord', params: { vehicleId: id, ...query } },
      { name: 'ServiceRecordServiceCenter', params: { vehicleId: id, ...query } },
    ]);
  }

  match = pathPart.match(new RegExp(`^${base.replace('/', '\\/')}\\/(\\d+)\\/service-record\\/new$`));
  if (match) {
    const id = parseInt(match[1], 10);
    if (!Number.isFinite(id)) return null;
    return vehicleStackState([
      { name: 'ClientVehicles' },
      { name: 'VehicleDetail', params: { vehicleId: id } },
      {
        name: 'LogServiceRecord',
        params: { vehicleId: id, ...query },
      },
    ]);
  }

  match = pathPart.match(new RegExp(`^${base.replace('/', '\\/')}\\/(\\d+)\\/reminders\\/new$`));
  if (match) {
    const id = parseInt(match[1], 10);
    if (!Number.isFinite(id)) return null;
    const reminderType = query.reminderType || query.type || query.initialReminderType;
    const routeParams = {
      vehicleId: id,
      returnTo: 'VehicleDetail',
      ...query,
    };
    if (reminderType) routeParams.initialReminderType = reminderType;
    return vehicleStackState([
      { name: 'ClientVehicles' },
      { name: 'VehicleDetail', params: { vehicleId: id } },
      { name: 'AddObligationPayment', params: routeParams },
    ]);
  }

  match = pathPart.match(new RegExp(`^${base.replace('/', '\\/')}\\/(\\d+)\\/service-centers$`));
  if (match) {
    const id = parseInt(match[1], 10);
    if (!Number.isFinite(id)) return null;
    return vehicleStackState([
      { name: 'ClientVehicles' },
      { name: 'VehicleDetail', params: { vehicleId: id } },
      { name: 'ManageVehicleServiceCenters', params: { vehicleId: id, returnTo: 'VehicleDetail' } },
    ]);
  }

  match = pathPart.match(new RegExp(`^${base.replace('/', '\\/')}\\/(\\d+)\\/specs$`));
  if (match) {
    const id = parseInt(match[1], 10);
    if (!Number.isFinite(id)) return null;
    return vehicleStackState([
      { name: 'ClientVehicles' },
      { name: 'VehicleDetail', params: { vehicleId: id } },
      { name: 'VehicleSpecs', params: { vehicleId: id } },
    ]);
  }

  match = pathPart.match(new RegExp(`^${base.replace('/', '\\/')}\\/(\\d+)$`));
  if (match) {
    const id = parseInt(match[1], 10);
    if (!Number.isFinite(id)) return null;
    const expandReminders =
      query.expandReminders === '1' ||
      query.expandReminders === 'true' ||
      query.expandReminders === true;
    return vehicleStackState([
      { name: 'ClientVehicles' },
      {
        name: 'VehicleDetail',
        params: {
          vehicleId: id,
          ...(expandReminders ? { expandReminders: true } : {}),
        },
      },
    ]);
  }

  return null;
}

/** Parse dashboard section paths (notifications, repairs, service history, etc.). */
export function getDashboardNavigationStateFromPath(path) {
  const trimmed = String(path || '').replace(/^\//, '').replace(/\/$/, '');
  if (!trimmed.startsWith('dashboard/')) return null;
  if (trimmed.startsWith('dashboard/vehicles')) return null;

  const [pathPart, queryPart] = trimmed.split('?');
  const query = parseRouteQuery(queryPart);

  if (pathPart === 'dashboard/notifications') {
    return vehicleStackState([
      {
        name: 'ClientActivity',
        params: { initialTab: 'inbox', returnTo: 'Home', backLabelKey: 'navigation.dashboard' },
      },
    ]);
  }
  if (pathPart === 'dashboard/repair-requests') {
    const tab = query.tab || 'open';
    return vehicleStackState([{ name: 'ClientRepairs', params: { initialTab: tab } }]);
  }
  if (pathPart === 'dashboard/repair-requests/new') {
    const serviceCenter = query.serviceCenter || query.serviceCenterId || query.shopId;
    const centerId = serviceCenter != null ? parseInt(String(serviceCenter), 10) : null;
    const routeParams = {
      repairType: query.repairType || undefined,
      vehicleType: query.vehicleType || undefined,
      mode: query.mode || 'request',
    };
    const vehicleIdRaw = query.vehicleId || query.vehicle_id;
    if (vehicleIdRaw != null && vehicleIdRaw !== '') {
      const vid = parseInt(String(vehicleIdRaw), 10);
      if (Number.isFinite(vid)) routeParams.vehicleId = vid;
    }
    if (centerId != null && Number.isFinite(centerId)) {
      routeParams.serviceCenter = centerId;
      routeParams.shopId = centerId;
      routeParams.targetingMode = 'selected_centers';
      routeParams.selectedCenterIds = [centerId];
    }
    return vehicleStackState([{ name: 'CreateRepair', params: routeParams }]);
  }
  const repairDetailMatch = pathPart.match(/^dashboard\/repair-requests\/(\d+)$/);
  if (repairDetailMatch) {
    const repairId = parseInt(repairDetailMatch[1], 10);
    if (!Number.isFinite(repairId)) return null;
    return vehicleStackState([
      { name: 'ClientRepairs' },
      { name: 'RepairDetail', params: { repairId, returnTo: 'ClientRepairs' } },
    ]);
  }
  if (pathPart === 'dashboard/offers') {
    return vehicleStackState([{ name: 'ClientRepairs', params: { initialTab: 'offers' } }]);
  }
  if (pathPart === 'dashboard/service-history') {
    return vehicleStackState([{ name: 'ClientServiceHistory' }]);
  }
  if (pathPart === 'dashboard/bookings') {
    return vehicleStackState([
      {
        name: 'ClientBookings',
        params: {
          title: 'Bookings',
          body: 'Your upcoming and past service bookings will appear here.',
        },
      },
    ]);
  }
  if (pathPart === 'dashboard/documents') {
    return vehicleStackState([
      {
        name: 'ClientDocuments',
        params: {
          title: 'Documents',
          body: 'Vehicle documents, invoices and warranty files will be collected here.',
        },
      },
    ]);
  }
  if (pathPart === 'dashboard/profile') {
    return vehicleStackState([{ name: 'ClientProfile' }]);
  }

  return null;
}

function getRootNavigation(navigation) {
  let current = navigation;
  while (current.getParent?.()) {
    current = current.getParent();
  }
  return current;
}

/** Client/partner dashboard paths that require sign-in on web. */
export function isProtectedWebPath(path) {
  const raw = String(path || '').split('?')[0];
  // Email / localized links arrive as /bg/partner/upgrade — strip lang first.
  const canonical = toCanonicalAppPath(raw) || raw;
  const pathOnly = String(canonical || '')
    .replace(/^\//, '')
    .replace(/\/$/, '');
  return (
    pathOnly === 'dashboard' ||
    pathOnly.startsWith('dashboard/') ||
    pathOnly.startsWith('partner/')
  );
}

/** Reset the root stack from a canonical browser path (login return URLs, web deep links). */
export function resetNavigationToCanonicalPath(navigation, path) {
  const normalized = normalizeWebPath(path);
  const state = resolveNavigationStateFromCanonicalPath(normalized);
  if (!state?.routes?.length) {
    return false;
  }
  const root = getRootNavigation(navigation);
  root.dispatch(
    CommonActions.reset({
      index: typeof state.index === 'number' ? state.index : state.routes.length - 1,
      routes: state.routes,
    })
  );
  syncWebPath(normalized);
  if (Platform.OS === 'web') {
    requestAnimationFrame(() => syncWebPath(normalized));
  }
  return true;
}

/** Parse public policy page paths (/privacy, /terms, …) into navigation state. */
export function getPolicyNavigationStateFromPath(path) {
  const trimmed = String(path || '').replace(/^\//, '').replace(/\/$/, '');
  const segment = trimmed.split('?')[0].split('/')[0];
  if (!isPolicySlug(segment)) {
    return null;
  }
  return {
    routes: [{ name: 'PublicPolicyPage', params: { policyKey: segment } }],
  };
}

/** Resolve a canonical absolute web path into a navigation state (web deep links). */
export function resolveNavigationStateFromCanonicalPath(input) {
  const normalized = normalizeWebLinkingPath(String(input || '').replace(/^\//, ''));
  const inviteMatch = String(normalized || '').match(/^organization-invite\/([^/?#]+)/);
  if (inviteMatch) {
    return {
      routes: [
        {
          name: 'OrganizationMembershipInvite',
          params: { token: decodeURIComponent(inviteMatch[1]) },
        },
      ],
    };
  }
  // Policies before SEO discovery — single-segment policy slugs must not become repair_first.
  const policyState = getPolicyNavigationStateFromPath(normalized);
  if (policyState) {
    return policyState;
  }
  const serviceCenterState = getServiceCenterNavigationStateFromPath(normalized);
  if (serviceCenterState?.redirectPath) {
    const redirected = normalizeWebLinkingPath(
      String(serviceCenterState.redirectPath).replace(/^\//, '')
    );
    const redirectedState = getServiceCenterNavigationStateFromPath(redirected);
    if (redirectedState?.routes) {
      return redirectedState;
    }
  }
  if (serviceCenterState?.routes) {
    return serviceCenterState;
  }
  const partnerState = getPartnerNavigationStateFromPath(normalized);
  if (partnerState) {
    return partnerState;
  }
  const vehicleState = getVehicleNavigationStateFromPath(normalized);
  if (vehicleState) {
    return vehicleState;
  }
  const dashboardState = getDashboardNavigationStateFromPath(normalized);
  if (dashboardState) {
    return dashboardState;
  }
  return getStateFromPathDefault(normalized, linkingConfig);
}

/** Parse public service center and SEO discovery paths into navigation state. */
export function getServiceCenterNavigationStateFromPath(path) {
  const trimmed = String(path || '').replace(/^\//, '').replace(/\/$/, '');
  const [pathPart, queryPart] = trimmed.split('?');
  const query = parseRouteQuery(queryPart);
  const vehicleContext = buildVehicleAuthorizeRouteParams(query);

  if (query.type === 'city' && query.citySlug) {
    return {
      routes: [
        {
          name: 'ShopMap',
          params: { citySlug: String(query.citySlug).toLowerCase(), ...vehicleContext },
        },
      ],
    };
  }

  if (pathPart === 'service-centers') {
    const params = { ...vehicleContext };
    if (query.repairType) params.repairType = String(query.repairType);
    if (query.vehicleType) params.vehicleType = String(query.vehicleType);
    if (query.citySlug) params.citySlug = String(query.citySlug).toLowerCase();
    if (query.focusShopId || query.shopId) {
      params.focusShopId = String(query.focusShopId || query.shopId);
    }
    return {
      routes: [{ name: 'ShopMap', params }],
    };
  }

  const legacyRedirect = getLegacyRedirectTarget(pathPart);
  if (legacyRedirect) {
    return { redirectPath: legacyRedirect };
  }

  const seoState = getNavigationStateFromSeoPath(pathPart);
  if (seoState?.routes) {
    return mergeVehicleAuthorizeContext(seoState, vehicleContext);
  }

  return null;
}

function buildVehicleAuthorizeRouteParams(query = {}) {
  const params = {};
  const vehicleId = parseVehicleIdFromQuery(query);
  if (vehicleId != null) {
    params.vehicleId = vehicleId;
  }
  if (query.returnTo) {
    params.returnTo = String(query.returnTo);
  }
  return params;
}

function parseVehicleIdFromQuery(query = {}) {
  const raw = query.vehicleId || query.vehicle_id;
  if (raw == null || raw === '') return null;
  const id = parseInt(String(raw), 10);
  return Number.isFinite(id) ? id : null;
}

function parseOrganizationIdFromQuery(query = {}) {
  const raw = query.organizationId || query.organization_id;
  if (raw == null || raw === '') return null;
  const id = parseInt(String(raw), 10);
  return Number.isFinite(id) ? id : null;
}

function mergeVehicleAuthorizeContext(state, vehicleContext) {
  if (!vehicleContext || !Object.keys(vehicleContext).length) {
    return state;
  }
  return {
    ...state,
    routes: (state.routes || []).map((route) => ({
      ...route,
      params: { ...(route.params || {}), ...vehicleContext },
    })),
  };
}

/** Parse partner dashboard/profile paths into navigation state. */
export function getPartnerNavigationStateFromPath(path) {
  const trimmed = String(path || '').replace(/^\//, '').replace(/\/$/, '');
  if (!trimmed.startsWith('partner/')) return null;

  const [pathPart, queryPart] = trimmed.split('?');
  const query = parseRouteQuery(queryPart);

  const partnerHome = {
    name: 'ShopHome',
    state: { routes: [{ name: 'ShopDashboard' }], index: 0 },
  };
  const orgHome = {
    name: 'OrgHome',
    state: { routes: [{ name: 'OrgOverview' }], index: 0 },
  };

  if (pathPart === 'partner/dashboard') {
    return {
      routes: [partnerHome],
    };
  }
  if (pathPart === 'partner/profile') {
    const params = {};
    if (query.requireSetup === 'true' || query.requireSetup === true) {
      params.requireSetup = true;
    }
    if (query.expandSection) {
      params.expandSection = String(query.expandSection);
    }
    if (query.returnTo) {
      params.returnTo = String(query.returnTo);
    }
    if (query.invoiceId) {
      params.invoiceId = String(query.invoiceId);
    }
    return {
      routes: [{ name: 'ShopProfile', params }],
    };
  }
  if (pathPart === 'partner/public-preview') {
    return {
      routes: [{ name: 'ShopProfile', params: { expandSection: 'public_preview', ...query } }],
    };
  }
  if (pathPart === 'partner/repairs') {
    const listParams = {};
    const listTab = query.tab || query.initialTab || query.statusFilter;
    if (listTab) {
      listParams.initialTab = String(listTab);
    }
    return {
      routes: [
        {
          name: 'ShopHome',
          state: {
            index: 1,
            routes: [
              { name: 'ShopDashboard' },
              {
                name: 'RepairsList',
                params: Object.keys(listParams).length ? listParams : undefined,
              },
            ],
          },
        },
      ],
    };
  }
  const partnerRepairOfferMatch = pathPart.match(/^partner\/repairs\/(\d+)\/offer$/);
  if (partnerRepairOfferMatch) {
    const repairId = parseInt(partnerRepairOfferMatch[1], 10);
    const offerParams = { repairId };
    if (query.offerId) {
      offerParams.offerId = parseInt(query.offerId, 10);
    }
    return {
      routes: [
        {
          name: 'ShopHome',
          state: {
            index: 1,
            routes: [{ name: 'ShopDashboard' }, { name: 'RepairsList' }],
          },
        },
        {
          name: 'RepairDetail',
          params: {
            repairId,
            returnTo: 'RepairsList',
            backLabelKey: 'drawer.partner.repairs',
          },
        },
        { name: 'CreateOrUpdateOffer', params: offerParams },
      ],
      index: 2,
    };
  }
  const partnerRepairDetailMatch = pathPart.match(/^partner\/repairs\/(\d+)$/);
  if (partnerRepairDetailMatch) {
    const repairId = parseInt(partnerRepairDetailMatch[1], 10);
    if (!Number.isFinite(repairId)) return null;
    const listParams = {};
    const listTab = query.tab || query.initialTab || query.statusFilter;
    if (listTab) {
      listParams.initialTab = String(listTab);
    }
    return {
      routes: [
        {
          name: 'ShopHome',
          state: {
            index: 1,
            routes: [
              { name: 'ShopDashboard' },
              {
                name: 'RepairsList',
                params: Object.keys(listParams).length ? listParams : undefined,
              },
            ],
          },
        },
        {
          name: 'RepairDetail',
          params: {
            repairId,
            returnTo: 'RepairsList',
            backLabelKey: 'drawer.partner.repairs',
            ...(listParams.initialTab ? { initialTab: listParams.initialTab } : {}),
          },
        },
      ],
      index: 1,
    };
  }
  if (pathPart === 'partner/calendar') {
    return {
      routes: [
        {
          name: 'ShopHome',
          state: {
            index: 1,
            routes: [
              { name: 'ShopDashboard' },
              {
                name: 'ShopCalendar',
                params: { returnTo: 'ShopDashboard', backLabel: 'Home' },
              },
            ],
          },
        },
      ],
    };
  }
  if (pathPart === 'partner/warehouse') {
    return {
      routes: [partnerHome, { name: 'ShopWarehouse' }],
      index: 1,
    };
  }
  if (pathPart === 'partner/clients') {
    return {
      routes: [partnerHome, { name: 'AuthorizedClients' }],
      index: 1,
    };
  }
  if (pathPart === 'partner/promotions') {
    return {
      routes: [partnerHome, { name: 'ShopPromotions' }],
      index: 1,
    };
  }
  if (pathPart === 'partner/invoicing') {
    return {
      routes: [partnerHome, { name: 'ShopInvoicing' }],
      index: 1,
    };
  }
  if (pathPart === 'partner/services') {
    return {
      routes: [partnerHome, { name: 'ShopServiceMenu' }],
      index: 1,
    };
  }
  if (pathPart === 'partner/notifications') {
    return {
      routes: [partnerHome, { name: 'NotificationsList' }],
      index: 1,
    };
  }
  if (pathPart === 'partner/switch-center') {
    return {
      routes: [partnerHome, { name: 'ChooseShop' }],
      index: 1,
    };
  }
  if (pathPart === 'partner/switch-center/add') {
    return {
      routes: [
        partnerHome,
        { name: 'ChooseShop' },
        { name: 'AddPartnerServiceCenter' },
      ],
      index: 2,
    };
  }
  if (pathPart === 'partner/service-centers') {
    return {
      routes: [partnerHome, { name: 'PartnerServiceCenters' }],
      index: 1,
    };
  }
  if (pathPart === 'partner/bookings') {
    return {
      routes: [
        partnerHome,
        {
          name: 'PartnerBookings',
          params: {
            title: 'Bookings',
            body: 'Your service center bookings and appointment history will appear here.',
          },
        },
      ],
      index: 1,
    };
  }
  if (pathPart === 'partner/upgrade') {
    return { routes: [partnerHome, { name: 'ShopSubscriptionUpgrade' }], index: 1 };
  }
  if (pathPart === 'partner/analytics') {
    return { routes: [partnerHome, { name: 'ShopAnalytics' }], index: 1 };
  }
  if (pathPart === 'partner/workforce') {
    return { routes: [partnerHome, { name: 'ShopWorkforce' }], index: 1 };
  }
  if (pathPart === 'partner/document-imports') {
    return { routes: [partnerHome, { name: 'ShopDocumentImports' }], index: 1 };
  }
  const importDetailMatch = pathPart.match(/^partner\/document-imports\/(\d+)$/);
  if (importDetailMatch) {
    const importId = parseInt(importDetailMatch[1], 10);
    return {
      routes: [
        partnerHome,
        { name: 'ShopDocumentImports' },
        { name: 'ShopDocumentImportDetail', params: { importId } },
      ],
      index: 2,
    };
  }
  if (pathPart === 'partner/complaints') {
    return { routes: [partnerHome, { name: 'ShopComplaints' }], index: 1 };
  }
  if (pathPart === 'partner/organization' || pathPart === 'partner/organization/') {
    return { routes: [orgHome], index: 0 };
  }
  if (pathPart === 'partner/organization/calendar') {
    return {
      routes: [
        {
          name: 'OrgHome',
          state: {
            index: 1,
            routes: [{ name: 'OrgOverview' }, { name: 'OrgCalendar' }],
          },
        },
      ],
      index: 0,
    };
  }
  if (pathPart === 'partner/organization/network') {
    return {
      routes: [
        {
          name: 'OrgHome',
          state: {
            index: 1,
            routes: [{ name: 'OrgOverview' }, { name: 'OrgNetwork' }],
          },
        },
      ],
      index: 0,
    };
  }
  if (pathPart === 'partner/organization/workforce') {
    const params = {};
    const organizationId = parseOrganizationIdFromQuery(query);
    if (organizationId) {
      params.organizationId = organizationId;
    }
    return {
      routes: [
        {
          name: 'OrgHome',
          state: {
            index: 1,
            routes: [
              { name: 'OrgOverview' },
              { name: 'OrgWorkforce', params: Object.keys(params).length ? params : undefined },
            ],
          },
        },
      ],
      index: 0,
    };
  }
  if (pathPart === 'partner/organization/operations') {
    const params = {};
    const organizationId = parseOrganizationIdFromQuery(query);
    if (organizationId) {
      params.organizationId = organizationId;
    }
    return {
      routes: [
        {
          name: 'OrgHome',
          state: {
            index: 1,
            routes: [
              { name: 'OrgOverview' },
              { name: 'OrgOperations', params: Object.keys(params).length ? params : undefined },
            ],
          },
        },
      ],
      index: 0,
    };
  }
  if (pathPart === 'partner/organization/tasks' || pathPart === 'partner/organization/tasks/') {
    const params = {};
    const organizationId = parseOrganizationIdFromQuery(query);
    if (organizationId) {
      params.organizationId = organizationId;
    }
    const taskId = query.get('taskId');
    if (taskId) params.taskId = taskId;
    return {
      routes: [
        {
          name: 'OrgHome',
          state: {
            index: 1,
            routes: [
              { name: 'OrgOverview' },
              { name: 'OrgTasks', params: Object.keys(params).length ? params : undefined },
            ],
          },
        },
      ],
      index: 0,
    };
  }
  if (pathPart === 'partner/organization/tasks/new') {
    const params = {};
    const organizationId = parseOrganizationIdFromQuery(query);
    if (organizationId) {
      params.organizationId = organizationId;
    }
    return {
      routes: [
        {
          name: 'OrgHome',
          state: {
            index: 1,
            routes: [
              { name: 'OrgOverview' },
              { name: 'OrgCreateTask', params: Object.keys(params).length ? params : undefined },
            ],
          },
        },
      ],
      index: 0,
    };
  }
  if (pathPart === 'partner/organization/projects' || pathPart === 'partner/organization/projects/') {
    const params = {};
    const organizationId = parseOrganizationIdFromQuery(query);
    if (organizationId) {
      params.organizationId = organizationId;
    }
    return {
      routes: [
        {
          name: 'OrgHome',
          state: {
            index: 1,
            routes: [
              { name: 'OrgOverview' },
              { name: 'OrgProjects', params: Object.keys(params).length ? params : undefined },
            ],
          },
        },
      ],
      index: 0,
    };
  }
  if (
    pathPart === 'partner/organization/accounting' ||
    pathPart === 'partner/organization/accounting/'
  ) {
    const params = {};
    const organizationId = parseOrganizationIdFromQuery(query);
    if (organizationId) {
      params.organizationId = organizationId;
    }
    return {
      routes: [
        {
          name: 'OrgHome',
          state: {
            index: 1,
            routes: [
              { name: 'OrgOverview' },
              { name: 'OrgAccounting', params: Object.keys(params).length ? params : undefined },
            ],
          },
        },
      ],
      index: 0,
    };
  }
  if (
    pathPart === 'partner/organization/fleet-planning' ||
    pathPart === 'partner/organization/fleet-planning/'
  ) {
    const params = {};
    const organizationId = parseOrganizationIdFromQuery(query);
    if (organizationId) {
      params.organizationId = organizationId;
    }
    if (query?.month) {
      params.month = String(query.month);
    }
    return {
      routes: [
        {
          name: 'OrgHome',
          state: {
            index: 1,
            routes: [
              { name: 'OrgOverview' },
              { name: 'OrgFleetPlanning', params: Object.keys(params).length ? params : undefined },
            ],
          },
        },
      ],
      index: 0,
    };
  }
  if (
    pathPart === 'partner/organization/invoicing' ||
    pathPart === 'partner/organization/invoicing/'
  ) {
    const params = {};
    const organizationId = parseOrganizationIdFromQuery(query);
    if (organizationId) {
      params.organizationId = organizationId;
    }
    return {
      routes: [
        {
          name: 'OrgHome',
          state: {
            index: 1,
            routes: [
              { name: 'OrgOverview' },
              { name: 'OrgInvoicing', params: Object.keys(params).length ? params : undefined },
            ],
          },
        },
      ],
      index: 0,
    };
  }
  const orgWorkforceMemberMatch = pathPart.match(
    /^partner\/organization\/workforce\/member\/([^/]+)$/,
  );
  if (orgWorkforceMemberMatch) {
    const membershipIdRaw = orgWorkforceMemberMatch[1];
    const membershipIdNum = parseInt(membershipIdRaw, 10);
    const membershipId = Number.isFinite(membershipIdNum) ? membershipIdNum : membershipIdRaw;
    const params = { membershipId };
    const organizationId = parseOrganizationIdFromQuery(query);
    if (organizationId) {
      params.organizationId = organizationId;
    }
    return {
      routes: [
        {
          name: 'OrgHome',
          state: {
            index: 1,
            routes: [
              { name: 'OrgOverview' },
              {
                name: 'OrgWorkforce',
                params: organizationId ? { organizationId } : undefined,
              },
            ],
          },
        },
        { name: 'OrgWorkforceMemberDetail', params },
      ],
      index: 1,
    };
  }
  if (pathPart === 'partner/organization/warehouse/materials/new') {
    const params = { stockId: 'new' };
    const organizationId = parseOrganizationIdFromQuery(query);
    if (organizationId) params.organizationId = organizationId;
    return {
      routes: [
        {
          name: 'OrgHome',
          state: {
            index: 1,
            routes: [
              { name: 'OrgOverview' },
              {
                name: 'OrgWarehouse',
                params: organizationId
                  ? { organizationId, tab: 'materials' }
                  : { tab: 'materials' },
              },
            ],
          },
        },
        { name: 'OrgMaterialForm', params },
      ],
      index: 1,
    };
  }
  const orgMaterialEditMatch = pathPart.match(
    /^partner\/organization\/warehouse\/materials\/([^/]+)$/,
  );
  if (orgMaterialEditMatch) {
    const stockIdRaw = orgMaterialEditMatch[1];
    const stockIdNum = parseInt(stockIdRaw, 10);
    const stockId = Number.isFinite(stockIdNum) ? stockIdNum : stockIdRaw;
    const params = { stockId };
    const organizationId = parseOrganizationIdFromQuery(query);
    if (organizationId) params.organizationId = organizationId;
    return {
      routes: [
        {
          name: 'OrgHome',
          state: {
            index: 1,
            routes: [
              { name: 'OrgOverview' },
              {
                name: 'OrgWarehouse',
                params: organizationId
                  ? { organizationId, tab: 'materials' }
                  : { tab: 'materials' },
              },
            ],
          },
        },
        { name: 'OrgMaterialForm', params },
      ],
      index: 1,
    };
  }
  if (pathPart === 'partner/organization/warehouse/tools/number') {
    const params = {};
    const organizationId = parseOrganizationIdFromQuery(query);
    if (organizationId) params.organizationId = organizationId;
    if (query.materialId) params.materialId = query.materialId;
    return {
      routes: [
        {
          name: 'OrgHome',
          state: {
            index: 1,
            routes: [
              { name: 'OrgOverview' },
              {
                name: 'OrgWarehouse',
                params: organizationId
                  ? { organizationId, tab: 'tools' }
                  : { tab: 'tools' },
              },
            ],
          },
        },
        { name: 'OrgToolNumber', params },
      ],
      index: 1,
    };
  }
  const orgToolAssetMatch = pathPart.match(
    /^partner\/organization\/warehouse\/tools\/([^/]+)$/,
  );
  if (orgToolAssetMatch && orgToolAssetMatch[1] !== 'number') {
    const assetIdRaw = orgToolAssetMatch[1];
    const assetIdNum = parseInt(assetIdRaw, 10);
    const assetId = Number.isFinite(assetIdNum) ? assetIdNum : assetIdRaw;
    const params = { assetId };
    const organizationId = parseOrganizationIdFromQuery(query);
    if (organizationId) params.organizationId = organizationId;
    return {
      routes: [
        {
          name: 'OrgHome',
          state: {
            index: 1,
            routes: [
              { name: 'OrgOverview' },
              {
                name: 'OrgWarehouse',
                params: organizationId
                  ? { organizationId, tab: 'tools' }
                  : { tab: 'tools' },
              },
            ],
          },
        },
        { name: 'OrgToolAssetDetail', params },
      ],
      index: 1,
    };
  }
  const orgLocationDetailMatch = pathPart.match(
    /^partner\/organization\/warehouse\/locations\/([^/]+)$/,
  );
  if (orgLocationDetailMatch) {
    const locationIdRaw = orgLocationDetailMatch[1];
    const locationIdNum = parseInt(locationIdRaw, 10);
    const locationId = Number.isFinite(locationIdNum) ? locationIdNum : locationIdRaw;
    const params = { locationId };
    const organizationId = parseOrganizationIdFromQuery(query);
    if (organizationId) params.organizationId = organizationId;
    return {
      routes: [
        {
          name: 'OrgHome',
          state: {
            index: 1,
            routes: [
              { name: 'OrgOverview' },
              {
                name: 'OrgWarehouse',
                params: organizationId
                  ? { organizationId, tab: 'list' }
                  : { tab: 'list' },
              },
            ],
          },
        },
        { name: 'OrgWarehouseLocationDetail', params },
      ],
      index: 1,
    };
  }
  const orgZoneDetailMatch = pathPart.match(
    /^partner\/organization\/warehouse\/locations\/([^/]+)\/zones\/([^/]+)$/,
  );
  if (orgZoneDetailMatch) {
    const locationIdRaw = orgZoneDetailMatch[1];
    const locationIdNum = parseInt(locationIdRaw, 10);
    const locationId = Number.isFinite(locationIdNum) ? locationIdNum : locationIdRaw;
    const zone = decodeURIComponent(String(orgZoneDetailMatch[2] || '').trim());
    const params = { locationId, zone };
    const organizationId = parseOrganizationIdFromQuery(query);
    if (organizationId) params.organizationId = organizationId;
    return {
      routes: [
        {
          name: 'OrgHome',
          state: {
            index: 1,
            routes: [
              { name: 'OrgOverview' },
              {
                name: 'OrgWarehouse',
                params: organizationId
                  ? { organizationId, tab: 'list' }
                  : { tab: 'list' },
              },
            ],
          },
        },
        {
          name: 'OrgWarehouseLocationDetail',
          params: { locationId, ...(organizationId ? { organizationId } : {}) },
        },
        { name: 'OrgWarehouseZoneDetail', params },
      ],
      index: 2,
    };
  }
  const orgAddressDetailMatch = pathPart.match(
    /^partner\/organization\/warehouse\/addresses\/([^/]+)$/,
  );
  if (orgAddressDetailMatch) {
    const locationIdRaw = orgAddressDetailMatch[1];
    const locationIdNum = parseInt(locationIdRaw, 10);
    const locationId = Number.isFinite(locationIdNum) ? locationIdNum : locationIdRaw;
    const params = { locationId };
    const organizationId = parseOrganizationIdFromQuery(query);
    if (organizationId) params.organizationId = organizationId;
    const siteIdRaw = query?.siteId;
    if (siteIdRaw != null && String(siteIdRaw).trim() !== '') {
      const siteIdNum = parseInt(String(siteIdRaw), 10);
      params.siteId = Number.isFinite(siteIdNum) ? siteIdNum : String(siteIdRaw).trim();
    }
    const zone = String(query?.zone || '').trim();
    if (zone) params.zone = zone;
    const stack = [
      {
        name: 'OrgHome',
        state: {
          index: 1,
          routes: [
            { name: 'OrgOverview' },
            {
              name: 'OrgWarehouse',
              params: organizationId
                ? { organizationId, tab: 'list' }
                : { tab: 'list' },
            },
          ],
        },
      },
    ];
    if (params.siteId != null) {
      stack.push({
        name: 'OrgWarehouseLocationDetail',
        params: {
          locationId: params.siteId,
          ...(organizationId ? { organizationId } : {}),
        },
      });
      if (params.zone) {
        stack.push({
          name: 'OrgWarehouseZoneDetail',
          params: {
            locationId: params.siteId,
            zone: params.zone,
            ...(organizationId ? { organizationId } : {}),
          },
        });
      }
    }
    stack.push({ name: 'OrgWarehouseAddressDetail', params });
    return {
      routes: stack,
      index: stack.length - 1,
    };
  }
  if (pathPart === 'partner/organization/fleet') {
    const params = {};
    const organizationId = parseOrganizationIdFromQuery(query);
    if (organizationId) {
      params.organizationId = organizationId;
    }
    const tab = String(query?.tab || '').toLowerCase();
    // Fleet → Deadlines: prefer calendar screen (same content); keep ?tab=deadlines deep link.
    if (tab === 'deadlines') {
      return {
        routes: [
          {
            name: 'OrgHome',
            state: {
              index: 1,
              routes: [
                { name: 'OrgOverview' },
                {
                  name: 'OrgCalendar',
                  params: Object.keys(params).length ? params : undefined,
                },
              ],
            },
          },
        ],
        index: 0,
      };
    }
    if (tab) {
      params.tab = tab;
    }
    return {
      routes: [
        {
          name: 'OrgHome',
          state: {
            index: 1,
            routes: [
              { name: 'OrgOverview' },
              { name: 'OrgFleet', params: Object.keys(params).length ? params : undefined },
            ],
          },
        },
      ],
      index: 0,
    };
  }
  if (pathPart === 'partner/organization/fleet/import') {
    return {
      routes: [
        {
          name: 'OrgHome',
          state: {
            index: 1,
            routes: [{ name: 'OrgOverview' }, { name: 'OrgFleet' }],
          },
        },
        { name: 'FleetRegisterImport' },
      ],
      index: 1,
    };
  }
  const orgFleetVehicleMatch = pathPart.match(/^partner\/organization\/fleet\/vehicle\/(\d+)$/);
  if (orgFleetVehicleMatch) {
    const vehicleId = parseInt(orgFleetVehicleMatch[1], 10);
    if (!Number.isFinite(vehicleId)) {
      return null;
    }
    const params = { vehicleId };
    const organizationId = parseOrganizationIdFromQuery(query);
    if (organizationId) {
      params.organizationId = organizationId;
    }
    return {
      routes: [
        {
          name: 'OrgHome',
          state: {
            index: 1,
            routes: [
              { name: 'OrgOverview' },
              { name: 'OrgFleet', params: organizationId ? { organizationId } : undefined },
            ],
          },
        },
        { name: 'OrgFleetVehicleDetail', params },
      ],
      index: 1,
    };
  }
  if (pathPart === 'partner/fleet') {
    const params = {};
    const organizationId = parseOrganizationIdFromQuery(query);
    if (organizationId) {
      params.organizationId = organizationId;
    }
    return {
      routes: [partnerHome, { name: 'FleetDashboard', params: Object.keys(params).length ? params : undefined }],
      index: 1,
    };
  }
  if (pathPart === 'partner/fleet/import') {
    return {
      routes: [partnerHome, { name: 'FleetRegisterImport' }],
      index: 1,
    };
  }
  const fleetVehicleMatch = pathPart.match(/^partner\/fleet\/vehicle\/(\d+)$/);
  if (fleetVehicleMatch) {
    const vehicleId = parseInt(fleetVehicleMatch[1], 10);
    if (!Number.isFinite(vehicleId)) {
      return null;
    }
    const params = { vehicleId };
    const organizationId = parseOrganizationIdFromQuery(query);
    if (organizationId) {
      params.organizationId = organizationId;
    }
    return {
      routes: [
        partnerHome,
        { name: 'FleetDashboard', params: organizationId ? { organizationId } : undefined },
        { name: 'OrgFleetVehicleDetail', params },
      ],
      index: 2,
    };
  }
  if (pathPart === 'partner/business-network') {
    return { routes: [partnerHome, { name: 'NetworkOrganization' }], index: 1 };
  }

  return null;
}

/** @deprecated */
export function collapseDuplicateVehiclePath(path) {
  if (!path) return path;
  return normalizeWebPath(path);
}

/** Strip leading slash and normalize legacy path segments before parsing. */
export function normalizeWebLinkingPath(path) {
  if (!path) return '';

  const absolute = normalizeWebPath(path);
  // Root (`/`) should not be treated as a public SEO "service-centers" page.
  // Mapping it to service-centers breaks unauthenticated landing.
  const absolutePathOnly = String(absolute || '/').split('?')[0].split('#')[0];
  if (absolutePathOnly === '/') {
    return '';
  }
  const canonical = toCanonicalPublicPath(absolute);
  const trimmed = absolute.replace(/^\//, '').replace(/\/$/, '');
  const canonicalTrimmed = canonical.replace(/^\//, '').replace(/\/$/, '');

  if (!canonicalTrimmed || canonicalTrimmed === 'PublicHome') {
    return '';
  }
  if (canonicalTrimmed === 'AuthLoading') {
    return '';
  }
  if (canonicalTrimmed === 'ShopMap') {
    return 'service-centers';
  }
  if (canonicalTrimmed.startsWith('ShopMap/')) {
    return `service-centers${canonicalTrimmed.slice('ShopMap'.length)}`;
  }
  if (canonicalTrimmed === 'Home/HomeMain') {
    return 'dashboard';
  }
  if (canonicalTrimmed.startsWith('Home/HomeMain/')) {
    return `dashboard${canonicalTrimmed.slice('Home/HomeMain'.length)}`;
  }
  if (canonicalTrimmed === 'ShopHome/ShopDashboard' || canonicalTrimmed === 'ShopHome') {
    return 'partner/dashboard';
  }
  if (canonicalTrimmed.startsWith('ShopHome/')) {
    return 'partner/dashboard';
  }
  if (canonicalTrimmed === 'ClientVehicles' || canonicalTrimmed.startsWith('ClientVehicles/')) {
    return canonicalTrimmed.replace(/^ClientVehicles/, 'dashboard/vehicles');
  }
  if (canonicalTrimmed === 'CreateVehicle' || canonicalTrimmed.startsWith('CreateVehicle/')) {
    return 'dashboard/vehicles/add';
  }
  if (canonicalTrimmed === 'LogServiceRecord' || canonicalTrimmed.startsWith('LogServiceRecord')) {
    const vid = canonicalTrimmed.match(/vehicleId[=:](\d+)/i)?.[1];
    return vid ? `dashboard/vehicles/${vid}/service-record/new` : 'dashboard/vehicles';
  }
  if (canonicalTrimmed === 'AddObligationPayment' || canonicalTrimmed.startsWith('AddObligationPayment')) {
    const vid = canonicalTrimmed.match(/vehicleId[=:](\d+)/i)?.[1];
    const reminderType = canonicalTrimmed.match(/initialReminderType[=:]([^&/]+)/i)?.[1];
    return vid ? vehicleReminderNew({ vehicleId: vid, reminderType }) : 'dashboard/vehicles';
  }
  if (canonicalTrimmed === 'ManageVehicleServiceCenters' || canonicalTrimmed.startsWith('ManageVehicleServiceCenters')) {
    const vid = canonicalTrimmed.match(/vehicleId[=:](\d+)/i)?.[1];
    return vid ? vehicleManageServiceCenters(vid) : 'dashboard/vehicles';
  }
  if (canonicalTrimmed === 'AddManualServiceCenter' || canonicalTrimmed.startsWith('AddManualServiceCenter')) {
    const vid = canonicalTrimmed.match(/vehicleId[=:](\d+)/i)?.[1];
    return vid ? `dashboard/vehicles/${vid}/service-record/service-center/add` : 'dashboard/vehicles';
  }
  if (canonicalTrimmed === 'add' || canonicalTrimmed.startsWith('add/')) {
    return 'dashboard/vehicles/add';
  }
  if (canonicalTrimmed.startsWith('VehicleDetail/')) {
    return canonicalTrimmed.replace(/^VehicleDetail/, 'dashboard/vehicles');
  }
  if (canonicalTrimmed === 'ClientActivity' || canonicalTrimmed.startsWith('ClientActivity/')) {
    return 'dashboard/notifications';
  }
  if (canonicalTrimmed === 'ClientRepairs' || canonicalTrimmed.startsWith('ClientRepairs/')) {
    return 'dashboard/repair-requests';
  }
  if (canonicalTrimmed === 'CreateRepair' || canonicalTrimmed.startsWith('CreateRepair')) {
    return 'dashboard/repair-requests/new';
  }
  if (canonicalTrimmed === 'RepairDetail' || canonicalTrimmed.startsWith('RepairDetail')) {
    const repairId = canonicalTrimmed.match(/repairId[=:](\d+)/i)?.[1];
    return repairId ? `dashboard/repair-requests/${repairId}` : 'dashboard/repair-requests';
  }
  if (canonicalTrimmed === 'CreateOrUpdateOffer' || canonicalTrimmed.startsWith('CreateOrUpdateOffer')) {
    const repairId = canonicalTrimmed.match(/repairId[=:](\d+)/i)?.[1];
    return repairId ? `partner/repairs/${repairId}/offer` : 'partner/repairs';
  }
  if (canonicalTrimmed === 'ClientProfile' || canonicalTrimmed.startsWith('ClientProfile/')) {
    return 'dashboard/profile';
  }
  if (canonicalTrimmed === 'ShopProfile' || canonicalTrimmed.startsWith('ShopProfile/')) {
    return 'partner/profile';
  }
  if (canonicalTrimmed === 'partner/RepairsList' || canonicalTrimmed.startsWith('partner/RepairsList')) {
    return 'partner/repairs';
  }
  if (canonicalTrimmed === 'partner/ShopCalendar' || canonicalTrimmed.startsWith('partner/ShopCalendar')) {
    return 'partner/calendar';
  }
  if (canonicalTrimmed === 'partner/ShopWarehouse' || canonicalTrimmed.startsWith('partner/ShopWarehouse')) {
    return 'partner/warehouse';
  }
  if (canonicalTrimmed === 'AuthorizedClients' || canonicalTrimmed.startsWith('AuthorizedClients')) {
    return 'partner/clients';
  }
  if (canonicalTrimmed === 'ShopPromotions' || canonicalTrimmed.startsWith('ShopPromotions')) {
    return 'partner/promotions';
  }
  if (canonicalTrimmed === 'ShopInvoicing' || canonicalTrimmed.startsWith('ShopInvoicing')) {
    return 'partner/invoicing';
  }
  if (canonicalTrimmed === 'ShopServiceMenu' || canonicalTrimmed.startsWith('ShopServiceMenu')) {
    return 'partner/services';
  }
  if (canonicalTrimmed === 'NotificationsList' || canonicalTrimmed.startsWith('NotificationsList')) {
    return 'partner/notifications';
  }
  if (canonicalTrimmed === 'ChooseShop' || canonicalTrimmed.startsWith('ChooseShop')) {
    return 'partner/switch-center';
  }
  if (canonicalTrimmed === 'AddPartnerServiceCenter' || canonicalTrimmed.startsWith('AddPartnerServiceCenter')) {
    return 'partner/switch-center/add';
  }
  if (canonicalTrimmed === 'PartnerServiceCenters' || canonicalTrimmed.startsWith('PartnerServiceCenters')) {
    return 'partner/service-centers';
  }
  if (canonicalTrimmed === 'ShopAnalytics' || canonicalTrimmed.startsWith('ShopAnalytics')) {
    return 'partner/analytics';
  }
  if (canonicalTrimmed === 'ShopWorkforce' || canonicalTrimmed.startsWith('ShopWorkforce')) {
    return 'partner/workforce';
  }
  if (canonicalTrimmed === 'ShopDocumentImports' || canonicalTrimmed.startsWith('ShopDocumentImports')) {
    return 'partner/document-imports';
  }
  if (canonicalTrimmed === 'ShopDocumentImportDetail' || canonicalTrimmed.startsWith('ShopDocumentImportDetail')) {
    const importId = canonicalTrimmed.match(/importId[=:](\d+)/i)?.[1];
    return importId ? `partner/document-imports/${importId}` : 'partner/document-imports';
  }
  if (canonicalTrimmed === 'ShopComplaints' || canonicalTrimmed.startsWith('ShopComplaints')) {
    return 'partner/complaints';
  }
  if (canonicalTrimmed === 'ShopDetail' || canonicalTrimmed.startsWith('ShopDetail/')) {
    const shopId = canonicalTrimmed.match(/shopId[=:](\d+)/i)?.[1];
    return shopId ? `service-centers/${shopId}` : 'service-centers';
  }

  return canonicalTrimmed;
}

async function hasStoredAuthToken() {
  const token = await AsyncStorage.getItem('@access_token');
  return !!(token && token !== 'null' && token !== 'undefined');
}

function readStoredWebLocale() {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY_LOCALE);
    if (stored && SUPPORTED_LOCALES.includes(stored)) {
      return stored;
    }
  } catch {
    // ignore
  }
  return null;
}

/** Prefix a canonical app path with the stored or active locale (replace, not push). */
function localizePathForRedirect(canonicalPath) {
  const pathOnly = String(canonicalPath || '/').split('?')[0].split('#')[0];
  if (!pathOnly || pathOnly === '/') {
    return pathOnly || '/';
  }
  const lang = readStoredWebLocale() || getLocale() || 'en';
  return localizeCanonicalPath(pathOnly, lang);
}

function isClientDashboardCanonical(canonicalPath) {
  const normalized = String(canonicalPath || '')
    .replace(/\/$/, '')
    .split('?')[0];
  return normalized === '/dashboard';
}

function isLocalizedAppRoot(pathname, root) {
  const canonical = toCanonicalAppPath(pathname);
  if (!canonical) return false;
  return canonical === `/${root}` || canonical.startsWith(`/${root}/`);
}

async function resolveDashboardRedirectTarget(pathname) {
  const authed = await hasStoredAuthToken();
  if (!authed) {
    return '/';
  }
  const canonical = toCanonicalAppPath(pathname) || pathname;
  if (isClientDashboardCanonical(canonical)) {
    const isShop = await resolveIsPartnerSession();
    if (isShop) {
      return localizePathForRedirect('/partner/dashboard');
    }
    if (await resolveIsOrgOnlySession()) {
      return localizePathForRedirect('/partner/organization');
    }
  }
  return localizePathForRedirect(canonical);
}

async function resolvePartnerRedirectTarget(pathname) {
  const authed = await hasStoredAuthToken();
  if (!authed) {
    return '/';
  }
  const canonical = toCanonicalAppPath(pathname) || pathname;
  return localizePathForRedirect(canonical);
}

async function localizeAppTargetIfNeeded(rawTarget) {
  if (!rawTarget) return rawTarget;
  const qIndex = rawTarget.indexOf('?');
  const queryPart = qIndex >= 0 ? rawTarget.slice(qIndex) : '';
  const pathPart = qIndex >= 0 ? rawTarget.slice(0, qIndex) : rawTarget;

  const appCanonical = toCanonicalAppPath(pathPart);
  if (!appCanonical) {
    return rawTarget;
  }

  const root = appCanonical.replace(/^\//, '').split('/')[0];
  if (root !== 'dashboard' && root !== 'partner') {
    return rawTarget;
  }

  const authed = await hasStoredAuthToken();
  if (!authed) {
    return rawTarget;
  }

  if (root === 'dashboard' && isClientDashboardCanonical(appCanonical)) {
    const isShop = await resolveIsPartnerSession();
    if (isShop) {
      return `${localizePathForRedirect('/partner/dashboard')}${queryPart}`;
    }
    if (await resolveIsOrgOnlySession()) {
      return `${localizePathForRedirect('/partner/organization')}${queryPart}`;
    }
  }

  const localized = localizePathForRedirect(appCanonical);
  if (localized === pathPart) {
    return rawTarget;
  }
  return `${localized}${queryPart}`;
}

function parseRepairIdFromSearch(search) {
  if (!search) return null;
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const raw = params.get('repairId') || params.get('repair_id');
  if (!raw) return null;
  const id = parseInt(raw, 10);
  return Number.isFinite(id) ? id : null;
}

function legacyRepairDetailNavigationState() {
  // RN / Hermes often has `window` but no `location` — guard before .pathname.
  if (typeof window === 'undefined' || !window.location) return null;
  const pathname = window.location.pathname || '';
  if (pathname !== '/RepairDetail' && !pathname.startsWith('/RepairDetail/')) {
    return null;
  }
  const repairId = parseRepairIdFromSearch(window.location.search);
  if (!repairId) return null;
  return vehicleStackState([
    { name: 'ClientRepairs' },
    { name: 'RepairDetail', params: { repairId, returnTo: 'ClientRepairs' } },
  ]);
}

function legacyCreateOrUpdateOfferNavigationState() {
  if (typeof window === 'undefined' || !window.location) return null;
  const pathname = window.location.pathname || '';
  if (pathname !== '/CreateOrUpdateOffer' && !pathname.startsWith('/CreateOrUpdateOffer/')) {
    return null;
  }
  const repairId = parseRepairIdFromSearch(window.location.search);
  if (!repairId) return null;
  const query = parseRouteQuery(window.location.search);
  const offerParams = { repairId };
  if (query.offerId) {
    offerParams.offerId = parseInt(query.offerId, 10);
  }
  return {
    routes: [
      {
        name: 'ShopHome',
        state: {
          index: 1,
          routes: [{ name: 'ShopDashboard' }, { name: 'RepairsList' }],
        },
      },
      {
        name: 'RepairDetail',
        params: {
          repairId,
          returnTo: 'RepairsList',
          backLabelKey: 'drawer.partner.repairs',
        },
      },
      { name: 'CreateOrUpdateOffer', params: offerParams },
    ],
    index: 2,
  };
}

function parseVehicleIdFromSearch(search) {
  if (!search) return null;
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const raw = params.get('vehicleId') || params.get('vehicle_id');
  if (!raw) return null;
  const id = parseInt(raw, 10);
  return Number.isFinite(id) ? id : null;
}

function parseShopIdFromSearch(search) {
  if (!search) return null;
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const raw = params.get('shopId') || params.get('shop_id');
  if (!raw) return null;
  const id = parseInt(raw, 10);
  return Number.isFinite(id) ? id : null;
}

function legacyShopDetailNavigationState() {
  if (typeof window === 'undefined' || !window.location) return null;
  const pathname = window.location.pathname || '';
  if (pathname !== '/ShopDetail' && !pathname.startsWith('/ShopDetail/')) {
    return null;
  }
  const shopId = parseShopIdFromSearch(window.location.search);
  if (!shopId) return null;
  return {
    routes: [
      { name: 'ShopMap' },
      { name: 'ShopDetail', params: { shopId } },
    ],
    index: 1,
  };
}

function legacyShopProfileNavigationState() {
  if (typeof window === 'undefined' || !window.location) return null;
  const pathname = window.location.pathname || '';
  if (pathname !== '/ShopProfile' && !pathname.startsWith('/ShopProfile/')) {
    return null;
  }
  const search = window.location.search || '';
  const query = parseRouteQuery(search);
  if (query.expandSection === 'public_preview') {
    return {
      routes: [{ name: 'ShopProfile', params: { expandSection: 'public_preview' } }],
    };
  }
  const params = {};
  if (query.requireSetup === 'true' || query.requireSetup === true) {
    params.requireSetup = true;
  }
  return {
    routes: [{ name: 'ShopProfile', params }],
  };
}

/**
 * Replace legacy browser URLs in the address bar (bookmarks, old history).
 */
export async function redirectLegacyWebUrl() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return;
  }

  const { pathname, search, hash } = window.location;
  const current = `${pathname}${search}`;
  let target = null;

  const canonical = normalizeWebPath(current);
  if (canonical !== current) {
    target = canonical;
  } else if (pathname === '/PublicHome' || pathname.startsWith('/PublicHome/')) {
    target = '/';
  } else if (pathname === '/ShopMap' || pathname.startsWith('/ShopMap/')) {
    target = pathname.replace(/^\/ShopMap/, '/service-centers');
  } else if (pathname === '/ShopHome/ShopDashboard' || pathname.startsWith('/ShopHome/ShopDashboard/')) {
    target = pathname.replace(/^\/ShopHome\/ShopDashboard/, '/partner/dashboard');
  } else if (pathname === '/ShopHome' || pathname.startsWith('/ShopHome/')) {
    target = '/partner/dashboard';
  } else if (pathname === '/Home/HomeMain' || pathname.startsWith('/Home/HomeMain/')) {
    const authed = await hasStoredAuthToken();
    target = authed
      ? pathname.replace(/^\/Home\/HomeMain/, '/dashboard')
      : '/';
  } else if (pathname === '/partner/fleet' || pathname.startsWith('/partner/fleet/')) {
    target = pathname.replace('/partner/fleet', '/partner/organization/fleet');
  } else if (pathname === '/partner/business-network') {
    target = '/partner/organization/network';
  } else if (pathname === '/CreateRepair' || pathname.startsWith('/CreateRepair')) {
    const query = parseRouteQuery(search);
    const serviceCenter = query.shopId || query.shop_id || query.serviceCenter || query.serviceCenterId;
    const nextParams = {};
    if (serviceCenter) nextParams.serviceCenter = serviceCenter;
    if (query.repairType) nextParams.repairType = query.repairType;
    if (query.vehicleType) nextParams.vehicleType = query.vehicleType;
    target = repairRequestNew(nextParams);
  } else if (pathname === '/RepairDetail' || pathname.startsWith('/RepairDetail')) {
    const repairId = parseRepairIdFromSearch(search);
    if (repairId) {
      target = repairRequestDetail(repairId);
    } else {
      target = repairRequests();
    }
  } else if (pathname === '/CreateOrUpdateOffer' || pathname.startsWith('/CreateOrUpdateOffer')) {
    const query = parseRouteQuery(search);
    const repairId = query.repairId || query.repair_id;
    if (repairId) {
      const nextParams = {};
      if (query.offerId) nextParams.offerId = query.offerId;
      target = partnerRepairOffer(repairId, nextParams);
    } else {
      target = partnerRepairs();
    }
  } else if (
    pathname === '/dashboard/repair-requests/new' ||
    pathname.startsWith('/dashboard/repair-requests/new')
  ) {
    const authed = await hasStoredAuthToken();
    if (!authed) {
      await storeAuthReturnUrl(`${pathname}${search}`);
      target = '/login';
    }
  } else if (
    pathname === '/dashboard' ||
    pathname.startsWith('/dashboard/') ||
    isLocalizedAppRoot(pathname, 'dashboard')
  ) {
    const authed = await hasStoredAuthToken();
    if (!authed) {
      // Keep deep link (email / push) — login then return here.
      await storeAuthReturnUrl(`${pathname}${search}${hash || ''}`);
      target = '/login';
    } else {
      const dashboardTarget = await resolveDashboardRedirectTarget(pathname);
      if (dashboardTarget && dashboardTarget !== pathname) {
        target = `${dashboardTarget}${search}`;
      }
    }
  } else if (
    pathname === '/partner' ||
    pathname.startsWith('/partner/') ||
    isLocalizedAppRoot(pathname, 'partner')
  ) {
    const partnerTarget = await resolvePartnerRedirectTarget(pathname);
    if (partnerTarget && partnerTarget !== pathname) {
      target = `${partnerTarget}${search}`;
    }
  } else if (pathname === '/ClientVehicles' || pathname.startsWith('/ClientVehicles/')) {
    target = pathname.replace(/^\/ClientVehicles/, '/dashboard/vehicles');
  } else if (pathname === '/CreateVehicle' || pathname.startsWith('/CreateVehicle/')) {
    target = '/dashboard/vehicles/add';
  } else if (pathname === '/LogServiceRecord' || pathname.startsWith('/LogServiceRecord')) {
    const vid = parseVehicleIdFromSearch(search);
    target = vid ? `/dashboard/vehicles/${vid}/service-record/new` : '/dashboard/vehicles';
  } else if (pathname === '/AddObligationPayment' || pathname.startsWith('/AddObligationPayment')) {
    const vid = parseVehicleIdFromSearch(search);
    const query = parseRouteQuery(search);
    const reminderType = query.initialReminderType || query.reminderType || query.type;
    target = vid ? vehicleReminderNew({ vehicleId: vid, reminderType }) : vehicles();
  } else if (pathname === '/ManageVehicleServiceCenters' || pathname.startsWith('/ManageVehicleServiceCenters')) {
    const vid = parseVehicleIdFromSearch(search);
    target = vid ? vehicleManageServiceCenters(vid) : vehicles();
  } else if (pathname === '/AddManualServiceCenter' || pathname.startsWith('/AddManualServiceCenter')) {
    const vid = parseVehicleIdFromSearch(search);
    target = vid ? `/dashboard/vehicles/${vid}/service-record/service-center/add` : '/dashboard/vehicles';
  } else if (pathname === '/add' || pathname.startsWith('/add/')) {
    target = '/dashboard/vehicles/add';
  } else if (pathname === '/VehicleDetail' || pathname.startsWith('/VehicleDetail/')) {
    target = pathname.replace(/^\/VehicleDetail/, '/dashboard/vehicles');
  } else if (pathname === '/ClientActivity' || pathname.startsWith('/ClientActivity/')) {
    target = '/dashboard/notifications';
  } else if (pathname === '/ClientRepairs' || pathname.startsWith('/ClientRepairs/')) {
    const tab = new URLSearchParams(search).get('tab');
    target = tab === 'offers' ? '/dashboard/repair-requests?tab=offers' : '/dashboard/repair-requests';
  } else if (pathname === '/ClientProfile' || pathname.startsWith('/ClientProfile/')) {
    target = '/dashboard/profile';
  } else if (pathname === '/ShopProfile' || pathname.startsWith('/ShopProfile/')) {
    const query = parseRouteQuery(search);
    if (query.expandSection === 'public_preview') {
      target = '/partner/public-preview';
    } else if (query.requireSetup === 'true') {
      target = '/partner/profile?requireSetup=true';
    } else {
      target = '/partner/profile';
    }
  } else if (pathname === '/partner/RepairsList' || pathname.startsWith('/partner/RepairsList')) {
    target = '/partner/repairs';
  } else if (pathname === '/partner/ShopCalendar' || pathname.startsWith('/partner/ShopCalendar')) {
    target = '/partner/calendar';
  } else if (pathname === '/partner/ShopWarehouse' || pathname.startsWith('/partner/ShopWarehouse')) {
    target = '/partner/warehouse';
  } else if (pathname === '/AuthorizedClients' || pathname.startsWith('/AuthorizedClients')) {
    target = '/partner/clients';
  } else if (pathname === '/ShopPromotions' || pathname.startsWith('/ShopPromotions')) {
    target = '/partner/promotions';
  } else if (pathname === '/ShopInvoicing' || pathname.startsWith('/ShopInvoicing')) {
    target = '/partner/invoicing';
  } else if (pathname === '/ShopServiceMenu' || pathname.startsWith('/ShopServiceMenu')) {
    target = '/partner/services';
  } else if (pathname === '/NotificationsList' || pathname.startsWith('/NotificationsList')) {
    target = '/partner/notifications';
  } else if (pathname === '/ChooseShop' || pathname.startsWith('/ChooseShop')) {
    target = '/partner/switch-center';
  } else if (pathname === '/AddPartnerServiceCenter' || pathname.startsWith('/AddPartnerServiceCenter')) {
    target = '/partner/switch-center/add';
  } else if (pathname === '/PartnerServiceCenters' || pathname.startsWith('/PartnerServiceCenters')) {
    target = '/partner/service-centers';
  } else if (pathname === '/bg/servizi' || pathname.startsWith('/bg/servizi/')) {
    target = pathname.replace(/^\/bg\/servizi(\/|$)/, '/bg/avtoservizi$1');
  } else if (/^\/bg\/serviz\//.test(pathname)) {
    target = pathname.replace(/^\/bg\/serviz\//, '/bg/avtoserviz/');
  } else if (pathname === '/PublicSeoPage' || pathname.startsWith('/PublicSeoPage')) {
    const query = parseRouteQuery(search);
    if (query.type === 'city' && query.citySlug) {
      target = `/service-centers/${String(query.citySlug).toLowerCase()}`;
    } else {
      target = '/service-centers';
    }
  } else {
    const legacySeo = getLegacyRedirectTarget(pathname.replace(/^\//, ''));
    if (legacySeo) {
      target = legacySeo;
    }
  }

  if (!target) {
    const numericCenter = pathname.match(/^\/service-centers\/(\d+)$/);
    const numericProfile = pathname.match(/^\/service-center\/(\d+)$/);
    const shopId = numericCenter?.[1] || numericProfile?.[1];
    if (shopId) {
      target = await resolveLegacyShopPath(parseInt(shopId, 10));
    }
  }

  if (
    !target &&
    (pathname === '/dashboard/vehicles' || pathname.startsWith('/dashboard/vehicles/')) &&
    !(await hasStoredAuthToken())
  ) {
    target = '/';
  } else if (!target && (pathname === '/ShopDetail' || pathname.startsWith('/ShopDetail/'))) {
    const shopId = parseShopIdFromSearch(search);
    if (shopId) {
      target = await resolveLegacyShopPath(shopId);
    } else {
      target = '/service-centers';
    }
  }

  if (target) {
    target = await localizeAppTargetIfNeeded(target);
  } else {
    // Also rewrite already-localized paths (e.g. /en/dashboard → /en/partner/dashboard).
    const directLocalized = await localizeAppTargetIfNeeded(pathname);
    if (directLocalized && directLocalized !== pathname) {
      target = `${directLocalized}${search}`;
    }
  }

  if (target && target !== current) {
    window.history.replaceState(window.history.state, '', `${target}${hash}`);
    syncLocaleFromWebPathname();
  } else if (!target) {
    syncLocaleFromWebPathname();
  }

  syncWebDocumentTitle(target || pathname);
}

function getNavigationStateFromDeepLinkPath(path) {
  const legacyRepair = legacyRepairDetailNavigationState();
  if (legacyRepair) {
    return legacyRepair;
  }
  const legacyOffer = legacyCreateOrUpdateOfferNavigationState();
  if (legacyOffer) {
    return legacyOffer;
  }
  const legacyShop = legacyShopDetailNavigationState();
  if (legacyShop) {
    return legacyShop;
  }
  const legacyProfile = legacyShopProfileNavigationState();
  if (legacyProfile) {
    return legacyProfile;
  }
  // Email / open-app links often include /bg|en/... — strip before matching routes.
  const normalized = normalizeWebLinkingPath(path);
  const resolved = resolveNavigationStateFromCanonicalPath(normalized);
  if (resolved?.routes) {
    return resolved;
  }
  return getStateFromPathDefault(normalized, linkingConfig);
}

export function buildAppLinking(prefixes) {
  const base = {
    prefixes,
    config: linkingConfig,
    // Native + web: resolve language-prefixed email deep links to real screens.
    getStateFromPath(path, options) {
      return getNavigationStateFromDeepLinkPath(path);
    },
  };

  if (Platform.OS !== 'web') {
    return base;
  }

  return {
    ...base,
    getPathFromState(state, options) {
      const seoPath = getSeoPathFromNavigationState(state);
      if (seoPath) {
        return normalizeWebPath(seoPath);
      }
      const canonical = getCanonicalWebPath(state);
      if (canonical != null) {
        return normalizeWebPath(canonical);
      }
      const fallback = getPathFromStateDefault(state, linkingConfig);
      return normalizeWebPath(`/${String(fallback || '').replace(/^\//, '')}`);
    },
  };
}
