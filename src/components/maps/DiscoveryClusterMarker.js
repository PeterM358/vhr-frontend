/**
 * Veversal cluster as a PNG `image` Marker (no custom children).
 * Custom Marker views remounting during zoom crash MapKit; image markers are stable.
 * Count is in `title` (callout / accessibility). Zoom in → colorful category pins.
 */

import React, { memo } from 'react';
import { Marker } from 'react-native-maps';

import { resolveClusterMapPinImage } from './androidMapPinImages';

function DiscoveryClusterMarker({ cluster, onPress }) {
  if (!cluster || !Number.isFinite(cluster.latitude) || !Number.isFinite(cluster.longitude)) {
    return null;
  }
  const label = cluster.count > 999 ? '999+' : String(cluster.count);

  return (
    <Marker
      coordinate={{ latitude: cluster.latitude, longitude: cluster.longitude }}
      anchor={{ x: 0.5, y: 0.5 }}
      zIndex={6}
      tracksViewChanges={false}
      tappable
      image={resolveClusterMapPinImage()}
      title={label}
      description={`${label} services`}
      onPress={(event) => {
        event?.stopPropagation?.();
        onPress?.(cluster);
      }}
    />
  );
}

export default memo(DiscoveryClusterMarker);