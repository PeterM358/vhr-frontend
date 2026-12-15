/**
 * Pre-rendered PNG pins for shop Markers (iOS MapKit + Android Google Maps).
 *
 * Android Google Maps Marker `image` paints the bitmap's pixel size as screen
 * pixels and IGNORES JS width/height/scale — so Android loads 28×28 (~map-pin sized after density) assets from
 * `map-pins/android-sm/` (see scripts/generate-android-sm-pins.sh). iOS still
 * uses 120×120 + <Image style={MAP_PIN_IMAGE_DP}>.
 */

import { Image, Platform } from 'react-native';

import { resolveShopMapPinKey } from '../../utils/resolveShopMapPin';
import {
  PIN_IMAGES,
  PIN_IMAGES_SELECTED,
  PIN_IMAGES_VERIFIED,
  MY_SHOP_IMAGE,
  CLUSTER_IMAGE,
} from './mapPinPngTables';

/**
 * Category / shop pin draw size (dp) — used by iOS <Image> children only.
 */
export const MAP_PIN_IMAGE_DP = Platform.select({
  ios: 36,
  android: 36,
  default: 36,
});

/** @deprecated alias — prefer MAP_PIN_IMAGE_DP */
export const ANDROID_MAP_PIN_IMAGE_DP = MAP_PIN_IMAGE_DP;

/** Fallback PNG cluster size if a caller still uses image clusters. */
export const MAP_CLUSTER_IMAGE_DP = Platform.select({
  ios: 64,
  android: 48,
  default: 56,
});

/** @deprecated alias */
export const ANDROID_MAP_CLUSTER_IMAGE_DP = MAP_CLUSTER_IMAGE_DP;

function asMarkerImage(moduleId, sizeDp = MAP_PIN_IMAGE_DP) {
  const resolved = Image.resolveAssetSource(moduleId);
  if (!resolved?.uri) {
    return moduleId;
  }
  // Android ignores width/height; keep uri-only so shared cache keys stay stable.
  if (Platform.OS === 'android') {
    return { uri: resolved.uri };
  }
  return {
    uri: resolved.uri,
    width: sizeDp,
    height: sizeDp,
    scale: 1,
  };
}

/** Shared Veversal cluster pin (PNG fallback — prefer DiscoveryClusterMarker view). */
export function resolveClusterMapPinImage() {
  return asMarkerImage(CLUSTER_IMAGE, MAP_CLUSTER_IMAGE_DP);
}

/**
 * Raw require() module for a shop pin (use with <Image source={...} />).
 * @param {object} shop
 * @param {boolean} [selected]
 */
export function resolveAndroidMapPinSource(shop, selected = false) {
  if (shop?.isMyShop) return MY_SHOP_IMAGE;
  const key = resolveShopMapPinKey(shop);
  if (selected && PIN_IMAGES_SELECTED[key]) return PIN_IMAGES_SELECTED[key];
  if (shop?.is_verified && PIN_IMAGES_VERIFIED[key]) return PIN_IMAGES_VERIFIED[key];
  return PIN_IMAGES[key] || PIN_IMAGES.general_service;
}

/**
 * @param {object} shop
 * @param {boolean} [selected]
 * @returns {import('react-native').ImageSourcePropType}
 */
export function resolveAndroidMapPinImage(shop, selected = false) {
  return asMarkerImage(resolveAndroidMapPinSource(shop, selected));
}
