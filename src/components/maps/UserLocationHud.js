/**
 * Screen-space you-are-here: chip + blue DOT.
 * Does not use MapKit Marker / showsUserLocation — those vanish under pin soup
 * or stay blank when GPS is only approximate (IP / Sofia fallback).
 */

import React, { memo, useMemo } from 'react';
import { Dimensions, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '../../styles/colors';

function resolveLayout(layout) {
  const width = Number(layout?.width);
  const height = Number(layout?.height);
  if (Number.isFinite(width) && Number.isFinite(height) && width >= 8 && height >= 8) {
    return { width, height };
  }
  const win = Dimensions.get('window');
  return { width: win.width, height: win.height };
}

/**
 * Project lat/lon into the map view box for the current camera region.
 * @returns {{ left: number, top: number } | null}
 */
export function projectLatLonToMapPoint(lat, lon, region, layout, padding = {}) {
  const latitude = Number(lat);
  const longitude = Number(lon);
  const width = Number(layout?.width);
  const height = Number(layout?.height);
  const latDelta = Number(region?.latitudeDelta);
  const lonDelta = Number(region?.longitudeDelta);
  const centerLat = Number(region?.latitude);
  const centerLon = Number(region?.longitude);
  const padTop = Number(padding.top) || 0;
  const padRight = Number(padding.right) || 0;
  const padBottom = Number(padding.bottom) || 0;
  const padLeft = Number(padding.left) || 0;
  if (
    !Number.isFinite(latitude)
    || !Number.isFinite(longitude)
    || !Number.isFinite(width)
    || !Number.isFinite(height)
    || width < 8
    || height < 8
  ) {
    return null;
  }

  const contentW = Math.max(8, width - padLeft - padRight);
  const contentH = Math.max(8, height - padTop - padBottom);
  const centerFallback = {
    left: padLeft + contentW / 2,
    top: padTop + contentH / 2,
  };

  if (
    !Number.isFinite(latDelta)
    || !Number.isFinite(lonDelta)
    || latDelta <= 0
    || lonDelta <= 0
    || !Number.isFinite(centerLat)
    || !Number.isFinite(centerLon)
  ) {
    return centerFallback;
  }

  const x = padLeft + ((longitude - centerLon) / lonDelta + 0.5) * contentW;
  const y = padTop + ((centerLat - latitude) / latDelta + 0.5) * contentH;
  if (x < -80 || y < -80 || x > width + 80 || y > height + 80) {
    return centerFallback;
  }
  return { left: x, top: y };
}

function UserLocationHud({
  latitude,
  longitude,
  region,
  layout,
  label,
  mapPadding = null,
}) {
  const safeLayout = useMemo(() => resolveLayout(layout), [layout]);
  const point = useMemo(
    () => projectLatLonToMapPoint(latitude, longitude, region, safeLayout, mapPadding),
    [latitude, longitude, region, safeLayout, mapPadding]
  );

  if (!point || !label) return null;

  return (
    <View pointerEvents="none" style={styles.layer}>
      <View
        collapsable={false}
        testID="discovery-you-are-here"
        accessibilityLabel="discovery-you-are-here"
        style={[
          styles.stack,
          {
            left: point.left - 60,
            top: point.top - 56,
          },
        ]}
      >
        <View style={styles.chip}>
          <Text style={styles.chipText} numberOfLines={1}>
            {label}
          </Text>
        </View>
        <View style={styles.stem} />
        <View style={styles.dot} testID="discovery-you-are-here-dot" />
      </View>
    </View>
  );
}

export default memo(UserLocationHud);

const styles = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 50,
    elevation: 50,
  },
  stack: {
    position: 'absolute',
    width: 120,
    alignItems: 'center',
  },
  chip: {
    minWidth: 108,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    shadowColor: '#0F172A',
    shadowOpacity: 0.45,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 12,
  },
  chipText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
  },
  stem: {
    width: 3,
    height: 10,
    backgroundColor: COLORS.primary,
  },
  dot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#2563EB',
    borderWidth: 3.5,
    borderColor: '#FFFFFF',
    shadowColor: '#0F172A',
    shadowOpacity: 0.4,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 12,
  },
});
