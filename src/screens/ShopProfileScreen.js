import React, { useCallback, useContext, useLayoutEffect, useState } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, Button, ActivityIndicator } from 'react-native-paper';
import AsyncStorage from '@react-native-async-storage/async-storage';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';

import ScreenBackground from '../components/ScreenBackground';
import PartnerAppHeader from '../components/partner/PartnerAppHeader';
import { useScrollShadow } from '../hooks/useScrollShadow';
import { usePartnerDashboardBack } from '../navigation/appNavBarBack';
import { getMyShopProfiles } from '../api/profiles';
import { AuthContext } from '../context/AuthManager';
import { logout } from '../api/auth';
import {
  getProfileCompletion,
  openPartnerWizard,
  partnerSetupPercent,
} from '../utils/partnerSetupGate';
import ShopProfileCompletionCard from '../components/shop/ShopProfileCompletionCard';
import { formatShopDisplayName } from '../utils/shopDisplayName';
import ShopViewPublicProfileButton from '../components/shop/ShopViewPublicProfileButton';
import { openServiceCenters } from '../navigation/serviceCentersNavigation';
import { useTranslation, getLocale } from '../i18n';

/**
 * Partner Profile readiness hub.
 *
 * Compact top: % + status, View public profile, then numbered steps 1–11.
 * Editing lives in PartnerOnboarding (wizard). No embedded public preview.
 */
export default function ShopProfileScreen({ navigation, route }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { scrolled, onScroll, scrollEventThrottle } = useScrollShadow();
  const handleBack = usePartnerDashboardBack(navigation);
  const requireSetup = Boolean(route?.params?.requireSetup);
  const { setAuthToken, setIsAuthenticated, setUserEmailOrPhone } = useContext(AuthContext);

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const token = await AsyncStorage.getItem('@access_token');
      if (!token) {
        setProfile(null);
        return;
      }
      const rows = await getMyShopProfiles(token);
      const shop = Array.isArray(rows) && rows.length ? rows[0] : null;
      setProfile(shop);
    } catch (_err) {
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  useLayoutEffect(() => {
    navigation.setOptions({
      title: requireSetup
        ? t('partnerProfile.completeCenterDetails')
        : t('partnerProfile.centerDetails'),
      headerBackVisible: !requireSetup,
      headerLeft: requireSetup ? () => null : undefined,
      headerRight: requireSetup
        ? () => (
            <Button
              mode="text"
              onPress={() =>
                logout(navigation, setAuthToken, setIsAuthenticated, setUserEmailOrPhone)
              }
              labelStyle={{ color: '#fff', fontSize: 16 }}
            >
              Log out
            </Button>
          )
        : undefined,
    });
  }, [
    navigation,
    requireSetup,
    t,
    setAuthToken,
    setIsAuthenticated,
    setUserEmailOrPhone,
  ]);

  const openWizard = useCallback(
    (stepId = null) => {
      const params = {};
      if (stepId && typeof stepId === 'string') {
        params.stepId = stepId;
      }
      openPartnerWizard(navigation, profile, params);
    },
    [navigation, profile]
  );

  const openMapAroundShop = useCallback(() => {
    const locale = getLocale();
    const citySlug =
      (locale === 'bg'
        ? profile?.city_slug_bg || profile?.city_slug
        : profile?.city_slug_en || profile?.city_slug) ||
      profile?.city_slug ||
      null;
    const params = {};
    if (citySlug) params.citySlug = citySlug;
    if (profile?.id != null) params.focusShopId = Number(profile.id);
    openServiceCenters(navigation, Object.keys(params).length ? params : undefined);
  }, [navigation, profile]);

  if (loading) {
    return (
      <ScreenBackground safeArea={false}>
        <View style={styles.loadingCenter}>
          <ActivityIndicator color="#fff" />
        </View>
      </ScreenBackground>
    );
  }

  if (!profile) {
    return (
      <ScreenBackground safeArea={false}>
        <View style={styles.loadingCenter}>
          <Text style={{ color: '#fff' }}>{t('partnerProfile.noProfile')}</Text>
        </View>
      </ScreenBackground>
    );
  }

  const backendCompletion = getProfileCompletion(profile);
  const completionPercent = partnerSetupPercent(profile);
  const rawShopName = profile?.name?.trim();
  const shopName = rawShopName ? formatShopDisplayName(rawShopName) : '';

  return (
    <ScreenBackground safeArea={false}>
      <PartnerAppHeader
        title={shopName || t('partnerProfile.title')}
        subtitle={shopName ? t('partnerProfile.title') : undefined}
        backLabel={t('navigation.backToDashboard')}
        onBack={handleBack}
        iconOnlyBack
        scrolled={scrolled}
      />
      <ScrollView
        onScroll={onScroll}
        scrollEventThrottle={scrollEventThrottle}
        contentContainerStyle={[
          styles.container,
          { paddingTop: 12, paddingBottom: insets.bottom + 32 },
        ]}
      >
        <ShopProfileCompletionCard
          percent={completionPercent}
          completion={backendCompletion}
          onContinueSetup={openWizard}
          onSectionPress={openWizard}
          publicProfileAction={
            <View style={styles.publicActions}>
              <ShopViewPublicProfileButton
                shop={profile}
                navigation={navigation}
                showPathHint={false}
                onDark
                mode="contained"
              />
              <Button
                mode="outlined"
                icon={({ size, color }) => (
                  <MaterialCommunityIcons name="map-marker-radius" size={size} color={color} />
                )}
                onPress={openMapAroundShop}
                style={styles.mapCta}
                textColor="#fff"
              >
                {t('partnerProfile.seeYourselfOnMap', null, 'See yourself on the map')}
              </Button>
              <Text style={styles.mapHint}>
                {t(
                  'partnerProfile.seeYourselfOnMapHint',
                  null,
                  'Opens discovery so you can see nearby service centers.'
                )}
              </Text>
              <Text style={styles.mapHint}>
                {t(
                  'partnerProfile.mapPinFollowsBusinessType',
                  null,
                  'Your pin icon follows your primary business type (auto repair = wrench). Change it in Business type — not a custom logo.'
                )}
              </Text>
            </View>
          }
        />
      </ScrollView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    gap: 16,
  },
  loadingCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  publicActions: {
    gap: 8,
  },
  mapCta: {
    borderColor: 'rgba(255,255,255,0.35)',
  },
  mapHint: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 12,
    lineHeight: 16,
  },
});
