/**
 * Android “you are here” — Marker image from 36×36 android-sm asset.
 * (Google Maps ignores JS width/height on Marker.image.)
 */

import React, { memo } from 'react';
import { Marker } from 'react-native-maps';

const USER_LOCATION_PNG = require('../../assets/map-pins/android-sm/user_location.png');

function UserLocationMarker({
  latitude,
  longitude,
  title,
  description,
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
      image={USER_LOCATION_PNG}
      anchor={{ x: 0.5, y: 0.5 }}
    />
  );
}

export default memo(UserLocationMarker);
