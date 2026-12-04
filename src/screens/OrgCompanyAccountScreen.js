/**
 * Company account hub for organizations: completion summary + tabs
 * (Company details | Activities | Public profile | My account).
 */

import React, { useCallback, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import { useFocusEffect } from '@react-navigation/native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';

import ScreenBackground from '../components/ScreenBackground';
import AppCard from '../components/ui/AppCard';
import OrgAppHeader from '../components/org/OrgAppHeader';
import OrgLegalEntityScreen from './OrgLegalEntityScreen';
import OrgActivitiesScreen from './OrgActivitiesScreen';
import OrgPublicProfileScreen from './OrgPublicProfileScreen';
import {
  getOrganizationActivities,
  getOrganizationPublicProfileSettings,
} from '../api/organizationWorkspace';
import { getOrganizationLegalEntity } from '../api/orgWarehouse';
import {
  readOrganizationMemberships,
  resolveActiveOrganizationId,
} from '../utils/orgWorkspace';
import {
  buildOrgCompanySetupChecklist,
  isOrgLegalEntityComplete,
  isOrgLocationComplete,
  normalizeOrgAccountTab,
} from '../utils/orgCompanySetup';
import {
  navigateToOrgHome,
  navigateToPartnerOnboarding,
  navigateToProfile,
} from '../navigation/webNavigation';
import { useTranslation } from '../i18n';
import { STORAGE_KEYS } from '../constants/storageKeys';
import { useScrollContentBottomPadding } from '../utils/mobileWebInsets';
import { COLORS } from '../constants/colors';
import DeleteAccountSection from '../components/account/DeleteAccountSection';

const ON_CARD = '#0F172A';
const ON_CARD_MUTED = '#475569';
const TAB_ACTIVE_BG = COLORS.PRIMARY;
const TAB_INACTIVE_BG = '#F1F5F9';
const TAB_INACTIVE_TEXT = '#0F172A';
const TAB_ACTIVE_TEXT = '#FFFFFF';

function SetupProgressBar({ progress, color }) {
  const clamped = Math.max(0, Math.min(1, Number(progress) || 0));
  return (
    <View style={styles.progressTrack} accessibilityRole="progressbar">
      <View
        style={[
          styles.progressFill,
          { width: `${Math.round(clamped * 100)}%`, backgroundColor: color },
        ]}
      />
    </View>
  );
}

function checklistLabel(id, t) {
  switch (id) {
    case 'activities':
      return t('org.companyAccount.check.activities', null, 'Choose company activities');
    case 'public_listing':
      return t(
        'org.companyAccount.check.publicListing',
        null,
        'Public listing on (URL slug set)',
      );
    case 'location':
      return t(
        'org.companyAccount.check.location',
        null,
        'Location: address or map pin',
      );
    case 'legal':
      return t('org.companyAccount.check.legal', null, 'Company legal details filled');
    default:
      return id;
  }
}

function tabLabel(tab, t) {
  switch (tab) {
    case 'activities':
      return t('org.companyAccount.tabs.activities', null, 'Activities');
    case 'public':
      return t('org.companyAccount.tabs.public', null, 'Public');
    case 'account':
      return t('org.companyAccount.tabs.account', null, 'Account');
    case 'company':
    default:
      return t('org.companyAccount.tabs.company', null, 'Company');
  }
}

function networkErrorMessage(err, fallback) {
  const msg = String(err?.message || '').trim();
  if (!msg || /failed to fetch|network request failed|load failed/i.test(msg)) {
    return fallback;
  }
  return msg;
}

export default function OrgCompanyAccountScreen({ navigation, route }) {
  const { t } = useTranslation();
  const routeOrgId = route?.params?.organizationId || route?.params?.orgId;
  const initialTab = normalizeOrgAccountTab(route?.params?.tab);
  const scrollBottomPadding = useScrollContentBottomPadding(40);

  const [orgId, setOrgId] = useState(null);
  const [orgName, setOrgName] = useState('');
  const [hasShopLocations, setHasShopLocations] = useState(false);
  const [tab, setTab] = useState(initialTab);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [setupInput, setSetupInput] = useState({
    activities: [],
    publicEnabled: false,
    publicSlug: '',
    legalComplete: false,
    locationComplete: false,
    isServiceCenter: false,
    loadFailed: false,
  });
  const [refreshKey, setRefreshKey] = useState(0);

  const onBack = useCallback(() => {
    navigateToOrgHome(navigation, { orgId: routeOrgId || orgId });
  }, [navigation, orgId, routeOrgId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const token = await AsyncStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
      const resolved = await resolveActiveOrganizationId(routeOrgId);
      setOrgId(resolved);
      if (!resolved) {
        setError(t('org.companyAccount.loadError', null, 'Could not load company account.'));
        setSetupInput((prev) => ({ ...prev, loadFailed: true }));
        return;
      }
      if (!token) {
        setError(
          t(
            'org.companyAccount.sessionError',
            null,
            'Session expired — sign in again to load company details.',
          ),
        );
        setSetupInput((prev) => ({ ...prev, loadFailed: true }));
        return;
      }
      const memberships = await readOrganizationMemberships();
      const membership = memberships.find((row) => Number(row?.id) === Number(resolved));
      setOrgName(membership?.display_name || '');
      const shopLocations = Boolean(membership?.has_shop_locations);
      setHasShopLocations(shopLocations);

      const results = await Promise.allSettled([
        getOrganizationActivities(token, resolved),
        getOrganizationPublicProfileSettings(token, resolved),
        getOrganizationLegalEntity(token, resolved),
      ]);

      const activitiesData = results[0].status === 'fulfilled' ? results[0].value : null;
      const publicData = results[1].status === 'fulfilled' ? results[1].value : null;
      const legalData = results[2].status === 'fulfilled' ? results[2].value : null;
      const failures = results.filter((row) => row.status === 'rejected');
      const anyFailed = failures.length > 0;

      if (anyFailed) {
        const firstMsg = networkErrorMessage(
          failures[0].reason,
          t(
            'org.companyAccount.partialLoadError',
            null,
            'Some company settings could not load. Check your connection and try again.',
          ),
        );
        setError(firstMsg);
      }

      const activities = Array.isArray(activitiesData?.activities)
        ? activitiesData.activities
        : Array.isArray(membership?.activities)
          ? membership.activities
          : [];
      const publicActivities = Array.isArray(publicData?.activities) ? publicData.activities : [];
      const mergedActivities = activities.length ? activities : publicActivities;
      const legalEntity = legalData?.legal_entity || null;
      const locationComplete = isOrgLocationComplete({
        hasShopLocations: shopLocations,
        addressLine: legalEntity?.registered_address_line1,
        city: legalEntity?.registered_city,
      });

      // Prefer live API for public/legal; membership fallback only when API succeeded with empty
      // or when API failed use membership public flags so we don't invent "done".
      const publicEnabled = publicData
        ? Boolean(publicData.public_profile_enabled)
        : Boolean(membership?.public_profile_enabled);
      const publicSlug = publicData
        ? publicData.public_slug || ''
        : membership?.public_slug || '';

      setSetupInput({
        activities: mergedActivities,
        publicEnabled,
        publicSlug,
        // Derive from fields when entity payload exists so hub matches Company-tab incomplete banner.
        legalComplete: isOrgLegalEntityComplete(legalEntity, {
          apiComplete: legalData?.legal_entity_complete,
        }),
        locationComplete,
        isServiceCenter:
          Boolean(publicData?.is_service_center) || mergedActivities.includes('service_center'),
        // Only mark loadFailed when public/legal APIs failed (activities can fall back to membership).
        loadFailed: results[1].status === 'rejected' || results[2].status === 'rejected',
      });
    } catch (e) {
      setError(
        networkErrorMessage(
          e,
          t('org.companyAccount.loadError', null, 'Could not load company account.'),
        ),
      );
      setSetupInput((prev) => ({ ...prev, loadFailed: true }));
    } finally {
      setLoading(false);
    }
  }, [routeOrgId, t]);

  useFocusEffect(
    useCallback(() => {
      const nextTab = normalizeOrgAccountTab(route?.params?.tab);
      setTab(nextTab);
      load();
    }, [load, route?.params?.tab]),
  );

  const checklist = useMemo(
    () => buildOrgCompanySetupChecklist(setupInput),
    [setupInput],
  );

  const tabButtons = useMemo(
    () => [
      {
        value: 'account',
        label: t('org.companyAccount.tabs.account', null, 'Account'),
      },
      {
        value: 'company',
        label: t('org.companyAccount.tabs.company', null, 'Company'),
      },
      {
        value: 'activities',
        label: t('org.companyAccount.tabs.activities', null, 'Activities'),
      },
      {
        value: 'public',
        label: t('org.companyAccount.tabs.public', null, 'Public'),
      },
    ],
    [t],
  );

  const embeddedRoute = useMemo(
    () => ({
      params: {
        organizationId: orgId || routeOrgId,
        orgId: orgId || routeOrgId,
        embedded: true,
        returnTo: 'OrgCompanyAccount',
      },
    }),
    [orgId, routeOrgId],
  );

  const openTab = (next) => {
    const value = normalizeOrgAccountTab(next);
    setTab(value);
    if (Platform.OS === 'web' && navigation?.setParams) {
      navigation.setParams({ tab: value });
    }
  };

  const openWorkshopLocation = useCallback(() => {
    // Always land on wizard step 2 (location) — not business type.
    navigateToPartnerOnboarding(navigation, {
      stepId: 'location',
      orgId: orgId || routeOrgId,
      seedName: String(orgName || '').trim() || undefined,
    });
  }, [navigation, orgId, orgName, routeOrgId]);

  const onEmbeddedSaved = useCallback(() => {
    setRefreshKey((n) => n + 1);
    load();
  }, [load]);

  const openPersonalAccount = () => {
    if (Platform.OS === 'web') {
      navigateToProfile(navigation);
      return;
    }
    const root = navigation.getParent?.() || navigation;
    navigateToProfile(root);
  };

  return (
    <ScreenBackground>
      <OrgAppHeader
        mode="detail"
        title={t('org.companyAccount.title', null, 'Company account')}
        onBack={onBack}
        backLabel={t('org.companyAccount.backHome', null, 'Dashboard')}
        iconOnlyBack={false}
      />
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: scrollBottomPadding }]}
        keyboardShouldPersistTaps="handled"
      >
        {loading && !orgId ? (
          <ActivityIndicator color="#fff" style={styles.loader} />
        ) : (
          <>
            <AppCard style={styles.summaryCard}>
              <View style={styles.summaryTop}>
                <View style={styles.summaryMeta}>
                  <Text style={styles.summaryTitle} numberOfLines={1}>
                    {orgName || t('org.companyAccount.title', null, 'Company account')}
                  </Text>
                  <Text style={styles.summaryStatus}>
                    {checklist.listingReady
                      ? t(
                          'org.companyAccount.statusReady',
                          null,
                          'Setup complete — public listing can go live',
                        )
                      : t(
                          'org.companyAccount.statusProgress',
                          { done: checklist.doneCount, total: checklist.total },
                          `Finish the checklist (${checklist.doneCount}/${checklist.total})`,
                        )}
                  </Text>
                </View>
                <Text style={styles.percent}>{checklist.percent}%</Text>
              </View>
              <SetupProgressBar
                progress={checklist.percent / 100}
                color={checklist.listingReady ? '#15803d' : COLORS.PRIMARY}
              />
              {error ? <Text style={styles.error}>{error}</Text> : null}
              {checklist.listingReady ? (
                <View style={styles.completeRow}>
                  <MaterialCommunityIcons name="check-circle" size={16} color="#15803d" />
                  <Text style={styles.completeText}>
                    {t('org.companyAccount.allComplete', null, 'All required steps done')}
                  </Text>
                </View>
              ) : (
                <View style={styles.todoList}>
                  {checklist.missing.length ? (
                    <Text style={styles.stillNeeded}>
                      {t('org.companyAccount.stillNeeded', null, 'Still needed:')}
                    </Text>
                  ) : null}
                  {checklist.scored.map((row) => {
                    const label = checklistLabel(row.id, t);
                    if (row.done) {
                      return (
                        <View key={row.id} style={styles.doneRow}>
                          <MaterialCommunityIcons
                            name="check-circle"
                            size={16}
                            color="#15803d"
                          />
                          <Text style={styles.doneLabel}>{label}</Text>
                        </View>
                      );
                    }
                    return (
                      <Pressable
                        key={row.id}
                        onPress={() => {
                          if (row.id === 'location') {
                            openWorkshopLocation();
                            return;
                          }
                          openTab(row.tab);
                        }}
                        style={({ pressed }) => [
                          styles.todoRow,
                          pressed && styles.todoRowPressed,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={
                          row.id === 'location'
                            ? t(
                                'org.companyAccount.openWorkshopLocation',
                                null,
                                `Fix ${label} — open workshop location setup`,
                              ).replace('{item}', label)
                            : t(
                                'org.companyAccount.openTabFor',
                                { item: label, tab: tabLabel(row.tab, t) },
                                `Fix ${label} — open ${tabLabel(row.tab, t)} tab`,
                              )
                        }
                      >
                        <MaterialCommunityIcons
                          name="alert-circle-outline"
                          size={16}
                          color="#C2410C"
                        />
                        <View style={styles.todoCopy}>
                          <Text style={styles.todoLabel}>{label}</Text>
                          <Text style={styles.todoTab}>
                            {row.id === 'location'
                              ? t(
                                  'org.companyAccount.goToWorkshopSetup',
                                  null,
                                  'Open workshop setup',
                                )
                              : t(
                                  'org.companyAccount.goToTab',
                                  { tab: tabLabel(row.tab, t) },
                                  `Open ${tabLabel(row.tab, t)} tab`,
                                )}
                          </Text>
                        </View>
                        <MaterialCommunityIcons name="chevron-right" size={18} color="#C2410C" />
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </AppCard>

            <View style={styles.tabsRow}>
              {tabButtons.map((btn) => {
                const active = tab === btn.value;
                return (
                  <Pressable
                    key={btn.value}
                    onPress={() => openTab(btn.value)}
                    style={[styles.tabChip, active ? styles.tabChipActive : styles.tabChipInactive]}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[styles.tabChipLabel, active ? styles.tabChipLabelActive : null]}
                      numberOfLines={1}
                    >
                      {btn.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.tabBody} key={`${tab}-${refreshKey}`}>
              {tab === 'company' ? (
                <>
                  {checklist.isServiceCenter && !hasShopLocations ? (
                    <View style={styles.locationCallout}>
                      <Text style={styles.locationHint}>
                        {t(
                          'org.companyAccount.locationHint',
                          null,
                          'Add your workshop in the guided setup (map pin + address). Legal address below is for company registration.',
                        )}
                      </Text>
                      <Button
                        mode="contained"
                        onPress={openWorkshopLocation}
                        buttonColor={COLORS.PRIMARY}
                        textColor="#fff"
                        style={styles.locationCta}
                      >
                        {t(
                          'org.companyAccount.openWorkshopSetup',
                          null,
                          'Open workshop setup',
                        )}
                      </Button>
                    </View>
                  ) : null}
                  <OrgLegalEntityScreen
                    navigation={navigation}
                    route={embeddedRoute}
                    embedded
                    onSaved={onEmbeddedSaved}
                  />
                </>
              ) : null}
              {tab === 'activities' ? (
                <OrgActivitiesScreen
                  navigation={navigation}
                  route={embeddedRoute}
                  embedded
                  onSaved={onEmbeddedSaved}
                  onOpenPublicTab={() => openTab('public')}
                />
              ) : null}
              {tab === 'public' ? (
                <OrgPublicProfileScreen
                  navigation={navigation}
                  route={embeddedRoute}
                  embedded
                  onSaved={onEmbeddedSaved}
                  onOpenCompanyTab={() => openTab('company')}
                  hasShopLocations={hasShopLocations}
                  locationComplete={setupInput.locationComplete}
                />
              ) : null}
              {tab === 'account' ? (
                <AppCard style={styles.accountCard}>
                  <Text style={styles.accountLead}>
                    {t(
                      'org.companyAccount.accountLead',
                      null,
                      'Personal login, nickname, and notification preferences for your user — separate from company details.',
                    )}
                  </Text>
                  <Button mode="contained" onPress={openPersonalAccount}>
                    {t('org.companyAccount.openMyAccount', null, 'Open my account')}
                  </Button>
                  <View style={styles.deleteAccountWrap}>
                    <DeleteAccountSection variant="card" />
                  </View>
                </AppCard>
              ) : null}
            </View>
          </>
        )}
      </ScrollView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, gap: 10 },
  loader: { marginTop: 40 },
  summaryCard: {
    alignSelf: 'stretch',
    flexGrow: 0,
    flexShrink: 0,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  summaryTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  summaryMeta: { flex: 1, marginRight: 8 },
  percent: {
    color: COLORS.PRIMARY,
    fontSize: 18,
    fontWeight: '800',
    lineHeight: 22,
  },
  summaryTitle: { color: ON_CARD, fontSize: 14, fontWeight: '700' },
  summaryStatus: { color: ON_CARD_MUTED, fontSize: 12, lineHeight: 16, marginTop: 2 },
  progressTrack: {
    alignSelf: 'stretch',
    height: 5,
    borderRadius: 999,
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
    marginBottom: 8,
  },
  progressFill: {
    height: 5,
    borderRadius: 999,
  },
  stillNeeded: {
    color: ON_CARD_MUTED,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
    marginBottom: 4,
  },
  todoList: { marginTop: 0 },
  todoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FDBA74',
    marginBottom: 6,
  },
  todoRowPressed: { opacity: 0.88 },
  todoCopy: { flex: 1, marginLeft: 8, marginRight: 4 },
  todoLabel: { color: '#9A3412', fontSize: 13, fontWeight: '700', lineHeight: 17 },
  todoTab: { color: '#C2410C', fontSize: 11, lineHeight: 14, marginTop: 1 },
  doneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    paddingHorizontal: 4,
    marginBottom: 4,
  },
  doneLabel: {
    color: '#166534',
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 17,
    marginLeft: 8,
    flex: 1,
  },
  completeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 2,
  },
  completeText: { color: '#15803d', fontSize: 12, fontWeight: '600', marginLeft: 6 },
  tabsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 12,
    padding: 8,
  },
  tabChip: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    minWidth: 72,
    alignItems: 'center',
  },
  tabChipActive: { backgroundColor: TAB_ACTIVE_BG },
  tabChipInactive: { backgroundColor: TAB_INACTIVE_BG },
  tabChipLabel: {
    color: TAB_INACTIVE_TEXT,
    fontSize: 13,
    fontWeight: '700',
  },
  tabChipLabelActive: { color: TAB_ACTIVE_TEXT },
  tabBody: { minHeight: 120, gap: 8 },
  locationHint: {
    color: '#E2E8F0',
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 4,
  },
  accountCard: { padding: 16, gap: 12 },
  deleteAccountWrap: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(15,23,42,0.12)',
  },
  accountLead: { color: ON_CARD_MUTED, fontSize: 14, lineHeight: 20 },
  error: { color: '#B91C1C', fontSize: 12, lineHeight: 16 },
});
