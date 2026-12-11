/**
 * Industry-style cluster bubble: logo + visible count (Map UI Patterns / Google).
 * Size grows slightly with count. Custom children OK for ≤~72 clusters; shop pins
 * stay PNG `image` Markers (Android density + MapKit remount safety).
 */

import React, { memo } from 'react';
import { View, Text, Image, StyleSheet, Platform } from 'react-native';
import { Marker } from 'react-native-maps';

import { COLORS } from '../../styles/colors';

const LOGO = require('../../assets/icons/icon.png');

function DiscoveryClusterMarker({ cluster, onPress }) {
  if (!cluster || !Number.isFinite(cluster.latitude) || !Number.isFinite(cluster.longitude)) {
    return null;
  }
  const label = cluster.count > 999 ? '999+' : String(cluster.count);
  // Touch target ≥44pt; bigger bubbles for denser clusters (Airbnb / Google pattern).
  const base = Platform.OS === 'android' ? 48 : 56;
  const outer = cluster.count >= 100 ? base + 14 : cluster.count >= 20 ? base + 8 : base;
  const logo = Math.round(outer * 0.58);

  return (
    <Marker
      coordinate={{ latitude: cluster.latitude, longitude: cluster.longitude }}
      anchor={{ x: 0.5, y: 0.5 }}
      zIndex={6}
      tracksViewChanges={false}
      tappable
      title={label}
      description={`${label} services`}
      onPress={(event) => {
        event?.stopPropagation?.();
        onPress?.(cluster);
      }}
    >
      <View collapsable={false} style={[styles.wrap, { width: outer + 12, height: outer + 8 }]}>
        <View
          style={[
            styles.disc,
            {
              width: outer,
              height: outer,
              borderRadius: outer / 2,
            },
          ]}
        >
          <Image source={LOGO} style={{ width: logo, height: logo }} resizeMode="contain" />
        </View>
        <View style={styles.badge}>
          <Text style={styles.badgeText} numberOfLines={1}>
            {label}
          </Text>
        </View>
      </View>
    </Marker>
  );
}

export default memo(DiscoveryClusterMarker);

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  disc: {
    backgroundColor: '#FFFFFF',
    borderWidth: 2.5,
    borderColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0F172A',
    shadowOpacity: Platform.OS === 'ios' ? 0.22 : 0,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: Platform.OS === 'android' ? 3 : 0,
  },
  badge: {
    position: 'absolute',
    right: 0,
    top: 0,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 5,
    borderRadius: 11,
    backgroundColor: COLORS.accent,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
});
