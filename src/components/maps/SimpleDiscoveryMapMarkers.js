/**
 * Product map markers (native): system MapKit pins when zoomed in.
 *
 * Zoom-out uses DiscoveryClusterMarker (count bubbles — Booking / MapKit
 * standard). Forcing pins-only on Europe left “1 pin / 10 countries”.
 * Category identity stays in DiscoveryMapTypeChips.
 */

import React, { memo } from 'react';
import { Marker } from 'react-native-maps';

import { shopMapCoordinate } from '../../utils/mapMarkerSpread';

/** Category PNGs stay off the map; chips carry type. */
export const USE_CUSTOM_CATEGORY_PINS = false;

/**
 * false = city count bubbles only when zoomed to Europe/country;
 * Sofia metro = all ordinary pins (overlap OK).
 */
export const SIMPLE_MAP_FORCE_PINS = false;

/** Sofia ~170; MapKit default pins + overlap OK. Europe still city-bubbles. */
export const SIMPLE_MAP_PIN_CAP = 220;

/**
 * Bare shop pin — system red/green/blue, shop name as title.
 */
function SimpleDiscoveryShopPin({ shop, selected, youLabel = 'You', onPress }) {
  const coord = shopMapCoordinate(shop);
  if (!coord) return null;
  const isMyShop = Boolean(shop?.isMyShop);
  const name = String(shop?.name || '').trim() || 'Service';

  return (
    <Marker
      coordinate={coord}
      title={isMyShop ? youLabel : name}
      description={selected ? name : undefined}
      pinColor={isMyShop ? 'green' : selected ? 'blue' : 'red'}
      zIndex={isMyShop ? 40 : selected ? 36 : 8}
      // Must track while selected so pinColor blue actually paints on iOS.
      tracksViewChanges={Boolean(selected)}
      tappable
      identifier={String(shop?.list_id || shop?.id || `${coord.latitude},${coord.longitude}`)}
      onPress={(event) => {
        event?.stopPropagation?.();
        onPress?.(event);
      }}
    />
  );
}

/**
 * Bare cluster — unused while SIMPLE_MAP_FORCE_PINS; kept for flag flip.
 */
function SimpleDiscoveryClusterPin({ cluster, onPress }) {
  if (!cluster || !Number.isFinite(cluster.latitude) || !Number.isFinite(cluster.longitude)) {
    return null;
  }
  const count = Number(cluster.count) || 0;
  const label = count > 999 ? '999+' : String(count);

  return (
    <Marker
      coordinate={{ latitude: cluster.latitude, longitude: cluster.longitude }}
      title={label}
      description={`${label} services`}
      pinColor="purple"
      zIndex={6}
      tracksViewChanges={false}
      tappable
      identifier={String(cluster.id || `cluster-${cluster.latitude},${cluster.longitude}`)}
      onPress={(event) => {
        event?.stopPropagation?.();
        onPress?.(cluster);
      }}
    />
  );
}

export const SimpleDiscoveryShopPinMemo = memo(SimpleDiscoveryShopPin, (prev, next) => (
  prev.selected === next.selected
  && prev.youLabel === next.youLabel
  && prev.shop === next.shop
));

export const SimpleDiscoveryClusterPinMemo = memo(SimpleDiscoveryClusterPin, (prev, next) => (
  prev.cluster === next.cluster
));

export function buildSimpleShopMarkerKey(shop, selected = false) {
  const base = shop?.list_id || `shop-${shop?.id}`;
  return `simple-${base}-${selected ? 's' : 'n'}`;
}
