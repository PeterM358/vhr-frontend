import React from 'react';
import { View, StyleSheet } from 'react-native';

import ShopPublicPagePreview from './ShopPublicPagePreview';

/**
 * Public preview shell for onboarding / profile.
 * Desktop preview already includes address + map link — no "coming soon" tabs.
 */
export default function ShopPublicPreviewTabs(props) {
  return (
    <View style={styles.wrap}>
      <ShopPublicPagePreview {...props} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 10,
  },
});
