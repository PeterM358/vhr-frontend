/**
 * Discovery markers — city bubbles far out; pins when zoomed in.
 *
 * Wide zoom: one Veversal cluster per city (Sofia = 170).
 * Dense city zoom that still exceeds the MapKit pin cap: neighborhood geo
 * clusters (not one off-screen city centroid).
 * Street / metro: individual category pins.
 *
 * Marker cull uses a padded viewport so pinch zoom does not thrash membership
 * (remount → blank MapKit annotations).
 */

import { shopMapCoordinate, parseShopCoordinate } from './mapMarkerSpread';

/** Leave clusters below this (~ metro / city span). */
export const CLUSTER_EXIT_DELTA = 1.05;

/** Enter city clusters above this (hysteresis). */
export const CLUSTER_ENTER_DELTA = 1.45;

/** Max individual Marker views once zoomed into a city (MapKit remount budget). */
export const MAX_INDIVIDUAL_MARKERS = 180;

/** Max cluster bubbles on the map. */
export const MAX_CLUSTER_MARKERS = 48;

/** Geo cell when city_name is missing / neighborhood density clusters (~35 km). */
export const CITY_FALLBACK_CELL_DEG = 0.32;

/**
 * Baseline relative pad for marker cull (sheet count stays unpadded).
 * Deep zoom uses a larger pad — see markerViewportPad().
 */
export const MARKER_VIEWPORT_PAD = 0.45;

/**
 * Absolute floor (degrees) at street/neighborhood zoom (~9 km).
 * Covers adjacent quarters (Nadezhda ↔ Vrabnitsa) without pulling in all of Sofia.
 */
export const STREET_MARKER_ABS_PAD_DEG = 0.08;

const DEFAULT_MAP_HEIGHT_PX = 640;

/**
 * Relative pad for cull. Kept modest on purpose: pad 1.8–3.0 at street zoom
 * mounted ~169 city-wide Marker.image nodes while MapKit painted ~10 and
 * edge neighborhoods (Vrabnitsa) flickered out.
 */
export function markerViewportPad(latDelta) {
  const delta = Number.isFinite(latDelta) && latDelta > 0 ? latDelta : 1;
  if (delta < 0.06) return 1.15;
  if (delta < 0.15) return 0.85;
  if (delta < 0.4) return 0.55;
  if (delta < 0.9) return 0.45;
  return MARKER_VIEWPORT_PAD;
}

function parseRegionOrNull(region) {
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
  return { lat, lon, latDelta, lonDelta };
}

/**
 * Exact camera frame for on-screen pins. Optional chrome insets so pins under
 * the sheet / search bar are not counted as “visible”.
 * @param {object} region
 * @param {{ bottomCoverFraction?: number, topCoverFraction?: number }} [options]
 */
export function strictRegionBounds(region, options = {}) {
  const parsed = parseRegionOrNull(region);
  if (!parsed) return null;
  const { lat, lon, latDelta, lonDelta } = parsed;
  const bottomCover = Math.min(0.5, Math.max(0, Number(options.bottomCoverFraction) || 0));
  const topCover = Math.min(0.45, Math.max(0, Number(options.topCoverFraction) || 0));
  const halfLat = latDelta / 2;
  const halfLon = lonDelta / 2;
  return {
    minLat: lat - halfLat + latDelta * bottomCover,
    maxLat: lat + halfLat - latDelta * topCover,
    minLon: lon - halfLon,
    maxLon: lon + halfLon,
  };
}

/**
 * Padded cull for candidate pins. Must NEVER be smaller than the visible
 * half-span. Capacity is enforced by picking ≤ MAPKIT_SAFE_PIN_COUNT with
 * on-screen shops first.
 */
export function regionBounds(region, padFraction = 0) {
  const parsed = parseRegionOrNull(region);
  if (!parsed) return null;
  const { lat, lon, latDelta, lonDelta } = parsed;
  const pad = Number.isFinite(padFraction) ? Math.max(0, padFraction) : 0;
  // Absolute pad at street zoom so a tiny relative pad still covers neighbors.
  const absPad = latDelta < 0.35 ? STREET_MARKER_ABS_PAD_DEG : 0;
  const halfLat = Math.max((latDelta / 2) * (1 + pad) + absPad, latDelta / 2);
  const halfLon = Math.max((lonDelta / 2) * (1 + pad) + absPad, lonDelta / 2);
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
 * True when MapKit should show cluster bubbles instead of individual pins.
 */
/**
 * Soft cap for custom Marker.image annotations. At 48/24 MapKit still blanked
 * after pan (m24 painted ~3). Production pattern: cluster far out, ≤~12 image
 * pins in frame. Icons stay inside this budget.
 */
export const MAPKIT_SAFE_PIN_COUNT = 12;

/** Above this, individual pins are wrong UX (Sofia overview → one purple stack). */
export const PIN_MODE_MAX_DELTA = 0.2;

export function shouldUseClusters(latDelta, inViewCount, currentlyClustering) {
  const delta = Number.isFinite(latDelta) ? latDelta : CLUSTER_ENTER_DELTA;
  // Europe / country — always city bubbles.
  if (delta >= CLUSTER_ENTER_DELTA) return true;
  // Dense metro/overview — always cluster. Do NOT keep pin-mode after select
  // while zoomed to all of Sofia (“174 in area · m13” = one stacked blob).
  if (inViewCount > MAPKIT_SAFE_PIN_COUNT && delta >= PIN_MODE_MAX_DELTA) {
    return true;
  }
  if (inViewCount > MAX_INDIVIDUAL_MARKERS && delta >= CLUSTER_EXIT_DELTA) {
    return true;
  }
  // Hysteresis: leave pin mode only when already clustering and still mid-zoom.
  if (currentlyClustering && delta >= PIN_MODE_MAX_DELTA) return true;
  return false;
}

/** City-name buckets far out; geo grid when forced by density at closer zoom. */
export function shouldUseCityBuckets(latDelta) {
  const delta = Number.isFinite(latDelta) ? latDelta : CLUSTER_ENTER_DELTA;
  return delta >= CLUSTER_EXIT_DELTA;
}

/** @deprecated kept for tests */
export function clusterCellForDelta(latDelta, mapHeightPx = DEFAULT_MAP_HEIGHT_PX) {
  const delta = Number.isFinite(latDelta) && latDelta > 0 ? latDelta : CLUSTER_ENTER_DELTA;
  const height = Number.isFinite(mapHeightPx) && mapHeightPx > 0
    ? mapHeightPx
    : DEFAULT_MAP_HEIGHT_PX;
  // ~5 cells across the visible height; never finer than ~neighborhood.
  return Math.max(delta / 5, 0.08, CITY_FALLBACK_CELL_DEG * (delta >= CLUSTER_EXIT_DELTA ? 1 : 0.35));
}

/** EN/BG (and common variants) → one cluster key per metro. */
const CITY_ALIASES = {
  sofia: 'sofia',
  'софия': 'sofia',
  plovdiv: 'plovdiv',
  'пловдив': 'plovdiv',
  varna: 'varna',
  'варна': 'varna',
  burgas: 'burgas',
  'бургас': 'burgas',
  ruse: 'ruse',
  'русе': 'ruse',
  belgrade: 'belgrade',
  beograd: 'belgrade',
  'белград': 'belgrade',
  bucharest: 'bucharest',
  bucuresti: 'bucharest',
  'букурещ': 'bucharest',
};

function normalizeCityKey(shop) {
  const raw = shop?.city_name || shop?.seo_city || shop?.city || '';
  const name = String(raw).trim().toLowerCase().replace(/\s+/g, ' ');
  if (!name) return null;
  const aliased = CITY_ALIASES[name] || name;
  return `city:${aliased}`;
}

function geoFallbackKey(coord, cell = CITY_FALLBACK_CELL_DEG) {
  const safe = Number.isFinite(cell) && cell > 0 ? cell : CITY_FALLBACK_CELL_DEG;
  const gy = Math.floor(coord.latitude / safe);
  const gx = Math.floor(coord.longitude / safe);
  return `geo:${gy}:${gx}`;
}

export function clusterKeyForShop(shop, coord) {
  return normalizeCityKey(shop) || geoFallbackKey(coord);
}

function shopRowId(row) {
  return row?.shop?.list_id
    || (row?.shop?.id != null ? `shop-${row.shop.id}` : null);
}

/**
 * Pick ≤ pinCap shop markers for MapKit.
 *
 * Only shops inside the *exact* camera frame (same as sheet “in this area”).
 * Closest-to-center first; sticky only breaks distance ties.
 * Do NOT spend the MapKit budget on padded off-screen leftovers — that caused
 * “7 in this area · m48” with a single painted pin. Selection neighbors are
 * added afterward by ensureNearbyShopMarkers.
 */
export function pickStablePinItems(inView, region, options = {}) {
  const pinCap = Math.max(
    1,
    Number.isFinite(options.pinCap) ? options.pinCap : MAPKIT_SAFE_PIN_COUNT
  );
  const rows = Array.isArray(inView) ? inView : [];
  if (!rows.length) return [];

  const centerLat = parseShopCoordinate(region?.latitude);
  const centerLon = parseShopCoordinate(region?.longitude);
  const stickySet = new Set(
    (Array.isArray(options.stickyPinIds) ? options.stickyPinIds : [])
      .filter((id) => id != null)
      .map((id) => String(id))
  );
  const dist = (row) => {
    if (centerLat == null || centerLon == null || !row?.coord) return 0;
    return Math.hypot(
      row.coord.latitude - centerLat,
      row.coord.longitude - centerLon
    );
  };
  const byDistThenSticky = (a, b) => {
    const da = dist(a);
    const db = dist(b);
    if (da !== db) return da - db;
    const aSticky = stickySet.has(shopRowId(a) || '') ? 0 : 1;
    const bSticky = stickySet.has(shopRowId(b) || '') ? 0 : 1;
    return aSticky - bSticky;
  };

  const visibleBounds = strictRegionBounds(region, {
    bottomCoverFraction: options.bottomCoverFraction,
    topCoverFraction: options.topCoverFraction,
  });
  const onScreen = visibleBounds
    ? rows.filter((row) => inBounds(row.coord, visibleBounds))
    : rows;

  return onScreen
    .slice()
    .sort(byDistThenSticky)
    .slice(0, pinCap)
    .map(({ shop }) => ({ type: 'shop', shop }));
}

/**
 * @param {object[]} shops
 * @param {object|null} region
 * @param {{ clustering?: boolean, mapHeightPx?: number, stickyPinIds?: string[] }} [options]
 */
export function buildDiscoveryMapMarkerItems(shops, region, options = {}) {
  const list = Array.isArray(shops) ? shops : [];
  if (!list.length) return { items: [], clustering: false, inViewCount: 0 };

  const latDelta = parseShopCoordinate(region?.latitudeDelta) || CLUSTER_ENTER_DELTA;
  const bounds = regionBounds(region, markerViewportPad(latDelta));
  const inView = [];
  const byId = new Map();
  for (const shop of list) {
    const coord = shopMapCoordinate(shop);
    if (!coord) continue;
    const id = shop?.list_id || (shop?.id != null ? `shop-${shop.id}` : null);
    if (id) byId.set(String(id), { shop, coord });
    if (bounds && !inBounds(coord, bounds)) continue;
    inView.push({ shop, coord });
  }

  // Sticky disabled: carrying 180 city-wide ids into a street frame mounted
  // ~176 Marker.image nodes while MapKit painted ~1 (sheet “51 · m176”).
  // Viewport pad + ensureNearbyShopMarkers cover select/zoom without that pile.

  const clustering = shouldUseClusters(
    latDelta,
    inView.length,
    Boolean(options.clustering)
  );

  if (!clustering) {
    // Cap to MapKit-safe count with sticky hysteresis so a small pan does not
    // remount the whole set (MapKit blanks image annotations on churn).
    const items = pickStablePinItems(inView, region, {
      pinCap: MAPKIT_SAFE_PIN_COUNT,
      stickyPinIds: options.stickyPinIds,
      bottomCoverFraction: options.bottomCoverFraction,
      topCoverFraction: options.topCoverFraction,
    });
    return {
      clustering: false,
      inViewCount: inView.length,
      items,
    };
  }

  const useCity = shouldUseCityBuckets(latDelta);
  let cell = useCity ? CITY_FALLBACK_CELL_DEG : clusterCellForDelta(latDelta, options.mapHeightPx);
  let items = useCity ? bucketizeByCity(inView, cell) : bucketizeByGeo(inView, cell);
  // Collapse Sofia/София (+ orphan geo cells) into one city bubble on wide zoom.
  // Radius grows with zoom-out so a metro (~0.3°) still merges as one place.
  const mergeRadius = useCity
    ? Math.max(0.4, Math.min(1.2, latDelta * 0.08), cell * 0.9)
    : 0;
  if (useCity) {
    items = mergeNearbyClusters(items, mergeRadius);
  }
  for (let i = 0; i < 5 && items.length > MAX_CLUSTER_MARKERS; i += 1) {
    cell *= 1.5;
    items = useCity
      ? mergeNearbyClusters(
        bucketizeByCity(inView, cell),
        Math.max(mergeRadius, cell * 0.9)
      )
      : bucketizeByGeo(inView, cell);
  }

  return { clustering: true, inViewCount: inView.length, items };
}

/**
 * Merge cluster bubbles whose centroids are within mergeRadiusDeg.
 * Fixes EN/BG city_name splits (Sofia vs София) and dense orphan geo cells.
 */
export function mergeNearbyClusters(items, mergeRadiusDeg = 0.25) {
  const list = Array.isArray(items) ? items.filter((i) => i?.type === 'cluster') : [];
  if (list.length <= 1) return items || [];
  const radius = Number.isFinite(mergeRadiusDeg) && mergeRadiusDeg > 0 ? mergeRadiusDeg : 0.25;
  const remaining = list
    .slice()
    .sort((a, b) => (b.count || 0) - (a.count || 0));
  const merged = [];
  while (remaining.length) {
    const seed = remaining.shift();
    let shops = [...(seed.shops || [])];
    let sumLat = (seed.latitude || 0) * shops.length;
    let sumLon = (seed.longitude || 0) * shops.length;
    let id = seed.id;
    for (let i = remaining.length - 1; i >= 0; i -= 1) {
      const other = remaining[i];
      const dist = Math.hypot(
        (seed.latitude || 0) - (other.latitude || 0),
        (seed.longitude || 0) - (other.longitude || 0)
      );
      if (dist > radius) continue;
      const otherShops = other.shops || [];
      shops = shops.concat(otherShops);
      sumLat += (other.latitude || 0) * otherShops.length;
      sumLon += (other.longitude || 0) * otherShops.length;
      if ((other.count || 0) > (seed.count || 0)) id = other.id;
      remaining.splice(i, 1);
    }
    const count = shops.length;
    merged.push({
      type: 'cluster',
      id,
      count,
      latitude: count ? sumLat / count : seed.latitude,
      longitude: count ? sumLon / count : seed.longitude,
      shops,
    });
  }
  return merged;
}

function bucketizeByGeo(inView, geoCell) {
  const buckets = new Map();
  for (const row of inView) {
    const id = geoFallbackKey(row.coord, geoCell);
    let bucket = buckets.get(id);
    if (!bucket) {
      bucket = { id, shops: [], sumLat: 0, sumLon: 0 };
      buckets.set(id, bucket);
    }
    bucket.shops.push(row.shop);
    bucket.sumLat += row.coord.latitude;
    bucket.sumLon += row.coord.longitude;
  }
  return bucketsToItems(buckets);
}

function bucketizeByCity(inView, geoCell = CITY_FALLBACK_CELL_DEG) {
  const buckets = new Map();
  const orphans = [];

  for (const row of inView) {
    const cityKey = normalizeCityKey(row.shop);
    if (!cityKey) {
      orphans.push(row);
      continue;
    }
    let bucket = buckets.get(cityKey);
    if (!bucket) {
      bucket = { id: cityKey, shops: [], sumLat: 0, sumLon: 0 };
      buckets.set(cityKey, bucket);
    }
    bucket.shops.push(row.shop);
    bucket.sumLat += row.coord.latitude;
    bucket.sumLon += row.coord.longitude;
  }

  const named = [...buckets.values()].map((bucket) => ({
    bucket,
    lat: bucket.sumLat / bucket.shops.length,
    lon: bucket.sumLon / bucket.shops.length,
  }));
  const absorbRadius = Math.max(geoCell, CITY_FALLBACK_CELL_DEG);

  for (const row of orphans) {
    let best = null;
    let bestDist = Infinity;
    for (const namedRow of named) {
      const dist = Math.hypot(
        row.coord.latitude - namedRow.lat,
        row.coord.longitude - namedRow.lon
      );
      if (dist < bestDist) {
        bestDist = dist;
        best = namedRow;
      }
    }
    if (best && bestDist <= absorbRadius) {
      best.bucket.shops.push(row.shop);
      best.bucket.sumLat += row.coord.latitude;
      best.bucket.sumLon += row.coord.longitude;
      continue;
    }
    const id = geoFallbackKey(row.coord, geoCell);
    let bucket = buckets.get(id);
    if (!bucket) {
      bucket = { id, shops: [], sumLat: 0, sumLon: 0 };
      buckets.set(id, bucket);
    }
    bucket.shops.push(row.shop);
    bucket.sumLat += row.coord.latitude;
    bucket.sumLon += row.coord.longitude;
  }

  return bucketsToItems(buckets);
}

function bucketsToItems(buckets) {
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

/**
 * Selected shop must remain a mounted pin across zoom (sheet card ↔ map).
 */
export function ensureSelectedShopMarker(items, selectedShop) {
  const list = Array.isArray(items) ? items : [];
  if (!selectedShop || !shopMapCoordinate(selectedShop)) return list;
  const selectedId = selectedShop.list_id || `shop-${selectedShop.id}`;
  const without = list.filter((item) => {
    if (item.type !== 'shop') return true;
    const id = item.shop?.list_id || `shop-${item.shop?.id}`;
    return id !== selectedId;
  });
  return [{ type: 'shop', shop: selectedShop }, ...without];
}

/**
 * ~5 km — keep neighbors of the selection mounted while the camera is still
 * street-tight or the first zoom-out frame has not synced viewport yet.
 */
/** ~8 km — keep Vrabnitsa/adjacent quarters when Toshko (Nadezhda) is selected. */
export const SELECTED_NEIGHBOR_RADIUS_DEG = 0.07;

/**
 * Inject nearby pins around the selection (pin mode only), but ONLY if they
 * still fall in the padded camera frame. Filling 48 off-screen neighbors of
 * Toshko while the camera sits on Mirovyane left MapKit painting 1 icon.
 */
export function ensureNearbyShopMarkers(
  items,
  allShops,
  selectedShop,
  radiusDeg = SELECTED_NEIGHBOR_RADIUS_DEG,
  region = null
) {
  const withSelected = ensureSelectedShopMarker(items, selectedShop);
  if (!selectedShop) return withSelected;
  const selectedCoord = shopMapCoordinate(selectedShop);
  if (!selectedCoord) return withSelected;
  if (withSelected.some((item) => item.type === 'cluster')) return withSelected;

  const radius = Number.isFinite(radiusDeg) && radiusDeg > 0
    ? radiusDeg
    : SELECTED_NEIGHBOR_RADIUS_DEG;
  const latDelta = parseShopCoordinate(region?.latitudeDelta);
  const padBounds = region
    ? regionBounds(region, markerViewportPad(latDelta || 0.1))
    : null;
  const present = new Set();
  for (const item of withSelected) {
    if (item.type !== 'shop') continue;
    const id = item.shop?.list_id || (item.shop?.id != null ? `shop-${item.shop.id}` : null);
    if (id) present.add(String(id));
  }

  const extras = [];
  for (const shop of allShops || []) {
    const id = shop?.list_id || (shop?.id != null ? `shop-${shop.id}` : null);
    if (!id || present.has(String(id))) continue;
    const coord = shopMapCoordinate(shop);
    if (!coord) continue;
    if (padBounds && !inBounds(coord, padBounds)) continue;
    const dist = Math.hypot(
      coord.latitude - selectedCoord.latitude,
      coord.longitude - selectedCoord.longitude
    );
    if (dist > radius) continue;
    extras.push({ type: 'shop', shop });
    present.add(String(id));
  }

  const shopCount = withSelected.filter((item) => item.type === 'shop').length;
  const room = Math.max(0, MAPKIT_SAFE_PIN_COUNT - shopCount);
  if (!extras.length || room <= 0) return withSelected;
  extras.sort((a, b) => {
    const ca = shopMapCoordinate(a.shop);
    const cb = shopMapCoordinate(b.shop);
    const da = Math.hypot(
      ca.latitude - selectedCoord.latitude,
      ca.longitude - selectedCoord.longitude
    );
    const db = Math.hypot(
      cb.latitude - selectedCoord.latitude,
      cb.longitude - selectedCoord.longitude
    );
    return da - db;
  });
  return ensureSelectedShopMarker(
    [...withSelected, ...extras.slice(0, room)],
    selectedShop
  );
}

/**
 * Drop geographic outliers so one bad geocode cannot yank the camera
 * to country/Europe when expanding a city cluster (~178).
 * Keep points within ~40 km of the median; fall back if too few remain.
 */
export function trimCoordinateOutliers(coords, maxDistDeg = 0.36) {
  const list = Array.isArray(coords) ? coords.filter(
    (c) => c && Number.isFinite(c.latitude) && Number.isFinite(c.longitude)
  ) : [];
  if (list.length < 8) return list;
  const lats = list.map((c) => c.latitude).sort((a, b) => a - b);
  const lons = list.map((c) => c.longitude).sort((a, b) => a - b);
  const mid = Math.floor(list.length / 2);
  const latMed = list.length % 2 ? lats[mid] : (lats[mid - 1] + lats[mid]) / 2;
  const lonMed = list.length % 2 ? lons[mid] : (lons[mid - 1] + lons[mid]) / 2;
  const radius = Number.isFinite(maxDistDeg) && maxDistDeg > 0 ? maxDistDeg : 0.36;
  const kept = list.filter(
    (c) => Math.hypot(c.latitude - latMed, c.longitude - lonMed) <= radius
  );
  if (kept.length < Math.max(8, Math.floor(list.length * 0.5))) return list;
  return kept;
}

/**
 * Camera region that expands a cluster into individual pins.
 * Always ZOOM IN to a metro frame below CLUSTER_EXIT_DELTA — never widen
 * past that (fitToCoordinates over every child + one bad geocode used to
 * zoom the user back out to country/Europe).
 */
export function regionForClusterShops(shops, fallback) {
  const coords = [];
  for (const shop of shops || []) {
    const coord = shopMapCoordinate(shop);
    if (coord) coords.push(coord);
  }
  if (!coords.length) return fallback || null;
  const use = trimCoordinateOutliers(coords);
  const lats = use.map((c) => c.latitude).sort((a, b) => a - b);
  const lons = use.map((c) => c.longitude).sort((a, b) => a - b);
  const minLat = lats[0];
  const maxLat = lats[lats.length - 1];
  const minLon = lons[0];
  const maxLon = lons[lons.length - 1];
  const mid = Math.floor(use.length / 2);
  const latCenter = use.length % 2
    ? lats[mid]
    : (lats[mid - 1] + lats[mid]) / 2;
  const lonCenter = use.length % 2
    ? lons[mid]
    : (lons[mid - 1] + lons[mid]) / 2;
  // Neighborhood padding under PIN_MODE_MAX_DELTA (pins, not city overview).
  const spanLat = Math.max((maxLat - minLat) * 1.35, 0.12);
  const spanLon = Math.max((maxLon - minLon) * 1.35, 0.14);
  const maxDelta = PIN_MODE_MAX_DELTA - 0.02;
  return {
    latitude: latCenter,
    longitude: lonCenter,
    latitudeDelta: Math.min(spanLat, maxDelta),
    longitudeDelta: Math.min(spanLon, maxDelta),
  };
}

/** Street-ish frame for a selected shop (pin stays above the sheet). */
export function regionForSelectedShop(shop, fallbackDelta = 0.035) {
  const coord = shopMapCoordinate(shop);
  if (!coord) return null;
  const delta = Number.isFinite(fallbackDelta) && fallbackDelta > 0 ? fallbackDelta : 0.035;
  return {
    latitude: coord.latitude,
    longitude: coord.longitude,
    latitudeDelta: Math.min(Math.max(delta, 0.02), 0.12),
    longitudeDelta: Math.min(Math.max(delta, 0.02), 0.12),
  };
}
