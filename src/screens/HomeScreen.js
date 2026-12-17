/**
 * PATH: src/screens/HomeScreen.js
 * Veversal client platform home — personal vehicle control center.
 */

import React, { useCallback, useContext, useMemo, useState } from 'react';
import {
  View,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  Platform,
  Pressable,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { FAB, Text, useTheme } from 'react-native-paper';
import { logout } from '../api/auth';
import { getCachedVehicles, getVehicles } from '../api/vehicles';
import { getRepairs } from '../api/repairs';
import { isTerminalRepairStatus, normalizeRepairStatus } from '../utils/repairArrival';
import { WebSocketContext } from '../context/WebSocketManager';
import { AuthContext } from '../context/AuthManager';
import ScreenBackground from '../components/ScreenBackground';
import GlobalNavigationBar from '../components/common/GlobalNavigationBar';
import DashboardSection from '../components/dashboard/DashboardSection';
import DashboardHeroCard from '../components/dashboard/DashboardHeroCard';
import DashboardActionGrid from '../components/dashboard/DashboardActionGrid';
import DashboardCard from '../components/dashboard/DashboardCard';
import ReminderAttentionCard from '../components/dashboard/ReminderAttentionCard';
import VehicleHealthSection from '../components/dashboard/VehicleHealthSection';
import RecommendedActionsSection from '../components/dashboard/RecommendedActionsSection';
import { buildRecommendedActions } from '../utils/dashboardFormatters';
import { collectReminderAttention } from '../utils/vehicleReminderAttention';
import { useScrollContentBottomPadding } from '../utils/mobileWebInsets';
import { useFabBottomOffset } from '../components/common/StickyFormFooter';
import {
  navigateToNotifications,
  navigateToProfile,
  navigateToRepairRequests,
  navigateToRepairDetail,
  navigateToVehicleAdd,
  navigateToVehicleDetail,
  navigateToVehicleList,
  navigateToVehicleServiceRecordNew,
} from '../navigation/webNavigation';
import { showMessage } from '../utils/crossPlatformAlert';
import { API_BASE_URL } from '../api/config';
import { openServiceCenters } from '../navigation/serviceCentersNavigation';
import { resetToPublicHome } from '../navigation/authNavigation';
import { resolveIsPartnerSession } from '../utils/partnerSession';
import { readOrganizationMemberships, resolveIsOrgOnlySession } from '../utils/orgWorkspace';
import {
  WORKSPACE_MODE,
  getWorkspaceMode,
  isDriverMembership,
  pickActiveOrganization,
  setWorkspaceMode,
  shouldShowPersonalWorkModeSwitch,
} from '../utils/orgRoleHome';
import { buildShopAuthReset, resolveShopEntryRoute } from '../utils/shopAuthNavigation';
import { toCanonicalAppPath } from '../navigation/localizedRoutes';
import { COLORS } from '../constants/colors';
import { useTranslation } from '../i18n';

const HERO_DISMISSED_KEY = '@veversal_client_home_hero_dismissed';

function isPhoneIdentity(rawValue) {
  const raw = String(rawValue || '').trim();
  return raw.startsWith('+') || (/^\d{6,}$/.test(raw) && !raw.includes('@'));
}

function toDisplayName(rawValue) {
  const raw = String(rawValue || '').trim();
  if (!raw) return 'there';
  if (isPhoneIdentity(raw)) return 'there';
  if (raw.includes('@')) {
    return raw.split('@')[0] || raw;
  }
  return raw;
}

function extractFirstName(rawValue) {
  const raw = String(rawValue || '').trim();
  if (!raw || isPhoneIdentity(raw)) return '';
  const fromEmail = raw.includes('@') ? raw.split('@')[0] : raw;
  const normalized = fromEmail.replace(/[._-]+/g, ' ').trim();
  if (!normalized) return '';
  const firstToken = normalized.split(/\s+/)[0] || '';
  const lettersOnly = firstToken.replace(/[0-9]+/g, '');
  if (!lettersOnly || lettersOnly === '+') return '';
  return lettersOnly.charAt(0).toUpperCase() + lettersOnly.slice(1);
}

export default function HomeScreen({ navigation }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const {
    authToken,
    isAuthenticated,
    isLoading,
    setAuthToken,
    setIsAuthenticated,
    userEmailOrPhone,
    setUserEmailOrPhone,
  } = useContext(AuthContext);
  const hasSession = isAuthenticated || !!authToken;
  const { unreadCount: unreadNotifications } = useContext(WebSocketContext);

  const [vehicles, setVehicles] = useState(() => getCachedVehicles());
  const [activeRepairs, setActiveRepairs] = useState([]);
  const [openRequestsCount, setOpenRequestsCount] = useState(0);
  const [pendingOffersCount, setPendingOffersCount] = useState(0);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [driverOrg, setDriverOrg] = useState(null);
  const [heroDismissed, setHeroDismissed] = useState(false);
  const scrollBottomPadding = useScrollContentBottomPadding(80);
  const fabBottom = useFabBottomOffset(16);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        try {
          const raw = await AsyncStorage.getItem(HERO_DISMISSED_KEY);
          if (!cancelled) setHeroDismissed(raw === '1');
        } catch {
          if (!cancelled) setHeroDismissed(false);
        }
      })();
      return () => {
        cancelled = true;
      };
    }, []),
  );

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;

      const loadUser = async () => {
        const last = await AsyncStorage.getItem('@user_email_or_phone');
        if (setUserEmailOrPhone) setUserEmailOrPhone(last || '');
      };

      const resolveDriverOrg = async () => {
        const rows = await readOrganizationMemberships();
        const active = pickActiveOrganization(rows);
        const eligible = shouldShowPersonalWorkModeSwitch(active) ? active : null;
        if (!cancelled) {
          setDriverOrg(eligible);
        }
        return active;
      };

      const ensureAuthOrPublicHome = async () => {
        if (isLoading) return;

        const token = await AsyncStorage.getItem('@access_token');
        const hasToken = !!(token && token !== 'null' && token !== 'undefined');
        if (hasToken) {
          // Only bounce partner sessions off the client dashboard URL (refresh / deep link).
          // Do not block intentional dual-role navigation into client Home from elsewhere.
          const pathOnly =
            Platform.OS === 'web' && typeof window !== 'undefined'
              ? String(window.location.pathname || '').split('?')[0]
              : '';
          const canonical = toCanonicalAppPath(pathOnly) || pathOnly;
          const onClientDashboard =
            !pathOnly ||
            String(canonical).replace(/\/$/, '') === '/dashboard';
          if (onClientDashboard) {
            const isPartner = await resolveIsPartnerSession();
            const isOrgOnly = !isPartner && (await resolveIsOrgOnlySession());
            if (isPartner) {
              const route = await resolveShopEntryRoute();
              navigation.reset(buildShopAuthReset(route));
              return;
            }
            if (isOrgOnly) {
              const route = await resolveShopEntryRoute();
              // Drivers in personal mode intentionally stay on client Home.
              if (route?.name === 'Home') {
                if (!cancelled) setSessionChecked(true);
                return;
              }
              navigation.reset(buildShopAuthReset(route));
              return;
            }
          }
          if (!isAuthenticated || !authToken) {
            setAuthToken?.(token);
            setIsAuthenticated?.(true);
          }
          if (!cancelled) setSessionChecked(true);
          return;
        }

        if (!hasSession) {
          resetToPublicHome(navigation);
        }
        if (!cancelled) setSessionChecked(true);
      };

      const cachedVehicleRows = getCachedVehicles();
      if (cachedVehicleRows.length > 0) {
        setVehicles(cachedVehicleRows);
      }

      const loadDashboard = async () => {
        if (!hasSession) {
          if (!cancelled) setDashboardLoading(false);
          return;
        }

        // Org-only users normally leave client Home via ensureAuthOrPublicHome.
        // Drivers in personal mode stay — they need personal vehicle/repair data.
        // The previous early return left dashboardLoading stuck true forever.
        const isOrgOnly = await resolveIsOrgOnlySession();
        if (isOrgOnly) {
          const active = await resolveDriverOrg();
          const mode = await getWorkspaceMode();
          const allowPersonalDriver =
            isDriverMembership(active) && mode === WORKSPACE_MODE.PERSONAL;
          if (!allowPersonalDriver) {
            if (!cancelled) setDashboardLoading(false);
            return;
          }
        } else {
          await resolveDriverOrg();
        }

        if (!cancelled) setDashboardLoading(true);
        try {
          const token = await AsyncStorage.getItem('@access_token');
          const [vehicleRows, repairRows, offersRes] = await Promise.all([
            getVehicles().catch(() => null),
            getRepairs(token).catch(() => []),
            fetch(`${API_BASE_URL}/api/offers/`, {
              headers: { Authorization: `Bearer ${token}` },
            }).catch(() => null),
          ]);
          if (cancelled) return;
          const safeVehicles = Array.isArray(vehicleRows)
            ? vehicleRows
            : getCachedVehicles();
          const safeRepairs = Array.isArray(repairRows) ? repairRows : [];
          const nonTerminalRepairs = safeRepairs.filter(
            (repair) => !isTerminalRepairStatus(repair?.status)
          );
          const openRepairRows = nonTerminalRepairs.filter(
            (repair) => normalizeRepairStatus(repair?.status) === 'open'
          );
          // Match ClientRepairOffers "offers to review": ignore offers on
          // done/canceled repairs (those inflated the home badge while Lists
          // → Requests/Offers looked empty and only Completed had rows).
          let offersCount = 0;
          if (offersRes?.ok) {
            const offerRows = await offersRes.json().catch(() => []);
            const repairById = new Map(safeRepairs.map((row) => [row.id, row]));
            offersCount = Array.isArray(offerRows)
              ? offerRows.filter((offer) => {
                  if (offer?.is_booked) return false;
                  const repairRow = repairById.get(offer.repair);
                  const status = normalizeRepairStatus(
                    repairRow?.status || offer.repair_status || offer.repairStatus,
                  );
                  if (!status || isTerminalRepairStatus(status)) return false;
                  return status === 'open' || status === 'ongoing';
                }).length
              : 0;
          }
          setVehicles(safeVehicles);
          setActiveRepairs(nonTerminalRepairs);
          setOpenRequestsCount(openRepairRows.length);
          setPendingOffersCount(offersCount);
        } finally {
          if (!cancelled) setDashboardLoading(false);
        }
      };

      loadUser();
      ensureAuthOrPublicHome();
      loadDashboard();

      return () => {
        cancelled = true;
      };
    }, [
      authToken,
      hasSession,
      isAuthenticated,
      isLoading,
      navigation,
      setAuthToken,
      setIsAuthenticated,
      setUserEmailOrPhone,
    ])
  );

  const hasVehicles = vehicles.length > 0;

  const switchToWorking = async () => {
    await setWorkspaceMode(WORKSPACE_MODE.WORKING);
    navigation.reset(
      buildShopAuthReset({
        name: 'OrgHome',
        params:
          driverOrg?.id != null
            ? { organizationId: driverOrg.id, screen: 'OrgOverview' }
            : { screen: 'OrgOverview' },
      }),
    );
  };

  const handleLogout = async () => {
    await logout(navigation, setAuthToken, setIsAuthenticated, setUserEmailOrPhone);
  };

  const goRequestService = (vehicle) => {
    navigation.navigate('CreateRepair', {
      ...(vehicle?.id ? { vehicleId: vehicle.id } : {}),
      mode: 'request',
      returnTo: 'Home',
      origin: 'Home',
    });
  };
  const goAddVehicle = () => {
    const root = navigation.getParent?.() || navigation;
    navigateToVehicleAdd(root);
  };
  const goFindCenters = () => openServiceCenters(navigation);
  const goVehicleDetail = (vehicle, opts = {}) => {
    if (!vehicle?.id) return;
    const root = navigation.getParent?.() || navigation;
    const focusRepairId = opts.focusRepairId ?? null;
    navigateToVehicleDetail(root, vehicle.id, {
      returnTo: 'Home',
      backLabelKey: 'navigation.back',
      ...(focusRepairId != null ? { focusRepairId } : {}),
    });
  };
  const goVehicles = () => {
    const root = navigation.getParent?.() || navigation;
    navigateToVehicleList(root);
  };
  const goRepairs = () => {
    const root = navigation.getParent?.() || navigation;
    // Tile mixes open requests + pending offers. Opening the default "Заявки"
    // tab is empty when the badge is only from offers — route to Offers then.
    const tab =
      openRequestsCount === 0 && pendingOffersCount > 0 ? 'offers' : undefined;
    navigateToRepairRequests(root, tab ? { tab } : {});
  };
  const goDocuments = () => {
    showMessage(
      t('dashboard.actions.documentsComingSoonTitle'),
      t('dashboard.actions.documentsComingSoonBody'),
      { variant: 'info' },
    );
  };
  const goNotificationCenter = () => {
    const root = navigation.getParent?.() || navigation;
    navigateToNotifications(root);
  };
  const goProfile = () => {
    const root = navigation.getParent?.() || navigation;
    navigateToProfile(root);
  };
  const dismissHero = useCallback(async () => {
    setHeroDismissed(true);
    try {
      await AsyncStorage.setItem(HERO_DISMISSED_KEY, '1');
    } catch {
      // local preference only
    }
  }, []);

  const goRepairDetail = (repairId) => {
    if (!repairId) return;
    const root = navigation.getParent?.() || navigation;
    navigateToRepairDetail(root, repairId, {
      returnTo: 'Home',
      backLabelKey: 'navigation.back',
    });
  };

  const handleRecommendedAction = (item) => {
    if (!item) return;

    switch (item.actionKey) {
      case 'view_repair':
        if (item.repairId) {
          goRepairDetail(item.repairId);
          return;
        }
        goRepairs();
        break;
      case 'schedule_maintenance':
      case 'book_repair':
        if (!item.vehicleId) return;
        navigation.navigate('CreateRepair', {
          vehicleId: item.vehicleId,
          mode: 'request',
          returnTo: 'Home',
          origin: 'Home',
        });
        break;
      case 'add_service_history':
        if (!item.vehicleId) return;
        navigateToVehicleServiceRecordNew(navigation, item.vehicleId, {
          returnTo: 'Home',
          origin: 'Home',
        });
        break;
      case 'update_km':
      case 'configure_reminders':
        if (!item.vehicleId) return;
        goVehicleDetail({ id: item.vehicleId });
        break;
      default:
        if (item.vehicleId) goVehicleDetail({ id: item.vehicleId });
        break;
    }
  };

  const repairRequestsBadge = openRequestsCount + pendingOffersCount;

  const actionTiles = useMemo(
    () => [
      {
        key: 'vehicles',
        icon: 'car-multiple',
        title: t('dashboard.actions.vehiclesTitle'),
        subtitle: t('dashboard.actions.vehiclesSubtitle'),
        count: vehicles.length,
        onPress: goVehicles,
      },
      {
        key: 'repairs',
        icon: 'wrench-outline',
        title: t('dashboard.actions.repairRequestsTitle'),
        subtitle: t('dashboard.actions.repairRequestsSubtitle'),
        count: repairRequestsBadge,
        onPress: goRepairs,
      },
      {
        key: 'centers',
        icon: 'map-search',
        title: t('dashboard.actions.findCentersTitle'),
        subtitle: t('dashboard.actions.findCentersSubtitle'),
        onPress: goFindCenters,
      },
      {
        key: 'documents',
        icon: 'file-document-outline',
        title: t('dashboard.actions.documentsTitle'),
        subtitle: t('dashboard.actions.documentsSubtitle'),
        onPress: goDocuments,
      },
    ],
    [t, vehicles.length, repairRequestsBadge]
  );

  const recommendedActions = useMemo(
    () => buildRecommendedActions(vehicles, activeRepairs, t),
    [vehicles, activeRepairs, t]
  );

  const reminderAttention = useMemo(() => collectReminderAttention(vehicles), [vehicles]);

  const fabConfig = hasVehicles
    ? { label: t('dashboard.fab.requestService'), onPress: () => goRequestService() }
    : { label: t('dashboard.fab.addVehicle'), onPress: goAddVehicle };

  if (isLoading || !sessionChecked) {
    return (
      <ScreenBackground>
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#fff" />
        </View>
      </ScreenBackground>
    );
  }

  if (!hasSession) {
    return (
      <ScreenBackground>
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#fff" />
        </View>
      </ScreenBackground>
    );
  }

  const firstName = extractFirstName(userEmailOrPhone);
  const heroName = firstName || toDisplayName(userEmailOrPhone);

  return (
    <ScreenBackground safeArea={false}>
      <GlobalNavigationBar
        unreadNotifications={unreadNotifications}
        onMenuPress={() => navigation.openDrawer()}
        onNotificationsPress={goNotificationCenter}
        onProfilePress={goProfile}
        onLogoutPress={handleLogout}
      />

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: scrollBottomPadding }]}
        keyboardShouldPersistTaps="handled"
      >
        {driverOrg ? (
          <DashboardCard style={styles.switcherCard}>
            <View style={styles.switcherRow}>
              <Text style={styles.switcherLabel}>{t('org.mode.label', null, 'Mode')}</Text>
              <View style={styles.switcherList}>
                <Pressable
                  onPress={switchToWorking}
                  style={({ pressed }) => [
                    styles.switcherChip,
                    pressed && styles.switcherChipPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={t('org.mode.switchToWorking', null, 'Working mode')}
                >
                  <Text style={styles.switcherChipText} numberOfLines={1}>
                    {t('org.mode.working', null, 'Working')}
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.switcherChip, styles.switcherChipActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: true }}
                >
                  <Text
                    style={[styles.switcherChipText, styles.switcherChipTextActive]}
                    numberOfLines={1}
                  >
                    {t('org.mode.personal', null, 'Personal')}
                  </Text>
                </Pressable>
              </View>
            </View>
          </DashboardCard>
        ) : null}

        {!heroDismissed ? (
          <DashboardHeroCard
            title={t('dashboard.greeting', { name: heroName })}
            subtitle={t('dashboard.heroSubtitle')}
            onDismiss={dismissHero}
            dismissAccessibilityLabel={t('dashboard.dismissGreeting')}
          />
        ) : null}

        {dashboardLoading ? (
          <ActivityIndicator color="#fff" style={styles.gridLoader} />
        ) : (
          <>
            <ReminderAttentionCard
              items={reminderAttention}
              onPressItem={(row) => goVehicleDetail({ id: row.vehicleId })}
              onPressAll={goVehicles}
            />
            <DashboardActionGrid tiles={actionTiles} />
          </>
        )}

        <DashboardSection
          title={t('dashboard.health.sectionTitle')}
          subtitle={
            hasVehicles
              ? t('dashboard.health.sectionSubtitle')
              : t('dashboard.health.noVehiclesBody')
          }
          actionLabel={hasVehicles ? t('vehicles.title') : undefined}
          onActionPress={hasVehicles ? goVehicles : undefined}
        >
          <VehicleHealthSection
            vehicles={vehicles}
            activeRepairs={activeRepairs}
            onVehiclePress={goVehicleDetail}
            onViewAllPress={goVehicles}
            onRequestService={goRequestService}
            onViewRepair={goRepairDetail}
          />
        </DashboardSection>

        {recommendedActions.length > 0 ? (
          <DashboardSection
            title={t('dashboard.recommendedActions.title')}
            subtitle={t('dashboard.recommendedActions.subtitle')}
          >
            <RecommendedActionsSection
              actions={recommendedActions}
              onActionPress={handleRecommendedAction}
            />
          </DashboardSection>
        ) : null}
      </ScrollView>

      <FAB
        label={fabConfig.label}
        style={[styles.fab, { backgroundColor: theme.colors.primary, bottom: fabBottom }]}
        color="#fff"
        onPress={fabConfig.onPress}
      />
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  scroll: {
    paddingHorizontal: 14,
    paddingTop: 12,
  },
  switcherCard: {
    marginBottom: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  switcherRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  switcherLabel: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    flexShrink: 0,
  },
  switcherList: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'nowrap',
    gap: 8,
    minWidth: 0,
  },
  switcherChip: {
    flex: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: COLORS.BORDER_SOFT,
    alignItems: 'center',
  },
  switcherChipActive: {
    backgroundColor: COLORS.PRIMARY_GLASS,
    borderColor: COLORS.ACCENT,
  },
  switcherChipPressed: {
    opacity: 0.88,
  },
  switcherChipText: {
    color: 'rgba(255,255,255,0.82)',
    fontSize: 13,
    fontWeight: '600',
  },
  switcherChipTextActive: {
    color: '#fff',
  },
  gridLoader: {
    marginVertical: 24,
  },
  fab: {
    position: 'absolute',
    right: 16,
  },
});
