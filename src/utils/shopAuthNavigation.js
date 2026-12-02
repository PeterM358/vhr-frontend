import { Platform } from 'react-native';
import { getMyShopProfiles } from '../api/profiles';
import { isPartnerSetupComplete } from './partnerSetupGate';
import { PARTNER_DASHBOARD_PATH, syncWebPath } from '../navigation/authNavigation';
import { partnerAddServiceCenter, partnerOnboarding } from '../navigation/webRoutes';

import {
  readStoredAuthRoutingData,
  resolveOrgOnboardingRoute,
  resolvePartnerEntryRoute,
} from './orgWorkspace';
import { resolveDriverAwareOrgRoute } from './orgRoleHome';

/**
 * Resolve where a shop user should land after auth.
 *
 * - Registration (`wizardWhenIncomplete: true`) drops brand-new / incomplete
 *   partners straight into the guided wizard (PartnerOnboarding).
 * - Login / app-open land on the dashboard, which shows a compact "Continue
 *   setup" card and routes every Profile entry into the wizard while incomplete.
 * - Publish-ready partners always land on the dashboard.
 *
 * On error we fail safe to the dashboard.
 */
export async function resolveShopEntryRoute({ wizardWhenIncomplete = false, authData = null } = {}) {
  let data = authData || (await readStoredAuthRoutingData());
  if (authData) {
    const stored = await readStoredAuthRoutingData();
    // Never inherit a stale company signup intent over a person-client session.
    if (
      !data.signup_account_kind &&
      stored.signup_account_kind &&
      !(data.is_client === true && stored.signup_account_kind === 'company')
    ) {
      data = { ...data, signup_account_kind: stored.signup_account_kind };
    }
    if (data.is_client == null && stored.is_client != null) {
      data = { ...data, is_client: stored.is_client };
    }
    if (
      (!Array.isArray(data.organization_memberships) || data.organization_memberships.length === 0) &&
      Array.isArray(stored.organization_memberships) &&
      stored.organization_memberships.length > 0
    ) {
      data = { ...data, organization_memberships: stored.organization_memberships };
    }
  }
  const driverAware = await resolveDriverAwareOrgRoute(data);
  if (driverAware) {
    return driverAware;
  }
  const orgRoute = resolvePartnerEntryRoute(data);
  if (orgRoute) {
    return orgRoute;
  }
  const onboardingRoute = resolveOrgOnboardingRoute(data);
  if (onboardingRoute) {
    return onboardingRoute;
  }
  try {
    const profiles = await getMyShopProfiles();
    const profile = profiles?.[0];
    if (!isPartnerSetupComplete(profile)) {
      if (wizardWhenIncomplete) {
        return {
          name: 'PartnerOnboarding',
          params: profile?.id != null ? { shopId: profile.id } : undefined,
        };
      }
      return { name: 'ShopHome', params: { profileIncomplete: true } };
    }
  } catch (err) {
    console.warn('Could not check shop profile completeness', err);
  }
  return { name: 'ShopHome' };
}

export function buildShopAuthReset(route) {
  if (route.name === 'Home') {
    return { index: 0, routes: [{ name: 'Home' }] };
  }
  if (route.name === 'OrgHome') {
    return { index: 0, routes: [{ name: 'OrgHome', params: route.params }] };
  }
  if (route.name === 'OrgOnboarding') {
    return { index: 0, routes: [{ name: 'OrgOnboarding', params: route.params }] };
  }
  if (route.name === 'PartnerOnboarding') {
    if (Platform.OS === 'web') {
      syncWebPath(partnerOnboarding(route.params || {}));
    }
    // Keep the dashboard below the wizard so "Finish later" / back has a home.
    return {
      index: 1,
      routes: [{ name: 'ShopHome' }, { name: 'PartnerOnboarding', params: route.params }],
    };
  }
  if (route.name === 'AddPartnerServiceCenter') {
    if (Platform.OS === 'web') {
      syncWebPath(partnerAddServiceCenter(route.params || {}));
    }
    // Org home under the add-location screen so Back / finish-later lands cleanly.
    return {
      index: 1,
      routes: [
        { name: 'OrgHome', params: route.params?.orgId ? { orgId: route.params.orgId } : undefined },
        { name: 'AddPartnerServiceCenter', params: route.params },
      ],
    };
  }
  if (Platform.OS === 'web') {
    syncWebPath(PARTNER_DASHBOARD_PATH);
  }
  return { index: 0, routes: [{ name: route.name, params: route.params }] };
}
