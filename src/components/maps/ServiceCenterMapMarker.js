/**
 * react-native-maps Marker wrapper for service center discovery pins.
 * Android: PNG `image` markers (custom views snapshot as skewed triangles on many devices).
 * iOS: custom VeversalMapPin view (Apple Maps handles views correctly).
 */

import React from 'react';
import { Platform } from 'react-native';
import { Marker } from 'react-native-maps';

import VeversalMapPin from './VeversalMapPin';
import { resolveAndroidMapPinImage } from './androidMapPinImages';
import { resolveShopMapPinKey } from '../../utils/resolveShopMapPin';
import { shopMapCoordinate } from '../../utils/mapMarkerSpread';

/**
 * @param {object} props
 * @param {object} props.shop
 * @param {boolean} props.selected
 * @param {() => void} props.onPress
 */
export default function ServiceCenterMapMarker({ shop, selected, onPress, youLabel = 'You' }) {
  const coord = shopMapCoordinate(shop);
  const lat = coord?.latitude ?? null;
  const lon = coord?.longitude ?? null;
  const isMyShop = Boolean(shop?.isMyShop);

  if (lat == null || lon == null) return null;

  if (Platform.OS === 'android') {
    return (
      <Marker
        coordinate={{ latitude: lat, longitude: lon }}
        anchor={{ x: 0.5, y: 0.5 }}
        zIndex={isMyShop ? 20 : selected ? 12 : 8}
        tracksViewChanges={false}
        tappable
        image={resolveAndroidMapPinImage(shop, selected)}
        onPress={(event) => {
          event?.stopPropagation?.();
          onPress?.(event);
        }}
        title={isMyShop ? youLabel : undefined}
      />
    );
  }

  return (
    <Marker
      coordinate={{ latitude: lat, longitude: lon }}
      anchor={{ x: 0.5, y: 0.5 }}
      zIndex={isMyShop ? 20 : selected ? 12 : 8}
      tracksViewChanges={false}
      onPress={onPress}
    >
      <VeversalMapPin shop={shop} selected={selected} youLabel={youLabel} />
    </Marker>
  );
}

export function buildServiceCenterMarkerKey(shop, selected = false) {
  const base = shop.list_id || `shop-${shop.id}`;
  const category = resolveShopMapPinKey(shop);
  const mine = shop?.isMyShop ? 'me' : 'other';
  const verified = shop?.is_verified ? 'v' : 'u';
  return `${base}-${category}-${mine}-${verified}-${selected ? 'sel' : 'nom'}`;
}
