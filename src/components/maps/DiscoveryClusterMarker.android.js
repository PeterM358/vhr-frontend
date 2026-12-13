/**
 * Android Google Maps cluster: Marker `image` PNG (white V disc + count).
 * Custom View children blank/clip here — do not port the iOS V+badge View.
 */

import React, { memo } from 'react';
import { Image } from 'react-native';
import { Marker } from 'react-native-maps';

import { resolveAndroidClusterBubbleImage } from './androidClusterBubbleImages.generated';

/** Large enough to read the count next to 28dp category pins; under blob range. */
const ANDROID_CLUSTER_DP = 56;

function clusterImage(count) {
  const moduleId = resolveAndroidClusterBubbleImage(count);
  const resolved = Image.resolveAssetSource(moduleId);
  if (!resolved?.uri) return moduleId;
  return {
    uri: resolved.uri,
    width: ANDROID_CLUSTER_DP,
    height: ANDROID_CLUSTER_DP,
    scale: resolved.scale || 1,
  };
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
