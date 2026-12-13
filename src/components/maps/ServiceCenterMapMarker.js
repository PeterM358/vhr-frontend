/**
 * Discovery shop pin. Uses an Image child with explicit dp size so iOS MapKit
 * does not paint the raw 40px PNG tiny next to Apple POIs. Android stays at a
 * conservative dp to avoid historical release density blobs.
 * tracksViewChanges={false} + native AIRMap insert guard keep remounts safe.
 */

import React, { memo } from 'react';
import { Image, Platform, StyleSheet } from 'react-native';
import { Marker } from 'react-native-maps';

import {
  MAP_PIN_IMAGE_DP,
  resolveAndroidMapPinSource,
} from './androidMapPinImages';
import { resolveShopMapPinKey } from '../../utils/resolveShopMapPin';
import { shopMapCoordinate } from '../../utils/mapMarkerSpread';

/**
 * @param {object} props
 * @param {object} props.shop
 * @param {boolean} props.selected
 * @param {() => void} props.onPress
 */
function ServiceCenterMapMarker({ shop, selected, onPress, youLabel = 'You' }) {
  const coord = shopMapCoordinate(shop);
  const lat = coord?.latitude ?? null;
  const lon = coord?.longitude ?? null;
  const isMyShop = Boolean(shop?.isMyShop);

  if (lat == null || lon == null) return null;

  const size = selected ? MAP_PIN_IMAGE_DP + 6 : MAP_PIN_IMAGE_DP;
  const pinSource = resolveAndroidMapPinSource(shop, selected);
  const shared = {
    coordinate: { latitude: lat, longitude: lon },
    anchor: { x: 0.5, y: 0.5 },
    zIndex: isMyShop ? 20 : selected ? 12 : 8,
    tappable: true,
    onPress: (event) => {
      event?.stopPropagation?.();
      onPress?.(event);
    },
    title: isMyShop ? youLabel : undefined,
  };

  // Android: `image` prop paints reliably; custom children often blank/clip.
  // iOS: Image child with explicit dp (MapKit + tracksViewChanges false).
  if (Platform.OS === 'android') {
    return (
      <Marker
        {...shared}
        image={pinSource}
        tracksViewChanges={false}
      />
    );
  }

  return (
    <Marker
      {...shared}
      tracksViewChanges={Boolean(selected)}
    >
      <Image
        source={pinSource}
        style={[styles.pin, { width: size, height: size }]}
        resizeMode="contain"
      />
    </Marker>
  );
}

export default memo(ServiceCenterMapMarker);

export function buildServiceCenterMarkerKey(shop, selected = false) {
  const base = shop.list_id || `shop-${shop.id}`;
  const category = resolveShopMapPinKey(shop);
  const mine = shop?.isMyShop ? 'me' : 'other';
  const verified = shop?.is_verified ? 'v' : 'u';
  return `${base}-${category}-${mine}-${verified}-${selected ? 'sel' : 'nom'}`;
}

const styles = StyleSheet.create({
  pin: {
    width: MAP_PIN_IMAGE_DP,
    height: MAP_PIN_IMAGE_DP,
  },
});
