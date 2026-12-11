/**
 * Build crash-safe map marker items from a full pin dump.
 * Europe zoom → grid clusters; street zoom → viewport-culled individual pins.
 */

import { shopMapCoordinate, parseShopCoordinate } from './mapMarkerSpread';

/**
 * Below this latitudeDelta, clusters dissolve into colorful category pins.
 * ~0.65 ≈ 70 km — city / metro zoom already shows shared pin colors.
 */
export const CLUSTER_LAT_DELTA = 0.65;

/** Hard cap so MapKit / Google Maps never mounts 1k+ Marker views. */
export const MAX_INDIVIDUAL_MARKERS = 120;

/** Soft pad around the camera so edge pins do not pop in/out. */
const VIEWPORT_PAD = 0.18;

function regionBounds(region, padFraction = VIEWPORT_PAD) {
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
  const pad = Number.isFinite(padFraction) ? Math.max(0, padFraction) : 0;
  const halfLat = (latDelta / 2) * (1 + pad);
  const halfLon = (lonDelta / 2) * (1 + pad);
  return {
    minLat: lat - halfLat,
    maxLat: lat + halfLat,
    minLon: lon - halfLon,
    maxLon: lon + halfLon,
  };
}

function inBounds(coord, bounds) {
  if (!coord || !bounds) return false;
  return (
    coord.latitude >= bounds.minLat
    && coord.latitude <= bounds.maxLat
    && coord.longitude >= bounds.minLon
    && coord.longitude <= bounds.maxLon
  );
}

/**
 * @param {object[]} shops spread/mappable shop rows
 * @param {object|null} region current map camera
 * @returns {Array<{ type: 'shop', shop: object } | { type: 'cluster', id: string, count: number, latitude: number, longitude: number, shops: object[] }>}
 */
export function buildDiscoveryMapMarkerItems(shops, region) {
  const list = Array.isArray(shops) ? shops : [];
  if (!list.length) return [];

  const latDelta = parseShopCoordinate(region?.latitudeDelta) || CLUSTER_LAT_DELTA;
  const bounds = regionBounds(region);
  const inView = [];
  for (const shop of list) {
    const coord = shopMapCoordinate(shop);
    if (!coord) continue;
    if (bounds && !inBounds(coord, bounds)) continue;
    inView.push({ shop, coord });
  }

  // Street / metro: individual PNG pins, hard-capped.
  if (latDelta < CLUSTER_LAT_DELTA) {
    const capped = inView.slice(0, MAX_INDIVIDUAL_MARKERS);
    return capped.map(({ shop }) => ({ type: 'shop', shop }));
  }

  // Zoomed out: grid clusters so Europe never mounts 1k+ Markers.
  const cell = Math.max(latDelta / 10, 0.35);
  const buckets = new Map();
  for (const row of inView) {
    const gy = Math.floor(row.coord.latitude / cell);
    const gx = Math.floor(row.coord.longitude / cell);
    const id = `${gy}:${gx}`;
    let bucket = buckets.get(id);
    if (!bucket) {
      bucket = { id, shops: [], sumLat: 0, sumLon: 0 };
      buckets.set(id, bucket);
    }
    bucket.shops.push(row.shop);
    bucket.sumLat += row.coord.latitude;
    bucket.sumLon += row.coord.longitude;
  }

  const items = [];
  for (const bucket of buckets.values()) {
    const count = bucket.shops.length;
    if (count === 1) {
      items.push({ type: 'shop', shop: bucket.shops[0] });
      continue;
    }
    items.push({
      type: 'cluster',
      id: `cluster-${bucket.id}`,
      count,
      latitude: bucket.sumLat / count,
      longitude: bucket.sumLon / count,
      shops: bucket.shops,
    });
  }
  return items;
}

/** Camera region that fits a cluster’s member shops. */
export function regionForClusterShops(shops, fallback) {
  const coords = [];
  for (const shop of shops || []) {
    const coord = shopMapCoordinate(shop);
    if (coord) coords.push(coord);
  }
  if (!coords.length) return fallback || null;
  const lats = coords.map((c) => c.latitude);
  const lons = coords.map((c) => c.longitude);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const midLat = (minLat + maxLat) / 2;
  const midLon = (minLon + maxLon) / 2;
  const latDelta = Math.max((maxLat - minLat) * 1.6, 0.04);
  const lonDelta = Math.max((maxLon - minLon) * 1.6, 0.04);
  return {
    latitude: midLat,
    longitude: midLon,
    latitudeDelta: latDelta,
    longitudeDelta: lonDelta,
  };
}
