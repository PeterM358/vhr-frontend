/**
 * Count bubble for discovery map clusters (Europe / country zoom).
 * Few of these mount at once — safe as a custom Marker child.
 */

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Marker } from 'react-native-maps';

export default function DiscoveryClusterMarker({ cluster, onPress }) {
  if (!cluster || !Number.isFinite(cluster.latitude) || !Number.isFinite(cluster.longitude)) {
    return null;
  }
  const label = cluster.count > 999 ? '999+' : String(cluster.count);
  const size = cluster.count >= 100 ? 44 : cluster.count >= 20 ? 40 : 36;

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
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  bubble: {
    backgroundColor: '#0f766e',
    borderWidth: 2,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
});
