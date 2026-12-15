/**
 * Android Google Maps cluster: Marker `image` PNG (white V disc + count).
 * Custom View children blank/clip here — do not port the iOS V+badge View.
 */

import React, { memo } from 'react';
import { Marker } from 'react-native-maps';

import { resolveAndroidClusterBubbleImage } from './androidClusterBubbleImages.generated';

/** Google Maps ignores JS size — use 48×48 clusters-android-sm bitmaps. */
function clusterImage(count) {
  return resolveAndroidClusterBubbleImage(count);
}

function DiscoveryClusterMarker({ cluster, onPress }) {
  if (!cluster || !Number.isFinite(cluster.latitude) || !Number.isFinite(cluster.longitude)) {
    return null;
  }
  const count = Number(cluster.count) || 0;
  const label = count > 999 ? '999+' : String(count);

  return (
    <Marker
      coordinate={{ latitude: cluster.latitude, longitude: cluster.longitude }}
      image={clusterImage(count)}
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
    />
  );
}

export default memo(DiscoveryClusterMarker);
