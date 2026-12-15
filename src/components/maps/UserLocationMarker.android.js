/**
 * Android “you are here” — Marker image, always mounted above shop pins.
 */

import React, { memo } from 'react';
import { Image } from 'react-native';
import { Marker } from 'react-native-maps';

const USER_LOCATION_PNG = require('../../assets/map-pins/user_location.png');
const SIZE_DP = 52;

const USER_LOCATION_IMAGE = (() => {
  const resolved = Image.resolveAssetSource(USER_LOCATION_PNG);
  if (!resolved?.uri) return USER_LOCATION_PNG;
  return {
    uri: resolved.uri,
    width: SIZE_DP,
    height: SIZE_DP,
    scale: resolved.scale || 1,
  };
})();

function UserLocationMarker({
  latitude,
  longitude,
  title,
  description,
  // iOS-only chip; kept so the shared call site stays identical.
  badgeLabel: _badgeLabel,
  paintNonce: _paintNonce,
}) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  return (
    <Marker
      coordinate={{ latitude: lat, longitude: lon }}
      title={title}
      description={description}
      zIndex={100000}
      tappable
      identifier="user-location"
      tracksViewChanges={false}
      image={USER_LOCATION_IMAGE}
      anchor={{ x: 0.5, y: 0.5 }}
    />
  );
}

export default memo(UserLocationMarker);
