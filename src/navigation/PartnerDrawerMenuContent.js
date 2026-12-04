/**
 * Shared partner hamburger menu body — used by ShopDrawer and the global overlay.
 * Selecting an item navigates; the host is responsible for closing the menu first.
 */

import React, { useCallback, useContext, useState } from 'react';
import { View, Platform, ScrollView } from 'react-native';
import { DrawerContentScrollView, DrawerItem } from '@react-navigation/drawer';
import { Text } from 'react-native-paper';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { AuthContext } from '../context/AuthManager';
import { logout } from '../api/auth';
import { getMyShopProfiles } from '../api/profiles';
import { navigateToShopDashboard, resetFromShopDrawer, resetShopDrawerRepairs } from './drawerNavigation';
import {
  navigateToPartnerClients,
  navigateToPartnerInvoicing,
  navigateToPartnerPromotions,
  navigateToPartnerServiceCenters,
  navigateToPartnerServices,
  navigateToPartnerSwitchCenter,
  navigateToPartnerWarehouse,
  navigateToPartnerAnalytics,
  navigateToPartnerWorkforce,
  navigateToPartnerDocumentImports,
  navigateToPartnerComplaints,
  navigateToPartnerPurchaseOrders,
  navigateToPartnerNetworkOrganization,
  navigateToPartnerUpgrade,
  navigateToOrgHome,
  navigateToProfile,
} from './webNavigation';
import { readOrganizationMemberships } from '../utils/orgWorkspace';
import { openPartnerCenter } from '../utils/partnerSetupGate';
import {
  canAccessPartnerRoute,
  readShopMemberships,
  shopMembershipFor,
} from '../utils/shopErpAccess';
import { STORAGE_KEYS } from '../constants/storageKeys';
import {
  DrawerMenuIcon,
  DrawerVeversalLogoFooter,
  drawerGlassStyles,
  drawerMenuItemProps,
} from './DrawerBranding';
import CompactLanguageSelector from '../components/common/CompactLanguageSelector';
import { useTranslation } from '../i18n';

export default function PartnerDrawerMenuContent({
  navigation,
  onClose,
  drawerProps = null,
}) {
  const { t } = useTranslation();
  const { setAuthToken, setIsAuthenticated, setUserEmailOrPhone } = useContext(AuthContext);
  const [shopProfile, setShopProfile] = useState(null);
  const [shopProfileCount, setShopProfileCount] = useState(0);
  const [membership, setMembership] = useState(null);
  const [hasOrganizations, setHasOrganizations] = useState(false);

  const loadErpContext = useCallback(async () => {
    try {
      const [shopId, memberships, profiles] = await Promise.all([
        AsyncStorage.getItem(STORAGE_KEYS.CURRENT_SHOP_ID),
        readShopMemberships(),
        getMyShopProfiles(),
      ]);
      const list = Array.isArray(profiles) ? profiles : [];
      const profile =
        list.find((row) => String(row.id) === String(shopId)) || list[0] || null;
      setShopProfile(profile);
      setShopProfileCount(list.length);
      setMembership(shopMembershipFor(memberships, profile?.id ?? shopId));
      const orgRows = await readOrganizationMemberships();
      setHasOrganizations(Array.isArray(orgRows) && orgRows.length > 0);
    } catch {
      setShopProfile(null);
      setShopProfileCount(0);
      setMembership(null);
      setHasOrganizations(false);
    }
  }, []);

  // Overlay is outside a focused route — always use mount/refresh effect (not useFocusEffect).
  React.useEffect(() => {
    loadErpContext();
  }, [loadErpContext, navigation]);

  const handleLogout = async () => {
    onClose?.();
    await logout(navigation, setAuthToken, setIsAuthenticated, setUserEmailOrPhone);
  };

  const runAndClose = (action) => {
    onClose?.();
    action?.();
  };

  const openStackRoute = (webNav, routeName) => {
    runAndClose(() => {
      if (Platform.OS === 'web') {
        webNav(navigation);
        return;
      }
      resetFromShopDrawer(navigation, routeName);
    });
  };

  const itemProps = drawerMenuItemProps;
  const erpContext = { profile: shopProfile, membership };
  const showWarehouse = canAccessPartnerRoute('ShopWarehouse', erpContext);
  const showInvoicing = canAccessPartnerRoute('ShopInvoicing', erpContext);
  const showAnalytics = canAccessPartnerRoute('ShopAnalytics', erpContext);
  const showWorkforce = canAccessPartnerRoute('ShopWorkforce', erpContext);
  const showDocumentImports = canAccessPartnerRoute('ShopDocumentImports', erpContext);
  const showComplaints = canAccessPartnerRoute('ShopComplaints', erpContext);
  const showPurchaseOrders = canAccessPartnerRoute('ShopPurchaseOrders', erpContext);
  const showBusinessNetwork = canAccessPartnerRoute('NetworkOrganization', erpContext);

  const body = (
    <>
      <View style={drawerGlassStyles.menuContainer}>
        <Text style={drawerGlassStyles.drawerTitle}>{t('drawer.partner.title')}</Text>

        <DrawerItem
          label={t('common.home')}
          onPress={() =>
            runAndClose(() => {
              navigateToShopDashboard(navigation);
            })
          }
          icon={({ color, size }) => <DrawerMenuIcon name="home-outline" color={color} size={size} />}
          {...itemProps}
        />

        <DrawerItem
          label={t('drawer.partner.centerDetails')}
          onPress={() =>
            runAndClose(() => {
              openPartnerCenter(navigation, shopProfile);
            })
          }
          icon={({ color, size }) => <DrawerMenuIcon name="store-outline" color={color} size={size} />}
          {...itemProps}
        />

        <DrawerItem
          label={t('drawer.partner.myAccount')}
          onPress={() =>
            runAndClose(() => {
              navigateToProfile(navigation);
            })
          }
          icon={({ color, size }) => (
            <DrawerMenuIcon name="account-circle-outline" color={color} size={size} />
          )}
          {...itemProps}
        />

        <DrawerItem
          label={t('drawer.partner.repairs')}
          onPress={() => runAndClose(() => resetShopDrawerRepairs(navigation))}
          icon={({ color, size }) => <DrawerMenuIcon name="car-wrench" color={color} size={size} />}
          {...itemProps}
        />

        <DrawerItem
          label={t('drawer.partner.clients')}
          onPress={() =>
            runAndClose(() => {
              if (Platform.OS === 'web') {
                navigateToPartnerClients(navigation);
              } else {
                resetFromShopDrawer(navigation, 'AuthorizedClients');
              }
            })
          }
          icon={({ color, size }) => (
            <DrawerMenuIcon name="account-group-outline" color={color} size={size} />
          )}
          {...itemProps}
        />

        {showComplaints ? (
          <DrawerItem
            label={t('drawer.partner.complaints')}
            onPress={() => openStackRoute(navigateToPartnerComplaints, 'ShopComplaints')}
            icon={({ color, size }) => (
              <DrawerMenuIcon name="alert-circle-outline" color={color} size={size} />
            )}
            {...itemProps}
          />
        ) : null}

        <DrawerItem
          label={t('drawer.partner.priceList')}
          onPress={() =>
            runAndClose(() => {
              if (Platform.OS === 'web') {
                navigateToPartnerServices(navigation);
              } else {
                resetFromShopDrawer(navigation, 'ShopServiceMenu');
              }
            })
          }
          icon={({ color, size }) => (
            <DrawerMenuIcon name="clipboard-list-outline" color={color} size={size} />
          )}
          {...itemProps}
        />

        <DrawerItem
          label={t('drawer.partner.promotions')}
          onPress={() =>
            runAndClose(() => {
              if (Platform.OS === 'web') {
                navigateToPartnerPromotions(navigation);
              } else {
                resetFromShopDrawer(navigation, 'ShopPromotions');
              }
            })
          }
          icon={({ color, size }) => <DrawerMenuIcon name="tag-outline" color={color} size={size} />}
          {...itemProps}
        />

        <DrawerItem
          label={t('drawer.partner.billing')}
          onPress={() => openStackRoute(navigateToPartnerUpgrade, 'ShopSubscriptionUpgrade')}
          icon={({ color, size }) => (
            <DrawerMenuIcon name="credit-card-outline" color={color} size={size} />
          )}
          {...itemProps}
        />

        {showInvoicing ? (
          <DrawerItem
            label={t('drawer.partner.invoicing')}
            onPress={() => openStackRoute(navigateToPartnerInvoicing, 'ShopInvoicing')}
            icon={({ color, size }) => (
              <DrawerMenuIcon name="file-document-outline" color={color} size={size} />
            )}
            {...itemProps}
          />
        ) : null}

        {showWarehouse ? (
          <DrawerItem
            label={t('drawer.partner.warehouse')}
            onPress={() => openStackRoute(navigateToPartnerWarehouse, 'ShopWarehouse')}
            icon={({ color, size }) => <DrawerMenuIcon name="warehouse" color={color} size={size} />}
            {...itemProps}
          />
        ) : null}

        {showAnalytics ? (
          <DrawerItem
            label={t('drawer.partner.analytics')}
            onPress={() => openStackRoute(navigateToPartnerAnalytics, 'ShopAnalytics')}
            icon={({ color, size }) => <DrawerMenuIcon name="chart-line" color={color} size={size} />}
            {...itemProps}
          />
        ) : null}

        {showWorkforce ? (
          <DrawerItem
            label={t('drawer.partner.workforce')}
            onPress={() => openStackRoute(navigateToPartnerWorkforce, 'ShopWorkforce')}
            icon={({ color, size }) => <DrawerMenuIcon name="account-hard-hat" color={color} size={size} />}
            {...itemProps}
          />
        ) : null}

        {showDocumentImports ? (
          <DrawerItem
            label={t('drawer.partner.documentImports')}
            onPress={() => openStackRoute(navigateToPartnerDocumentImports, 'ShopDocumentImports')}
            icon={({ color, size }) => <DrawerMenuIcon name="file-upload-outline" color={color} size={size} />}
            {...itemProps}
          />
        ) : null}

        {showPurchaseOrders ? (
          <DrawerItem
            label={t('drawer.partner.purchaseOrders')}
            onPress={() => openStackRoute(navigateToPartnerPurchaseOrders, 'ShopPurchaseOrders')}
            icon={({ color, size }) => <DrawerMenuIcon name="cart-outline" color={color} size={size} />}
            {...itemProps}
          />
        ) : null}

        <DrawerItem
          label={t('drawer.partner.explore')}
          onPress={() =>
            runAndClose(() => {
              navigateToPartnerServiceCenters(navigation);
            })
          }
          icon={({ color, size }) => <DrawerMenuIcon name="map-search-outline" color={color} size={size} />}
          {...itemProps}
        />

        {showBusinessNetwork ? (
          <DrawerItem
            label={t('drawer.partner.businessNetwork')}
            onPress={() => openStackRoute(navigateToPartnerNetworkOrganization, 'NetworkOrganization')}
            icon={({ color, size }) => <DrawerMenuIcon name="domain" color={color} size={size} />}
            {...itemProps}
          />
        ) : null}

        {hasOrganizations ? (
          <DrawerItem
            label={t('drawer.partner.organizationWorkspace', null, 'Organization workspace')}
            onPress={() => openStackRoute(navigateToOrgHome, 'OrgHome')}
            icon={({ color, size }) => <DrawerMenuIcon name="office-building-outline" color={color} size={size} />}
            {...itemProps}
          />
        ) : null}

        {shopProfileCount > 1 ? (
          <DrawerItem
            label={t('drawer.partner.switchCenter')}
            onPress={() =>
              runAndClose(() => {
                if (Platform.OS === 'web') {
                  navigateToPartnerSwitchCenter(navigation);
                } else {
                  resetFromShopDrawer(navigation, 'ChooseShop');
                }
              })
            }
            icon={({ color, size }) => <DrawerMenuIcon name="swap-horizontal" color={color} size={size} />}
            {...itemProps}
          />
        ) : null}

        <View style={drawerGlassStyles.languageSection}>
          <Text style={drawerGlassStyles.languageLabel}>{t('language.label')}</Text>
          <CompactLanguageSelector variant="dark" compact presentation="modal" showFullLabel />
        </View>

        <View style={drawerGlassStyles.divider} />

        <DrawerItem
          label={t('common.logout')}
          onPress={handleLogout}
          icon={({ color, size }) => <DrawerMenuIcon name="logout" color={color} size={size} />}
          {...itemProps}
        />
      </View>

      <DrawerVeversalLogoFooter />
    </>
  );

  if (drawerProps) {
    return (
      <DrawerContentScrollView
        {...drawerProps}
        style={drawerGlassStyles.scrollView}
        contentContainerStyle={drawerGlassStyles.container}
      >
        {body}
      </DrawerContentScrollView>
    );
  }

  return (
    <ScrollView
      style={drawerGlassStyles.scrollView}
      contentContainerStyle={drawerGlassStyles.container}
      keyboardShouldPersistTaps="handled"
    >
      {body}
    </ScrollView>
  );
}
