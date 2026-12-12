/**
 * Service center map discovery: dedupe, viewport scope, dev diagnostics.
 */

import { haversineKm, sanitizeUserLocation } from './distance';
import {
  isValidMapCoordinate,
  parseShopCoordinate,
  shopMapCoordinate,
  DEFAULT_NEARBY_RADIUS_KM,
} from './mapMarkerSpread';

export { DEFAULT_NEARBY_RADIUS_KM };

export function shopStableListId(shop) {
  if (shop?.list_id) return String(shop.list_id);
  if (shop?.id != null) return `shop-${shop.id}`;
  return null;
}

/**
 * @returns {{ shops: Array, duplicateIds: string[] }}
 */
export function dedupeShopsByListId(shops) {
  const seen = new Map();
  const duplicateIds = [];
  for (const shop of shops || []) {
    const id = shopStableListId(shop);
    if (!id) continue;
    if (seen.has(id)) {
      duplicateIds.push(id);
      continue;
    }
    seen.set(id, shop);
  }
  return { shops: [...seen.values()], duplicateIds };
}

export function shopHasMappableCoordinates(shop) {
  const coord = shopMapCoordinate(shop);
  return coord != null && isValidMapCoordinate(coord.latitude, coord.longitude);
}

/**
 * Shops whose coordinates fall inside the *visible* map (optional chrome insets).
 * bottomCoverFraction / topCoverFraction are 0–1 of latitudeDelta — sheet and
 * search chrome cover those bands so “4 in this area” matches pins you can see.
 */
export function filterShopsInMapViewport(shops, region, options = {}) {
  if (!region || !Array.isArray(shops) || shops.length === 0) return shops || [];
  const lat = parseShopCoordinate(region.latitude);
  const lon = parseShopCoordinate(region.longitude);
  const latDelta = parseShopCoordinate(region.latitudeDelta);
  const lonDelta = parseShopCoordinate(region.longitudeDelta);
  if (
    lat == null
    || lon == null
    || !Number.isFinite(latDelta)
    || !Number.isFinite(lonDelta)
    || latDelta <= 0
    || lonDelta <= 0
  ) {
    return shops;
  }

  const bottomCover = Math.min(0.5, Math.max(0, Number(options.bottomCoverFraction) || 0));
  const topCover = Math.min(0.45, Math.max(0, Number(options.topCoverFraction) || 0));
  const halfLat = latDelta / 2;
  const halfLon = lonDelta / 2;
  // North-up: screen bottom ≈ south → raise minLat; top chrome → lower maxLat.
  const minLat = lat - halfLat + latDelta * bottomCover;
  const maxLat = lat + halfLat - latDelta * topCover;
  const minLon = lon - halfLon;
  const maxLon = lon + halfLon;

  return shops.filter((shop) => {
    const coord = shopMapCoordinate(shop);
    if (!coord) return false;
    const { latitude, longitude } = coord;
    return (
      latitude >= minLat
      && latitude <= maxLat
      && longitude >= minLon
      && longitude <= maxLon
    );
  });
}

/**
 * Expand a MapView region into API bbox params (optional pad fraction on each half-span).
 */
export function mapRegionToBbox(region, padFraction = 0.12) {
  if (!region) return null;
  const lat = parseShopCoordinate(region.latitude);
  const lon = parseShopCoordinate(region.longitude);
  const latDelta = parseShopCoordinate(region.latitudeDelta);
  const lonDelta = parseShopCoordinate(region.longitudeDelta);
  if (
    lat == null
    || lon == null
    || !Number.isFinite(latDelta)
    || !Number.isFinite(lonDelta)
    || latDelta <= 0
    || lonDelta <= 0
  ) {
    return null;
  }
  const pad = Number.isFinite(padFraction) && padFraction >= 0 ? padFraction : 0;
  const halfLat = (latDelta / 2) * (1 + pad);
  const halfLon = (lonDelta / 2) * (1 + pad);
  return {
    min_lat: Math.max(-90, lat - halfLat),
    max_lat: Math.min(90, lat + halfLat),
    min_lon: Math.max(-180, lon - halfLon),
    max_lon: Math.min(180, lon + halfLon),
  };
}

/**
 * Shops within radius of anchor — used for initial nearby scope before viewport settles.
 */
export function filterShopsNearAnchor(shops, anchor, radiusKm = DEFAULT_NEARBY_RADIUS_KM) {
  const coords = sanitizeUserLocation(
    Array.isArray(anchor) ? anchor : anchor ? [anchor.latitude, anchor.longitude] : null
  );
  if (!coords || !Array.isArray(shops) || shops.length === 0) return shops || [];
  const [anchorLat, anchorLon] = coords;
  return shops.filter((shop) => {
    const coord = shopMapCoordinate(shop);
    if (!coord) return false;
    const km = haversineKm(anchorLat, anchorLon, coord.latitude, coord.longitude);
    return Number.isFinite(km) && km <= radiusKm;
  });
}

export function logMapDiscoveryData(payload) {
  if (!__DEV__) return;
  const parts = Object.entries(payload).map(([key, value]) => {
    if (Array.isArray(value)) return `${key}=${JSON.stringify(value)}`;
    return `${key}=${value}`;
  });
  console.log(`[map-data] ${parts.join(' ')}`);
}
