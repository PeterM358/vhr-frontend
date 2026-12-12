/**
 * Discovery shop pin — category PNG icons (гумаджия / тенекеджия / …).
 *
 * Icons stay within MAPKIT_SAFE_PIN_COUNT. Native Marker.image (no React
 * children). On iOS keep tracksViewChanges true while few pins are mounted —
 * pulsing false was leaving blanks after pan remounts on MapKit/Fabric.
 */

import React, { memo } from 'react';
import { Platform } from 'react-native';
import { Marker } from 'react-native-maps';

import {
  MAP_PIN_IMAGE_DP,
  resolveAndroidMapPinImage,
  resolveAndroidMapPinSource,
} from './androidMapPinImages';
import { resolveShopMapPinKey } from '../../utils/resolveShopMapPin';
import { shopMapCoordinate } from '../../utils/mapMarkerSpread';

const IS_IOS = Platform.OS === 'ios';
const FALLBACK_PIN = require('../../assets/map-pins/general_service.png');
const FALLBACK_SELECTED = require('../../assets/map-pins/general_service_selected.png');

/**
 * @param {object} props
 * @param {object} props.shop
 * @param {boolean} props.selected
 * @param {() => void} props.onPress
 * @param {string} [props.youLabel]
 */
function ServiceCenterMapMarker({
  shop,
  selected,
  onPress,
  youLabel = 'You',
}) {
  const coord = shopMapCoordinate(shop);
  const lat = coord?.latitude ?? null;
  const lon = coord?.longitude ?? null;
  const isMyShop = Boolean(shop?.isMyShop);

  if (lat == null || lon == null) return null;

  const zIndex = isMyShop ? 40 : selected ? 36 : 8;
  const sizeDp = selected ? MAP_PIN_IMAGE_DP + 8 : MAP_PIN_IMAGE_DP;
  const source = IS_IOS
    ? (resolveAndroidMapPinSource(shop, selected)
      || (selected ? FALLBACK_SELECTED : FALLBACK_PIN))
    : (resolveAndroidMapPinImage(shop, selected, sizeDp)
      || resolveAndroidMapPinSource(shop, selected)
      || FALLBACK_PIN);

  return (
    <Marker
      coordinate={{ latitude: lat, longitude: lon }}
      image={source}
      anchor={{ x: 0.5, y: 0.5 }}
      zIndex={zIndex}
      tracksViewChanges={IS_IOS}
      tappable
      onPress={(event) => {
        event?.stopPropagation?.();
        onPress?.(event);
      }}
      title={isMyShop ? youLabel : undefined}
      identifier={String(shop?.list_id || shop?.id || `${lat},${lon}`)}
    />
  );
}

export default memo(ServiceCenterMapMarker, (prev, next) => (
  prev.selected === next.selected
  && prev.youLabel === next.youLabel
  && prev.shop === next.shop
));

/** Stable across select — selected is a prop (image swap), not a remount. */
export function buildServiceCenterMarkerKey(shop) {
  const base = shop.list_id || `shop-${shop.id}`;
  const category = resolveShopMapPinKey(shop);
  const mine = shop?.isMyShop ? 'me' : 'other';
  const verified = shop?.is_verified ? 'v' : 'u';
  return `${base}-${category}-${mine}-${verified}`;
}
