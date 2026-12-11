/**
 * Lightweight cluster bubble (no Image child — MapKit crashes when many
 * custom Marker bitmaps remount during pinch). Brand blues + count only.
 * Zoom in → colorful category PNG pins replace these.
 */

import React, { memo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Marker } from 'react-native-maps';

import { COLORS } from '../../styles/colors';

function DiscoveryClusterMarker({ cluster, onPress }) {
  if (!cluster || !Number.isFinite(cluster.latitude) || !Number.isFinite(cluster.longitude)) {
    return null;
  }
  const label = cluster.count > 999 ? '999+' : String(cluster.count);
  const size = cluster.count >= 100 ? 48 : cluster.count >= 20 ? 42 : 38;

  return (
    <Marker
      coordinate={{ latitude: cluster.latitude, longitude: cluster.longitude }}
      anchor={{ x: 0.5, y: 0.5 }}
      zIndex={6}
      tracksViewChanges={false}
      tappable
      onPress={(event) => {
        event?.stopPropagation?.();
        onPress?.(cluster);
      }}
    >
      <View
        collapsable={false}
        style={[
          styles.bubble,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
          },
        ]}
      >
        <Text style={styles.vMark}>V</Text>
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  bubble: {
    backgroundColor: COLORS.primary,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 1,
  },
  vMark: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: '900',
    lineHeight: 12,
    marginBottom: -1,
  },
  label: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    lineHeight: 13,
  },
});

export default memo(DiscoveryClusterMarker);