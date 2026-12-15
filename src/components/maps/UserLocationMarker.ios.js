/**
 * iOS approx / fallback “you are here” (IP or Sofia seed).
 * Real GPS uses MapKit showsUserLocation instead — custom Image often blanks.
 */

import React, { memo, useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Marker } from 'react-native-maps';

const USER_LOCATION_PNG = require('../../assets/map-pins/user_location.png');
const SIZE_DP = 48;

function UserLocationMarker({
  latitude,
  longitude,
  title,
  description,
}) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  const [tracksViewChanges, setTracksViewChanges] = useState(true);

  useEffect(() => {
    setTracksViewChanges(true);
    const timer = setTimeout(() => setTracksViewChanges(false), 800);
    return () => clearTimeout(timer);
  }, [lat, lon]);

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  return (
    <Marker
      coordinate={{ latitude: lat, longitude: lon }}
      title={title}
      description={description}
      zIndex={9999}
      tappable
      identifier="user-location"
      tracksViewChanges={tracksViewChanges}
      anchor={{ x: 0.5, y: 0.5 }}
    >
      <View collapsable={false} style={styles.wrap}>
        <Image
          source={USER_LOCATION_PNG}
          style={styles.pin}
          resizeMode="contain"
        />
      </View>
    </Marker>
  );
}

export default memo(UserLocationMarker);

const styles = StyleSheet.create({
  wrap: {
    width: SIZE_DP,
    height: SIZE_DP,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pin: {
    width: SIZE_DP,
    height: SIZE_DP,
  },
});
