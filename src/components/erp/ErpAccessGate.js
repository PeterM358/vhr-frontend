import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import { useNavigation } from '@react-navigation/native';

import ScreenBackground from '../ScreenBackground';
import PartnerAppHeader from '../partner/PartnerAppHeader';
import AppCard from '../ui/AppCard';
import { useTranslation } from '../../i18n';
import { getPartnerRouteDeniedReason } from '../../utils/shopErpAccess';
import { FEATURES, upgradeNavigationParams } from '../../utils/partnerEntitlements';

export default function ErpAccessGate({
  routeName,
  shopProfile,
  membership,
  loading,
  error,
  onBack,
  title,
  children,
  embedded = false,
}) {
  const { t } = useTranslation();
  const navigation = useNavigation();

  const wrap = (inner) => {
    if (embedded) {
      return <View style={styles.embeddedRoot}>{inner}</View>;
    }
    return (
      <ScreenBackground>
        <PartnerAppHeader title={title} mode="nested" onBack={onBack} />
        {inner}
      </ScreenBackground>
    );
  };

  if (loading) {
    return wrap(
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  if (error) {
    return wrap(
      <View style={styles.body}>
        <AppCard>
          <Text style={styles.error}>{error}</Text>
        </AppCard>
      </View>
    );
  }

  const deniedReason = getPartnerRouteDeniedReason(routeName, { profile: shopProfile, membership });
  if (deniedReason) {
    if (deniedReason === 'subscription') {
      return wrap(
        <View style={styles.body}>
          <AppCard>
            <Text variant="titleMedium">{t('subscription.gateLockedTitle')}</Text>
            <Text style={styles.muted}>{t('subscription.gateLockedBody')}</Text>
            <Button
              mode="contained"
              style={{ marginTop: 16 }}
              onPress={() =>
                navigation.navigate(
                  'ShopSubscriptionUpgrade',
                  upgradeNavigationParams({ featureKey: FEATURES.ERP })
                )
              }
            >
              {t('subscription.upgradeCta')}
            </Button>
          </AppCard>
        </View>
      );
    }
    const isCapability = deniedReason === 'capability';
    return wrap(
      <View style={styles.body}>
        <AppCard>
          <Text variant="titleMedium">
            {isCapability ? t('erp.access.capabilityDisabledTitle') : t('erp.access.permissionDeniedTitle')}
          </Text>
          <Text style={styles.muted}>
            {isCapability ? t('erp.access.capabilityDisabledBody') : t('erp.access.permissionDeniedBody')}
          </Text>
        </AppCard>
      </View>
    );
  }

  return children;
}

const styles = StyleSheet.create({
  embeddedRoot: { flex: 1, minHeight: 0 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  body: { padding: 16 },
  error: { color: '#b00020' },
  muted: { marginTop: 8, color: '#64748b' },
});
