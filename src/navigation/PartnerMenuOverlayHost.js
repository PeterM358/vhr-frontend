/**
 * Global partner sandwich overlay for screens outside ShopDrawer
 * (Complaints, Payments, Warehouse, public preview, …).
 * Toggles in place — never navigates until a menu item is selected.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import PartnerDrawerMenuContent from './PartnerDrawerMenuContent';
import { registerPartnerMenuOverlayHandlers } from './partnerMenuOverlayBridge';
import { DRAWER_GLASS } from './DrawerBranding';

const PANEL_WIDTH = 300;

export default function PartnerMenuOverlayHost({ navigationRef }) {
  const [visible, setVisible] = useState(false);
  const insets = useSafeAreaInsets();

  const close = useCallback(() => setVisible(false), []);
  const toggle = useCallback(() => setVisible((v) => !v), []);

  useEffect(() => {
    registerPartnerMenuOverlayHandlers({ toggle, close });
    return () => registerPartnerMenuOverlayHandlers({});
  }, [toggle, close]);

  const navigation = {
    navigate: (...args) => navigationRef?.current?.navigate?.(...args),
    dispatch: (...args) => navigationRef?.current?.dispatch?.(...args),
    getParent: () => navigationRef?.current,
    getRootState: () => navigationRef?.current?.getRootState?.(),
    canGoBack: () => navigationRef?.current?.canGoBack?.(),
    goBack: () => navigationRef?.current?.goBack?.(),
    isReady: () => navigationRef?.current?.isReady?.(),
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={close}
      statusBarTranslucent
    >
      <View style={styles.root}>
        <Pressable
          style={styles.backdrop}
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Close menu"
        />
        <View
          style={[
            styles.panel,
            {
              paddingTop: Math.max(insets.top, 12),
              paddingBottom: Math.max(insets.bottom, 12),
              width: PANEL_WIDTH,
              maxWidth: Platform.OS === 'web' ? 320 : '86%',
            },
          ]}
        >
          <PartnerDrawerMenuContent navigation={navigation} onClose={close} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: 'row',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  panel: {
    height: '100%',
    backgroundColor: DRAWER_GLASS.backgroundColor,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: DRAWER_GLASS.borderColor,
    zIndex: 2,
    ...Platform.select({
      web: {
        backdropFilter: 'blur(18px)',
        WebkitBackdropFilter: 'blur(18px)',
      },
      default: {},
    }),
  },
});
