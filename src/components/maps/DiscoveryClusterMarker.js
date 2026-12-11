/**
 * Veversal-branded cluster for discovery (Europe / country zoom).
 * Zoom in further → grid dissolves into colorful category PNG pins.
 */

import React from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { Marker } from 'react-native-maps';

import { COLORS } from '../../styles/colors';

const LOGO = require('../../assets/icons/icon.png');

export default function DiscoveryClusterMarker({ cluster, onPress }) {
  if (!cluster || !Number.isFinite(cluster.latitude) || !Number.isFinite(cluster.longitude)) {
    return null;
  }
  const label = cluster.count > 999 ? '999+' : String(cluster.count);
  const outer = cluster.count >= 100 ? 52 : cluster.count >= 20 ? 46 : 42;
  const logo = Math.round(outer * 0.62);

  return (
    <Marker
      coordinate={{ latitude: cluster.latitude, longitude: cluster.longitude }}
      anchor={{ x: 0.5, y: 0.5 }}
      zIndex={6}
      tracksViewChanges={false}
      onPress={(event) => {
        event?.stopPropagation?.();
        onPress?.(cluster);
      }}
    >
      <View collapsable={false} style={[styles.wrap, { width: outer + 10, height: outer + 6 }]}>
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
    // Soft lift without multi-layer AI glow spam.
    shadowColor: '#0F172A',
    shadowOpacity: 0.22,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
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
    fontWeight: '800',
    letterSpacing: -0.2,
  },
});
