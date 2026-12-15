/**
 * iOS “you are here” MapKit Marker (dot only).
 * Label chip is UserLocationHud — MapKit blanks custom Markers under dense pins.
 */

import React, { memo, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Marker } from 'react-native-maps';

const SIZE = 72;

function UserLocationMarker({
  latitude,
  longitude,
  title,
  description,
  /** Bump after zoom/pan/locate so MapKit repaints this above remounted shop pins. */
  paintNonce = 0,
}) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  const [tracksViewChanges, setTracksViewChanges] = useState(true);

  useEffect(() => {
    setTracksViewChanges(true);
    // Dense pin remounts blank custom Views unless we keep tracking briefly.
    const timer = setTimeout(() => setTracksViewChanges(false), 1800);
    return () => clearTimeout(timer);
  }, [lat, lon, paintNonce]);

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  // Dot only — the “Ти си тук” chip lives in UserLocationHud (screen overlay).
  return (
    <Marker
      key={`user-loc-${lat.toFixed(5)}-${lon.toFixed(5)}-${paintNonce}`}
      coordinate={{ latitude: lat, longitude: lon }}
      title={title}
      description={description}
      zIndex={100000}
      tappable
      identifier="user-location"
      tracksViewChanges={tracksViewChanges}
      anchor={{ x: 0.5, y: 0.5 }}
      stopPropagation
    >
      <View collapsable={false} style={styles.dotWrap}>
        <View style={styles.halo} />
        <View style={styles.haloInner} />
        <View style={styles.ring}>
          <View style={styles.core} />
        </View>
      </View>
    </Marker>
  );
}

export default memo(UserLocationMarker);

const styles = StyleSheet.create({
  dotWrap: {
    width: SIZE,
    height: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  halo: {
    position: 'absolute',
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: 'rgba(37, 99, 235, 0.22)',
  },
  haloInner: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(59, 130, 246, 0.35)',
  },
  ring: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 3.5,
    borderColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0F172A',
    shadowOpacity: 0.4,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  core: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#2563EB',
  },
});
