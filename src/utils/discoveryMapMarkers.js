/**
 * Discovery markers — web-like pins locally; clusters only at continent scale.
 *
 * Why not “always show every icon” like Leaflet web?
 * MapKit remounts native Marker views on zoom and SIGABRTs with large dumps
 * (confirmed on device + simulator). Native insert guard helps, but mounting
 * 1k+ annotations on Europe zoom is still unsafe and unreadable.
 *
 * Policy:
 * - City / street / regional (latDelta < ~0.9): individual category pins in
 *   the viewport (same idea as web), hard-capped for MapKit.
 * - Wide zoom (country → continent): Veversal count clusters only.
 * - Never mix category pins beside cluster bubbles at the same zoom.
 */

import { shopMapCoordinate, parseShopCoordinate } from './mapMarkerSpread';

/** Dissolve to individual pins below this (~100 km span). */
export const CLUSTER_EXIT_DELTA = 0.85;

/** Enter clusters above this (hysteresis). */
export const CLUSTER_ENTER_DELTA = 1.15;

/** Max individual Marker views (MapKit-safe with insert guard). */
export const MAX_INDIVIDUAL_MARKERS = 140;

/** Max cluster Marker views on wide zoom. */
export const MAX_CLUSTER_MARKERS = 48;

/** Screen-pixel cluster radius → degrees via latDelta / mapHeight. */
export const CLUSTER_RADIUS_PX = 72;

/** Geo floor (~2.5 km) for cluster cells on wide zoom. */
export const MIN_CLUSTER_CELL_DEG = 0.022;

/** Match sheet “in this area” bounds — no extra pad that hides/shows mismatches. */
const VIEWPORT_PAD = 0;
const DEFAULT_MAP_HEIGHT_PX = 640;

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
 * Clusters only on wide zoom (or absurd density over the hard pin cap).
 */
export function shouldUseClusters(latDelta, inViewCount, currentlyClustering) {
  const delta = Number.isFinite(latDelta) ? latDelta : CLUSTER_ENTER_DELTA;
  if (inViewCount > MAX_INDIVIDUAL_MARKERS && delta >= CLUSTER_EXIT_DELTA * 0.5) {
    return true;
  }
  if (currentlyClustering) {
    return delta >= CLUSTER_EXIT_DELTA;
  }
  return delta >= CLUSTER_ENTER_DELTA;
}

export function clusterCellForDelta(latDelta, mapHeightPx = DEFAULT_MAP_HEIGHT_PX) {
  const delta = Number.isFinite(latDelta) && latDelta > 0 ? latDelta : CLUSTER_ENTER_DELTA;
  const height = Number.isFinite(mapHeightPx) && mapHeightPx > 0
    ? mapHeightPx
    : DEFAULT_MAP_HEIGHT_PX;
  return Math.max(delta * (CLUSTER_RADIUS_PX / height), MIN_CLUSTER_CELL_DEG);
}

/**
 * @param {object[]} shops
 * @param {object|null} region
 * @param {{ clustering?: boolean, mapHeightPx?: number }} [options]
 */
export function buildDiscoveryMapMarkerItems(shops, region, options = {}) {
  const list = Array.isArray(shops) ? shops : [];
  if (!list.length) return { items: [], clustering: false, inViewCount: 0 };

  const latDelta = parseShopCoordinate(region?.latitudeDelta) || CLUSTER_ENTER_DELTA;
  const bounds = regionBounds(region);
  const inView = [];
  for (const shop of list) {
    const coord = shopMapCoordinate(shop);
    if (!coord) continue;
    if (bounds && !inBounds(coord, bounds)) continue;
    inView.push({ shop, coord });
  }

  const clustering = shouldUseClusters(
    latDelta,
    inView.length,
    Boolean(options.clustering)
  );

  if (!clustering) {
    return {
      clustering: false,
      inViewCount: inView.length,
      items: inView.slice(0, MAX_INDIVIDUAL_MARKERS).map(({ shop }) => ({
        type: 'shop',
        shop,
      })),
    };
  }

  let cell = clusterCellForDelta(latDelta, options.mapHeightPx);
  let items = bucketize(inView, cell);
  for (let i = 0; i < 6 && items.length > MAX_CLUSTER_MARKERS; i += 1) {
    cell *= 1.4;
    items = bucketize(inView, cell);
  }

  return { clustering: true, inViewCount: inView.length, items };
}

/** Wide-zoom only: every cell is a count bubble (no lone category pins). */
function bucketize(inView, cell) {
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
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLon + maxLon) / 2,
    latitudeDelta: Math.max((maxLat - minLat) * 1.7, 0.05),
    longitudeDelta: Math.max((maxLon - minLon) * 1.7, 0.05),
  };
}
