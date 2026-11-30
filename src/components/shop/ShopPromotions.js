/**
 * PATH: src/components/shop/ShopPromotions.js
 */

import React, { useEffect, useState } from 'react';
import { View, FlatList, Alert, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation, useIsFocused } from '@react-navigation/native';
import {
  Text,
  Button,
  ActivityIndicator,
  useTheme,
} from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';

import { deletePromotion, getPromotions } from '../../api/promotions';
import { getOperationIcon } from '../../icons/operationIconRegistry';
import ScreenBackground from '../ScreenBackground';
import PartnerAppHeader from '../partner/PartnerAppHeader';
import { usePartnerDashboardBack } from '../../navigation/appNavBarBack';
import { useTranslation } from '../../i18n';
import FloatingCard from '../ui/FloatingCard';
import EmptyStateCard from '../ui/EmptyStateCard';
import {
  PRIMARY,
  PRIMARY_DARK,
  TEXT_DARK,
  TEXT_MUTED,
} from '../../constants/colors';
import { formatMoneyAmount } from '../../constants/currency';
import { translateRepairTypeLabel } from '../../utils/translateShopTypeLabels';

export default function ShopPromotions() {
  const { t, locale } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const handleBack = usePartnerDashboardBack(navigation);
  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const isFocused = useIsFocused();
  const theme = useTheme();

  useEffect(() => {
    if (isFocused) {
      fetchPromotions();
    }
  }, [isFocused]);

  const fetchPromotions = async () => {
    setLoading(true);
    try {
      const token = await AsyncStorage.getItem('@access_token');
      const data = await getPromotions(token);
      setOffers(data);
    } catch (err) {
      console.error('Failed to fetch promotions', err);
      Alert.alert(
        t('repairs.detail.errorTitle', null, 'Error'),
        t('partnerDashboard.promotions.loadError')
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = (offerId) => {
    Alert.alert(
      t('partnerDashboard.promotions.deleteTitle'),
      t('partnerDashboard.promotions.deleteConfirm'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('partnerDashboard.promotions.deleteButton'),
          style: 'destructive',
          onPress: async () => {
            try {
              const token = await AsyncStorage.getItem('@access_token');
              await deletePromotion(token, offerId);
              setOffers((prev) => prev.filter((o) => o.id !== offerId));
            } catch (err) {
              console.error('Failed to delete promotion', err);
              Alert.alert(
                t('repairs.detail.errorTitle', null, 'Error'),
                err.message || t('partnerDashboard.promotions.deleteFailed')
              );
            }
          },
        },
      ]
    );
  };

  const renderOffer = ({ item }) => (
    <FloatingCard>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {item.title}
        </Text>
        <View style={styles.priceTag}>
          <Text style={styles.priceTagText}>{formatMoneyAmount(item.price)}</Text>
        </View>
      </View>

      {!!item.description && (
        <Text style={styles.cardDescription} numberOfLines={3}>
          {item.description}
        </Text>
      )}

      <View style={styles.metaRow}>
        {!!item.repair_type_name && (
          <View style={styles.metaItem}>
            <MaterialCommunityIcons
              name={getOperationIcon(item)}
              size={14}
              color={TEXT_MUTED}
            />
            <Text style={styles.metaText}>
              {translateRepairTypeLabel(
                {
                  repair_type_name: item.repair_type_name,
                  slug: item.repair_type_slug,
                  name_bg: item.repair_type_name_bg,
                  name_en: item.repair_type_name_en,
                },
                t,
                { locale }
              ) || item.repair_type_name}
            </Text>
          </View>
        )}
        {(!!item.valid_from || !!item.valid_until) && (
          <View style={styles.metaItem}>
            <MaterialCommunityIcons
              name="calendar-range"
              size={14}
              color={TEXT_MUTED}
            />
            <Text style={styles.metaText}>
              {item.valid_from} → {item.valid_until}
            </Text>
          </View>
        )}
        <View style={styles.metaItem}>
          <MaterialCommunityIcons
            name="account-multiple-outline"
            size={14}
            color={TEXT_MUTED}
          />
          <Text style={styles.metaText}>
            {item.max_bookings
              ? t('partnerDashboard.promotions.maxBookings', { count: item.max_bookings })
              : t('partnerDashboard.promotions.maxUnlimited')}
          </Text>
        </View>
      </View>

      <View style={styles.actionsRow}>
        <Button
          onPress={() => handleDelete(item.id)}
          icon="delete-outline"
          textColor={theme.colors.error}
          compact
          style={styles.deleteButton}
        >
          {t('partnerDashboard.promotions.deleteButton')}
        </Button>
      </View>
    </FloatingCard>
  );

  return (
    <ScreenBackground safeArea={false}>
      <PartnerAppHeader
        title={t('drawer.partner.promotions')}
        backLabel={t('navigation.backToDashboard')}
        onBack={handleBack}
        mode="nested"
      />
      <View style={styles.container}>
        <Button
          mode="contained"
          icon="plus"
          onPress={() => navigation.navigate('CreatePromotion')}
          style={styles.createButton}
          contentStyle={styles.createButtonContent}
          buttonColor={PRIMARY}
          textColor="#fff"
        >
          {t('partnerDashboard.promotions.createButton')}
        </Button>

        {loading ? (
          <ActivityIndicator
            animating={true}
            size="large"
            color="#fff"
            style={styles.loading}
          />
        ) : (
          <FlatList
            data={offers}
            keyExtractor={(item) =>
              item.id?.toString() ?? Math.random().toString()
            }
            renderItem={renderOffer}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              <EmptyStateCard
                icon="tag-multiple-outline"
                title={t('partnerDashboard.promotions.emptyTitle')}
                subtitle={t('partnerDashboard.promotions.emptySubtitle')}
              />
            }
          />
        )}
      </View>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 12,
    backgroundColor: 'transparent',
  },
  createButton: {
    borderRadius: 12,
    marginBottom: 14,
    alignSelf: 'stretch',
  },
  createButtonContent: {
    height: 46,
  },
  loading: {
    marginTop: 24,
  },
  listContent: {
    paddingBottom: 20,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  cardTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
    color: PRIMARY_DARK,
    marginRight: 10,
  },
  priceTag: {
    backgroundColor: 'rgba(15,76,129,0.14)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  priceTagText: {
    color: PRIMARY,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  cardDescription: {
    fontSize: 13,
    color: TEXT_DARK,
    lineHeight: 18,
    marginBottom: 8,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 4,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 14,
    marginTop: 2,
  },
  metaText: {
    fontSize: 12,
    color: TEXT_MUTED,
    marginLeft: 4,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 8,
  },
  deleteButton: {
    borderRadius: 10,
  },
});
