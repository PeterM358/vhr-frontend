/**
 * iOS MapKit “you are here” — Image child (same pattern as category pins).
 * Marker `image` often paints blank on MapKit; do not share Android PNG image path.
 */

import React, { memo } from 'react';
import { Image, StyleSheet } from 'react-native';
import { Marker } from 'react-native-maps';

const USER_LOCATION_PNG = require('../../assets/map-pins/user_location.png');
const SIZE_DP = 44;

function UserLocationMarker({
  latitude,
  longitude,
  title,
  description,
}) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  return (
    <Marker
      coordinate={{ latitude: lat, longitude: lon }}
      title={title}
      description={description}
      zIndex={999}
      tappable
      identifier="user-location"
      tracksViewChanges={false}
      anchor={{ x: 0.5, y: 0.5 }}
    >
      <Image
        source={USER_LOCATION_PNG}
        style={styles.pin}
        resizeMode="contain"
      />
    </Marker>
  );
}

export default memo(UserLocationMarker);

const styles = StyleSheet.create({
  pin: {
    width: SIZE_DP,
    height: SIZE_DP,
  },
});
