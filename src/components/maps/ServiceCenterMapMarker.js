/**
 * react-native-maps Marker for discovery pins.
 * Both iOS and Android use PNG `image` markers — custom Marker children do not
 * scale to Europe-sized dumps (hundreds/thousands of pins vanish or collapse).
 */

import React, { memo } from 'react';
import { Marker } from 'react-native-maps';

import { resolveAndroidMapPinImage } from './androidMapPinImages';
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

export default memo(ServiceCenterMapMarker);

export function buildServiceCenterMarkerKey(shop, selected = false) {
  const base = shop.list_id || `shop-${shop.id}`;
  const category = resolveShopMapPinKey(shop);
  const mine = shop?.isMyShop ? 'me' : 'other';
  const verified = shop?.is_verified ? 'v' : 'u';
  return `${base}-${category}-${mine}-${verified}-${selected ? 'sel' : 'nom'}`;
}
