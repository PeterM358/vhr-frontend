/**
 * iOS MapKit cluster: white disc + Veversal V + count badge (View child).
 * Do not change this when tuning Android — Google Maps cannot paint this View.
 */

import React, { memo } from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { Marker } from 'react-native-maps';

import { COLORS } from '../../styles/colors';

const LOGO = require('../../assets/icons/icon.png');

function DiscoveryClusterMarker({ cluster, onPress }) {
  if (!cluster || !Number.isFinite(cluster.latitude) || !Number.isFinite(cluster.longitude)) {
    return null;
  }
  const label = cluster.count > 999 ? '999+' : String(cluster.count);
  const base = 48;
  const outer = cluster.count >= 100 ? base + 10 : cluster.count >= 20 ? base + 6 : base;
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
      identifier={String(cluster.id || `cluster-${cluster.latitude},${cluster.longitude}`)}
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
    shadowOpacity: 0.22,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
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
