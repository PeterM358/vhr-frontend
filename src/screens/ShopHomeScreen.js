/**
 * PATH: src/screens/ShopHomeScreen.js
 * Veversal partner platform dashboard — open work first, ERP modules as tiles.
 */

import React, { useCallback, useContext, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  Platform,
  Pressable,
} from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useNavigation, useFocusEffect, useRoute } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { logout } from '../api/auth';
import { getRepairs, getShopCalendar } from '../api/repairs';
import { getMyOffers } from '../api/offers';
import { getOwnerAnalyticsSummary } from '../api/erp';
import { STORAGE_KEYS } from '../constants/storageKeys';
import {
  cacheUnscheduledCount,
  readCachedUnscheduledCount,
  shouldRefreshUnscheduledCount,
} from '../utils/shopCalendarBadge';
import {
  fetchShopProfileCompleteness,
  gateRepairNavigation,
} from '../utils/shopProfileGate';
import { setCachedShopRepairs } from '../utils/shopRepairsPrefetch';
import PartnerRepairRequestCard from '../components/shop/PartnerRepairRequestCard';
import PartnerAppHeader from '../components/partner/PartnerAppHeader';
import PartnerHomeIntroCard from '../components/partner/PartnerHomeIntroCard';
import { partnerInAppAlertCopy } from '../utils/partnerInAppAlert';
import {
  comparePartnerLifecycle,
  countByLifecycle,
  filterActivePartnerRepairs,
  formatLifecycleCounterLine,
} from '../utils/partnerRepairLifecycle';
import {
  navigateToPartnerPublicPreview,
  navigateToPartnerCalendar,
  navigateToPartnerRepairOffer,
  navigateToPartnerRepairDetail,
  navigateToPartnerWarehouse,
} from '../navigation/webNavigation';
import {
  isPartnerSetupComplete,
  partnerSetupPercent,
  openPartnerCenter,
} from '../utils/partnerSetupGate';
import ShopProfileSetupBanner from '../components/shop/ShopProfileSetupBanner';
import { getMyShopProfiles } from '../api/profiles';
import { formatShopDisplayName } from '../utils/shopDisplayName';
import { WebSocketContext } from '../context/WebSocketManager';
import { AuthContext } from '../context/AuthManager';
import ScreenBackground from '../components/ScreenBackground';
import DashboardSection from '../components/dashboard/DashboardSection';
import DashboardActionGrid from '../components/dashboard/DashboardActionGrid';
import DashboardComingSoonSection from '../components/dashboard/DashboardComingSoonSection';
import ReadyToDriveComingSoonCard from '../components/dashboard/ReadyToDriveComingSoonCard';
import PartnerActivationBanner from '../components/dashboard/PartnerActivationBanner';
import PartnerEmptyRequestsState from '../components/dashboard/PartnerEmptyRequestsState';
import {
  canSendPartnerOffers,
  isPartnerSubscriptionActive,
  isLeadTeaserLocked,
  FEATURES,
  upgradeNavigationParams,
  getShopEntitlements,
  shopHasFeature,
} from '../utils/partnerSubscription';
import { todayCalendarRange, isScheduledToday } from '../utils/dashboardDate';
import { showMessage } from '../utils/crossPlatformAlert';
import { resetShopDrawerRepairs } from '../navigation/drawerNavigation';
import { useTranslation } from '../i18n';

/** Home dashboard preview — full list lives in Repairs tab with filters. */
const HOME_REPAIR_PREVIEW_LIMIT = 5;

function asRepairRows(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

function openPartnerPublicPreview(navigation, params = {}) {
  if (Platform.OS === 'web') {
    navigateToPartnerPublicPreview(navigation, params);
    return;
  }
  navigation.navigate('ShopProfile', { expandSection: 'public_preview', ...params });
}

export default function ShopHomeScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const { t } = useTranslation();
  const { setAuthToken, setIsAuthenticated, setUserEmailOrPhone } = useContext(AuthContext);
  const { notifications, unreadCount } = useContext(WebSocketContext);

  // Sandwich from root-stack screens (Complaints/Payments/Warehouse) lands here
  // with openDrawer — open the ShopDrawer now that it exists in the tree.
  useFocusEffect(
    useCallback(() => {
      if (!route.params?.openDrawer) return undefined;
      const timer = setTimeout(() => {
        const drawerNav = navigation.getParent?.();
        if (typeof drawerNav?.openDrawer === 'function') {
          drawerNav.openDrawer();
        } else if (typeof navigation.openDrawer === 'function') {
          navigation.openDrawer();
        }
        navigation.setParams?.({ openDrawer: undefined });
      }, 50);
      return () => clearTimeout(timer);
    }, [navigation, route.params?.openDrawer])
  );

  const [loading, setLoading] = useState(true);
  const [shopProfile, setShopProfile] = useState(null);
  const [shopDisplayName, setShopDisplayName] = useState(() => t('partnerDashboard.serviceCenterDefault'));
  const [dashboardRepairs, setDashboardRepairs] = useState([]);
  const [ongoingRepairs, setOngoingRepairs] = useState([]);
  const [pendingOffers, setPendingOffers] = useState([]);
  const [todayBookings, setTodayBookings] = useState([]);
  const [repairsLoading, setRepairsLoading] = useState(true);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [unscheduledCount, setUnscheduledCount] = useState(0);
  const [profileComplete, setProfileComplete] = useState(true);
  const [missingProfileFields, setMissingProfileFields] = useState([]);
  // Publish-ready gate (wizard owns the profile until this is true).
  const [setupComplete, setSetupComplete] = useState(true);
  const [setupPercent, setSetupPercent] = useState(100);

  const lastRepairNotifIdRef = React.useRef(null);
  const lastInAppAlertIdRef = React.useRef(null);

  const activeDashboardRepairs = useMemo(
    () => filterActivePartnerRepairs(dashboardRepairs),
    [dashboardRepairs]
  );
  const openRepairs = activeDashboardRepairs;
  const lifecycleCounts = useMemo(() => countByLifecycle(activeDashboardRepairs), [activeDashboardRepairs]);
  const lifecycleCounterLine = useMemo(
    () => formatLifecycleCounterLine(lifecycleCounts, t),
    [lifecycleCounts, t]
  );
  const partnerActive = isPartnerSubscriptionActive(shopProfile);
  const canSendOffers = canSendPartnerOffers(shopProfile);
  const isPremiumPartner =
    partnerActive && shopHasFeature(shopProfile, FEATURES.PREMIUM_BADGE);
  const planKey = String(
    getShopEntitlements(shopProfile)?.plan_key ||
      shopProfile?.subscription_plan_key ||
      ''
  )
    .trim()
    .toLowerCase();
  const paidPlanLabel =
    planKey === 'premium' || isPremiumPartner
      ? t('subscription.planPremium')
      : planKey === 'pro'
        ? t('subscription.planPro')
        : planKey === 'enterprise'
          ? t('subscription.planEnterprise')
          : null;
  // PRO (and Premium) both need a clear "you paid" signal on Home — Premium-only
  // badge left PRO shops looking unpaid after Stripe success.
  const [paidPlanBadgeDismissed, setPaidPlanBadgeDismissed] = useState(false);
  const showPaidPlanHomeBadge = Boolean(
    partnerActive && paidPlanLabel && !paidPlanBadgeDismissed
  );
  const [hasCompletedRepairs, setHasCompletedRepairs] = useState(false);
  const [analyticsNudgeDismissed, setAnalyticsNudgeDismissed] = useState(false);
  const showAnalyticsNudge = Boolean(
    partnerActive && hasCompletedRepairs && !analyticsNudgeDismissed
  );

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      const shopId =
        shopProfile?.id != null
          ? shopProfile.id
          : await AsyncStorage.getItem(STORAGE_KEYS.CURRENT_SHOP_ID);
      if (!shopId || !paidPlanLabel) {
        // Do not flip dismissed→false while shop id is still loading — that
        // re-showed the banner after every soft remount.
        return;
      }
      const key = STORAGE_KEYS.partnerPaidPlanBadgeDismissedKey(shopId);
      const raw = await AsyncStorage.getItem(key);
      if (!cancelled) setPaidPlanBadgeDismissed(raw === '1' || raw === 'true');
    })();
    return () => {
      cancelled = true;
    };
  }, [shopProfile?.id, paidPlanLabel]);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      const shopId =
        shopProfile?.id != null
          ? shopProfile.id
          : await AsyncStorage.getItem(STORAGE_KEYS.CURRENT_SHOP_ID);
      if (!shopId) return;
      const key = STORAGE_KEYS.partnerAnalyticsNudgeDismissedKey(shopId);
      const raw = await AsyncStorage.getItem(key);
      if (!cancelled) setAnalyticsNudgeDismissed(raw === '1' || raw === 'true');
    })();
    return () => {
      cancelled = true;
    };
  }, [shopProfile?.id]);

  const dismissPaidPlanBadge = React.useCallback(async () => {
    setPaidPlanBadgeDismissed(true);
    const shopId =
      shopProfile?.id != null
        ? shopProfile.id
        : await AsyncStorage.getItem(STORAGE_KEYS.CURRENT_SHOP_ID);
    if (!shopId) return;
    const key = STORAGE_KEYS.partnerPaidPlanBadgeDismissedKey(shopId);
    await AsyncStorage.setItem(key, '1');
  }, [shopProfile?.id]);

  const dismissAnalyticsNudge = React.useCallback(async () => {
    setAnalyticsNudgeDismissed(true);
    const shopId =
      shopProfile?.id != null
        ? shopProfile.id
        : await AsyncStorage.getItem(STORAGE_KEYS.CURRENT_SHOP_ID);
    if (!shopId) return;
    await AsyncStorage.setItem(STORAGE_KEYS.partnerAnalyticsNudgeDismissedKey(shopId), '1');
  }, [shopProfile?.id]);

  const openAnalyticsAndDismissNudge = React.useCallback(() => {
    dismissAnalyticsNudge();
    navigation.navigate('ShopAnalytics');
  }, [dismissAnalyticsNudge, navigation]);

  const openPaymentsAndDismissBadge = React.useCallback(() => {
    dismissPaidPlanBadge();
    navigation.navigate('ShopSubscriptionUpgrade');
  }, [dismissPaidPlanBadge, navigation]);

  const paidPlanIsPremium = planKey === 'premium' || isPremiumPartner;

  const sortedDashboardRepairs = useMemo(
    () => [...activeDashboardRepairs].sort(comparePartnerLifecycle),
    [activeDashboardRepairs]
  );
  const previewDashboardRepairs = useMemo(
    () => sortedDashboardRepairs.slice(0, HOME_REPAIR_PREVIEW_LIMIT),
    [sortedDashboardRepairs]
  );
  const hasMoreDashboardRepairs = sortedDashboardRepairs.length > HOME_REPAIR_PREVIEW_LIMIT;

  const loadDashboardRepairs = React.useCallback(async ({ background = false } = {}) => {
    if (!background) setRepairsLoading(true);
    try {
      const token = await AsyncStorage.getItem('@access_token');
      const shopId = await AsyncStorage.getItem('@current_shop_id');
      const shopFilter = shopId ? { shop_profile_id: shopId } : {};

      const [openRows, ongoingRows] = await Promise.all([
        getRepairs(token, { status: 'open', ...shopFilter })
          .then(asRepairRows)
          .catch(() => []),
        getRepairs(token, { status: 'ongoing', ...shopFilter })
          .then(asRepairRows)
          .catch(() => []),
      ]);

      const merged = new Map();
      [...openRows, ...ongoingRows].forEach((row) => {
        if (row?.id != null) merged.set(row.id, row);
      });
      const rows = [...merged.values()];
      setDashboardRepairs(rows);
      // Reuse the ongoing rows already fetched here for the "active" tile count
      // instead of firing a separate getRepairs('ongoing') from loadDashboardMetrics.
      setOngoingRepairs(ongoingRows);
      setCachedShopRepairs('open', openRows);
    } catch (err) {
      console.error('Failed to load dashboard repairs', err);
      setDashboardRepairs([]);
      setOngoingRepairs([]);
    } finally {
      if (!background) setRepairsLoading(false);
    }
  }, []);

  const loadDashboardMetrics = React.useCallback(async () => {
    setDashboardLoading(true);
    try {
      const token = await AsyncStorage.getItem('@access_token');
      const shopId = await AsyncStorage.getItem('@current_shop_id');
      const { from, to } = todayCalendarRange();

      // Ongoing repairs are loaded by loadDashboardRepairs (which also feeds the
      // open-requests list), so we only fetch offers + today's calendar here.
      const [offers, calendar, analytics] = await Promise.all([
        getMyOffers(token).catch(() => []),
        getShopCalendar(token, { from, to, shopId }).catch(() => ({ scheduled: [] })),
        shopId
          ? getOwnerAnalyticsSummary(token, shopId, { months: 1 }).catch(() => null)
          : Promise.resolve(null),
      ]);

      const offerRows = Array.isArray(offers) ? offers : [];
      setPendingOffers(offerRows.filter((o) => !o.is_booked));
      const scheduled = Array.isArray(calendar?.scheduled) ? calendar.scheduled : [];
      setTodayBookings(scheduled.filter(isScheduledToday));
      setHasCompletedRepairs(Number(analytics?.completed_repairs) > 0);
    } finally {
      setDashboardLoading(false);
    }
  }, []);

  const latestNotificationId = notifications[0]?.id ?? null;

  React.useEffect(() => {
    if (!latestNotificationId) return;
    const latest = notifications[0];
    const eventType = String(
      latest?.data?.event_type || latest?.event_type || latest?.notification_type || ''
    ).toLowerCase();

    if (
      eventType.includes('repair_request') &&
      latestNotificationId !== lastRepairNotifIdRef.current
    ) {
      lastRepairNotifIdRef.current = latestNotificationId;
      loadDashboardRepairs({ background: true });
    }

    if (latestNotificationId !== lastInAppAlertIdRef.current) {
      const alertCopy = partnerInAppAlertCopy(latest, t);
      if (alertCopy) {
        // Global PartnerInAppBannerHost owns CRITICAL/IMPORTANT banners.
        // Keep this path as a no-op marker so dashboard refresh still keys off arrival events.
        lastInAppAlertIdRef.current = latestNotificationId;
      }
    }
  }, [latestNotificationId, notifications, loadDashboardRepairs, t]);

  const refreshProfileGate = React.useCallback(async () => {
    try {
      const { isComplete, missingFields } = await fetchShopProfileCompleteness();
      setProfileComplete(isComplete);
      setMissingProfileFields(missingFields);
    } catch (err) {
      console.warn('Shop profile gate check failed', err);
    }
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      const loadShopUser = async () => {
        try {
          const profiles = await getMyShopProfiles();
          const profile = profiles?.[0] || null;
          setShopProfile(profile);
          setSetupComplete(isPartnerSetupComplete(profile));
          setSetupPercent(partnerSetupPercent(profile));
          const shopName = profile?.name?.trim();
          if (shopName) {
            setShopDisplayName(formatShopDisplayName(shopName));
          } else {
            const stored = await AsyncStorage.getItem('@user_email_or_phone');
            let display = t('partnerDashboard.serviceCenterDefault');
            if (stored?.trim()) {
              display = stored.includes('@') ? stored.split('@')[0] : stored;
            }
            setShopDisplayName(display);
          }
        } catch {
          setShopProfile(null);
          setShopDisplayName(t('partnerDashboard.serviceCenterDefault'));
        } finally {
          setLoading(false);
        }
      };

      const loadUnscheduledBadge = async () => {
        const cached = await readCachedUnscheduledCount();
        setUnscheduledCount(cached);
        const stale = await shouldRefreshUnscheduledCount();
        if (!stale) return;
        try {
          const token = await AsyncStorage.getItem('@access_token');
          const data = await getShopCalendar(token, { badge_only: true });
          const count = data.unscheduled_count ?? 0;
          setUnscheduledCount(count);
          await cacheUnscheduledCount(count);
        } catch {
          /* keep cached */
        }
      };

      refreshProfileGate();
      loadShopUser();
      loadDashboardRepairs();
      loadDashboardMetrics();
      loadUnscheduledBadge();
    }, [refreshProfileGate, loadDashboardRepairs, loadDashboardMetrics])
  );

  const handleRepairPress = (repair) => {
    const repairId = typeof repair === 'object' ? repair?.id : repair;
    if (!repairId) return;
    if (isLeadTeaserLocked(typeof repair === 'object' ? repair : null)) {
      navigation.navigate(
        'ShopSubscriptionUpgrade',
        upgradeNavigationParams({ featureKey: FEATURES.MARKETPLACE_FULL })
      );
      return;
    }
    if (
      !gateRepairNavigation(navigation, {
        isComplete: profileComplete,
        missingFields: missingProfileFields,
      })
    ) {
      return;
    }
    navigateToPartnerRepairDetail(navigation, repairId, {
      returnTo: 'ShopDashboard',
      backLabelKey: 'navigation.dashboard',
    });
  };

  const handleRepairOffer = (repair) => {
    const repairId = repair?.id;
    if (!repairId) return;
    if (!canSendOffers || isLeadTeaserLocked(repair)) {
      navigation.navigate(
        'ShopSubscriptionUpgrade',
        upgradeNavigationParams({ featureKey: FEATURES.MARKETPLACE_SEND_OFFER })
      );
      return;
    }
    if (
      !gateRepairNavigation(navigation, {
        isComplete: profileComplete,
        missingFields: missingProfileFields,
      })
    ) {
      return;
    }
    const offerParams = {
      selectedOfferParts: [],
      includeRepairDetail: false,
    };
    if (repair?.current_offer_id) {
      offerParams.offerId = repair.current_offer_id;
    }
    navigateToPartnerRepairOffer(navigation, repairId, offerParams);
  };

  const handleLogout = async () => {
    await logout(navigation, setAuthToken, setIsAuthenticated, setUserEmailOrPhone);
  };

  // Route "open my center" intents through the setup gate: wizard while
  // incomplete, full profile editor once publish-ready.
  const openCenter = useCallback(
    (params = {}) => openPartnerCenter(navigation, shopProfile, params),
    [navigation, shopProfile]
  );

  const operationsTiles = useMemo(
    () => [
      {
        key: 'bookings-calendar',
        icon: 'calendar-month-outline',
        title: t('partnerDashboard.bookingsCalendarTitle'),
        subtitle: t('partnerDashboard.bookingsCalendarSubtitle'),
        count:
          todayBookings.length > 0
            ? todayBookings.length
            : unscheduledCount > 0
              ? unscheduledCount
              : undefined,
        onPress: () => {
          if (Platform.OS === 'web') {
            navigateToPartnerCalendar(navigation);
            return;
          }
          navigation.navigate('ShopCalendar', {
            returnTo: 'ShopDashboard',
            backLabel: t('common.home'),
          });
        },
      },
      {
        key: 'warehouse',
        icon: 'warehouse',
        title: t('drawer.partner.warehouse'),
        subtitle: t('partnerDashboard.warehouseSubtitle'),
        onPress: () => {
          navigateToPartnerWarehouse(navigation);
        },
      },
      {
        key: 'public-preview',
        icon: 'web',
        title: t('partnerDashboard.publicPagePreviewTitle'),
        subtitle: t('partnerDashboard.publicPagePreviewSubtitle'),
        onPress: () =>
          setupComplete
            ? openPartnerPublicPreview(navigation)
            : openCenter(),
      },
      {
        key: 'analytics',
        icon: 'chart-line',
        title: t('partnerDashboard.modules.reports.title'),
        subtitle: t('partnerDashboard.modules.reports.subtitle'),
        onPress: () => navigation.navigate('ShopAnalytics'),
      },
    ],
    [
      navigation,
      todayBookings.length,
      unscheduledCount,
      setupComplete,
      openCenter,
      t,
    ]
  );

  const comingSoonItems = useMemo(
    () => [
      {
        key: 'documents',
        icon: 'file-document-outline',
        title: t('partnerDashboard.modules.documents.title'),
        subtitle: t('partnerDashboard.modules.documents.subtitle'),
        onPress: () =>
          showMessage(t('partnerDashboard.comingSoonDialog.title'), t('partnerDashboard.comingSoonDialog.documentsBody'), {
            variant: 'info',
          }),
      },
      {
        key: 'customers',
        icon: 'account-group-outline',
        title: t('partnerDashboard.modules.customers.title'),
        subtitle: t('partnerDashboard.modules.customers.subtitle'),
        onPress: () =>
          showMessage(
            t('partnerDashboard.comingSoonDialog.title'),
            t('partnerDashboard.comingSoonDialog.customersBody'),
            { variant: 'info' }
          ),
      },
      {
        key: 'market-intelligence',
        icon: 'chart-timeline-variant',
        title: t('partnerDashboard.modules.marketIntelligence.title'),
        subtitle: t('partnerDashboard.modules.marketIntelligence.subtitle'),
        onPress: () =>
          showMessage(
            t('partnerDashboard.comingSoonDialog.marketIntelligenceTitle'),
            t('partnerDashboard.comingSoonDialog.marketIntelligenceBody'),
            { variant: 'info' }
          ),
      },
    ],
    [t]
  );

  const renderDashboardRepair = (item) => (
    <PartnerRepairRequestCard
      key={String(item.id)}
      repair={item}
      canSendOffers={canSendOffers}
      onPressDetails={handleRepairPress}
      onPressOffer={handleRepairOffer}
      onPressPrimary={handleRepairPress}
    />
  );

  if (loading) {
    return (
      <ScreenBackground>
        <View style={styles.loaderCenter}>
          <ActivityIndicator size="large" color="#fff" />
        </View>
      </ScreenBackground>
    );
  }

  return (
    <ScreenBackground safeArea={false}>
      <PartnerAppHeader
        mode="dashboard"
        unreadCount={unreadCount}
        calendarBadgeCount={unscheduledCount}
        loadCalendarBadge={false}
        profileIncomplete={!setupComplete}
        onTitlePress={() => openCenter()}
        onLogoutPress={handleLogout}
      />

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <PartnerHomeIntroCard
          shopId={shopProfile?.id}
          shopName={shopDisplayName}
          onPressShop={() => openCenter()}
        />

        {!setupComplete ? (
          <ShopProfileSetupBanner
            missingFields={missingProfileFields}
            percent={setupPercent}
            onCompletePress={() => openCenter()}
          />
        ) : null}

        {!partnerActive ? (
          <PartnerActivationBanner
            openRequestCount={openRepairs.length}
            onActivatePress={() =>
              navigation.navigate(
                'ShopSubscriptionUpgrade',
                upgradeNavigationParams({ featureKey: FEATURES.REPAIRS })
              )
            }
          />
        ) : null}

        {showPaidPlanHomeBadge ? (
          <View
            style={[
              styles.premiumHomeBadge,
              !paidPlanIsPremium ? styles.paidPlanHomeBadge : null,
            ]}
          >
            <Pressable
              onPress={openPaymentsAndDismissBadge}
              style={styles.premiumHomeBadgeMain}
              accessibilityRole="button"
              accessibilityLabel={
                paidPlanIsPremium
                  ? t('partnerDashboard.premiumActiveA11y')
                  : t('partnerDashboard.planActiveA11y', { plan: paidPlanLabel })
              }
            >
              <MaterialCommunityIcons
                name={paidPlanIsPremium ? 'star-circle' : 'check-decagram'}
                size={20}
                color={paidPlanIsPremium ? '#FDE68A' : '#A7F3D0'}
              />
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.premiumHomeTitle,
                    !paidPlanIsPremium ? styles.paidPlanHomeTitle : null,
                  ]}
                >
                  {paidPlanIsPremium
                    ? t('partnerDashboard.premiumActiveTitle')
                    : t('partnerDashboard.planActiveTitle', { plan: paidPlanLabel })}
                </Text>
              </View>
            </Pressable>
            <Pressable
              onPress={dismissPaidPlanBadge}
              hitSlop={12}
              style={[
                styles.premiumHomeDismiss,
                !paidPlanIsPremium ? styles.paidPlanHomeDismiss : null,
              ]}
              accessibilityRole="button"
              accessibilityLabel={t('partnerDashboard.paidPlanDismissA11y')}
            >
              <MaterialCommunityIcons name="close" size={18} color="#0B1220" />
            </Pressable>
          </View>
        ) : null}

        {showAnalyticsNudge ? (
          <View style={styles.analyticsNudge}>
            <Pressable
              onPress={openAnalyticsAndDismissNudge}
              style={styles.premiumHomeBadgeMain}
              accessibilityRole="button"
              accessibilityLabel={t('partnerDashboard.analyticsNudgeA11y')}
            >
              <MaterialCommunityIcons name="chart-bar" size={20} color="#BAE6FD" />
              <View style={{ flex: 1 }}>
                <Text style={styles.analyticsNudgeTitle}>
                  {t('partnerDashboard.analyticsNudgeTitle')}
                </Text>
                <Text style={styles.analyticsNudgeBody}>
                  {t('partnerDashboard.analyticsNudgeBody')}
                </Text>
              </View>
            </Pressable>
            <Pressable
              onPress={dismissAnalyticsNudge}
              hitSlop={12}
              style={styles.analyticsNudgeDismiss}
              accessibilityRole="button"
              accessibilityLabel={t('partnerDashboard.analyticsNudgeDismissA11y')}
            >
              <MaterialCommunityIcons name="close" size={18} color="#0B1220" />
            </Pressable>
          </View>
        ) : null}

        <DashboardSection
          title={t('partnerDashboard.openRepairRequests')}
          subtitle={
            !partnerActive
              ? t('partnerDashboard.openRequestsLockedSubtitle')
              : lifecycleCounterLine || t('partnerDashboard.openRequestsEmptySubtitle')
          }
          actionLabel={t('partnerDashboard.viewAllRequests')}
          onActionPress={() => resetShopDrawerRepairs(navigation)}
        >
          {repairsLoading ? (
            <ActivityIndicator color="#fff" style={{ marginVertical: 12 }} />
          ) : sortedDashboardRepairs.length === 0 ? (
            <PartnerEmptyRequestsState />
          ) : (
            <>
              {previewDashboardRepairs.map(renderDashboardRepair)}
              {hasMoreDashboardRepairs ? (
                <Text style={styles.previewMoreHint}>
                  {t('partnerDashboard.homeRepairsPreviewMore', {
                    shown: HOME_REPAIR_PREVIEW_LIMIT,
                    total: sortedDashboardRepairs.length,
                  })}
                </Text>
              ) : null}
            </>
          )}
        </DashboardSection>

        <DashboardSection
          title={t('partnerDashboard.operationsTitle')}
          subtitle={t('partnerDashboard.operationsSubtitle')}
        >
          {dashboardLoading ? (
            <ActivityIndicator color="#fff" style={{ marginVertical: 8 }} />
          ) : (
            <DashboardActionGrid tiles={operationsTiles} />
          )}
        </DashboardSection>

        <DashboardComingSoonSection
          featured={<ReadyToDriveComingSoonCard />}
          items={comingSoonItems}
        />
      </ScrollView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 28,
  },
  loaderCenter: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewMoreHint: {
    marginTop: 8,
    marginBottom: 4,
    fontSize: 13,
    color: 'rgba(255,255,255,0.78)',
    textAlign: 'center',
  },
  premiumHomeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(234, 179, 8, 0.18)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(253, 230, 138, 0.45)',
  },
  premiumHomeBadgeMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 2,
  },
  premiumHomeDismiss: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FDE68A',
  },
  paidPlanHomeDismiss: {
    backgroundColor: '#A7F3D0',
  },
  paidPlanHomeBadge: {
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderColor: 'rgba(167, 243, 208, 0.45)',
  },
  premiumHomeTitle: {
    color: '#FEF3C7',
    fontSize: 15,
    fontWeight: '800',
  },
  paidPlanHomeTitle: {
    color: '#D1FAE5',
  },
  analyticsNudge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(14, 165, 233, 0.18)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(186, 230, 253, 0.45)',
  },
  analyticsNudgeTitle: {
    color: '#E0F2FE',
    fontSize: 15,
    fontWeight: '800',
  },
  analyticsNudgeBody: {
    marginTop: 2,
    color: 'rgba(224, 242, 254, 0.88)',
    fontSize: 13,
    lineHeight: 18,
  },
  analyticsNudgeDismiss: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#BAE6FD',
  },
});
