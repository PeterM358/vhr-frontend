/**
 * “You are here” marker — same blue halo disc on iOS and Android.
 * Uses Marker `image` on Android (custom View children often blank on Google Maps).
 * iOS uses an Image child with explicit dp so MapKit paints at a readable size.
 */
import React, { memo } from 'react';
import { Image, Platform, StyleSheet } from 'react-native';
import { Marker } from 'react-native-maps';

const USER_LOCATION_PNG = require('../../assets/map-pins/user_location.png');
const SIZE_DP = Platform.OS === 'ios' ? 44 : 40;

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
}) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  const coord = { latitude: lat, longitude: lon };
  const shared = {
    coordinate: coord,
    title,
    description,
    zIndex: 999,
    tappable: true,
    identifier: 'user-location',
    tracksViewChanges: false,
  };

  if (Platform.OS === 'android') {
    return (
      <Marker
        {...shared}
        image={USER_LOCATION_IMAGE}
        anchor={{ x: 0.5, y: 0.5 }}
      />
    );
  }

  return (
    <Marker
      {...shared}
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
