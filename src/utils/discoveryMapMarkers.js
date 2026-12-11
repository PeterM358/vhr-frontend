/**
 * Discovery markers — Google-style screen-pixel clustering.
 *
 * Rules:
 * - City / region zoom stays clustered (no mixed wrench pins + Veversal bubbles).
 * - Lone shops in a cell become count=1 clusters (same bubble UI) so nothing
 *   “sits outside” the cluster system.
 * - Street zoom → individual category pins.
 * - Sum of mounted cluster counts (+ pins) equals in-view shops.
 */

import { shopMapCoordinate, parseShopCoordinate } from './mapMarkerSpread';

/** Individual pins only below this (~ neighborhood / ~12–15 km). */
export const CLUSTER_EXIT_DELTA = 0.12;

/** Re-enter clusters above this (hysteresis). */
export const CLUSTER_ENTER_DELTA = 0.22;

/** Force clusters when this many shops are in view (dense city). */
export const DENSITY_CLUSTER_MIN = 36;

/** Soft cap before we always cluster. */
export const MAX_INDIVIDUAL_MARKERS = 120;

/** Hard cap on Marker views while clustering. */
export const MAX_CLUSTER_MARKERS = 64;

/** ~screen px radius → degrees via latDelta / mapHeight (Google ~60px). */
export const CLUSTER_RADIUS_PX = 64;

/** Absolute floor (~1.2 km). */
export const MIN_CLUSTER_CELL_DEG = 0.011;

const VIEWPORT_PAD = 0.15;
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
 * Stay clustered through city zoom. Only street-level dissolves to pins.
 * Dense viewports keep clustering even a bit closer in.
 */
export function shouldUseClusters(latDelta, inViewCount, currentlyClustering) {
  const delta = Number.isFinite(latDelta) ? latDelta : CLUSTER_ENTER_DELTA;
  if (inViewCount > MAX_INDIVIDUAL_MARKERS) return true;
  if (inViewCount >= DENSITY_CLUSTER_MIN && delta >= CLUSTER_EXIT_DELTA * 0.65) {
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
  let items = bucketize(inView, cell, { allowLoneShopPins: false });
  for (let i = 0; i < 6 && items.length > MAX_CLUSTER_MARKERS; i += 1) {
    cell *= 1.35;
    items = bucketize(inView, cell, { allowLoneShopPins: false });
  }

  return { clustering: true, inViewCount: inView.length, items };
}

/**
 * @param {{ allowLoneShopPins?: boolean }} [opts]
 * When clustering, lone shops are count=1 clusters (same bubble) — never mix
 * category pins beside Veversal clusters at the same zoom.
 */
function bucketize(inView, cell, opts = {}) {
  const allowLoneShopPins = Boolean(opts.allowLoneShopPins);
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
    if (count === 1 && allowLoneShopPins) {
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
