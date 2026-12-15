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
  resolveAndroidMapPinImage,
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

  // iOS: never swap PNG/size on select — MapKit blanks the annotation.
  // Android: sized image source (width/height) — raw require paints 120px blobs.
  const androidImage = resolveAndroidMapPinImage(shop, selected);
  const iosSource = resolveAndroidMapPinSource(shop, false);
  const shared = {
    coordinate: { latitude: lat, longitude: lon },
    anchor: { x: 0.5, y: 0.5 },
    zIndex: isMyShop ? 40 : selected ? 30 : 8,
    tappable: true,
    onPress: (event) => {
      event?.stopPropagation?.();
      onPress?.(event);
    },
    title: isMyShop ? youLabel : undefined,
  };

  if (Platform.OS === 'android') {
    return (
      <Marker
        {...shared}
        image={androidImage}
        tracksViewChanges={false}
      />
    );
  }

  return (
    <Marker
      {...shared}
      tracksViewChanges={false}
    >
      <Image
        source={iosSource}
        style={styles.pin}
        resizeMode="contain"
      />
    </Marker>
  );
}

export default memo(ServiceCenterMapMarker);

export function buildServiceCenterMarkerKey(shop) {
  const base = shop.list_id || `shop-${shop.id}`;
  const category = resolveShopMapPinKey(shop);
  const mine = shop?.isMyShop ? 'me' : 'other';
  const verified = shop?.is_verified ? 'v' : 'u';
  return `${base}-${category}-${mine}-${verified}`;
}

const styles = StyleSheet.create({
  pin: {
    width: MAP_PIN_IMAGE_DP,
    height: MAP_PIN_IMAGE_DP,
  },
});
