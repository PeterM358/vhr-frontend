/**
 * Discovery markers — hierarchical country → city → pins.
 *
 * Europe / multi-country: one bubble per country (count = shops inside).
 * Expanded country (tap): city bubbles for that country; other countries stay
 * country bubbles even when nearby.
 * Focused city (tap / metro zoom): pins in that city; sibling cities stay
 * city bubbles.
 *
 * Marker cull uses a padded viewport so pinch zoom does not thrash membership
 * (remount → blank MapKit annotations).
 */

import { shopMapCoordinate, parseShopCoordinate } from './mapMarkerSpread';

/** Leave city clusters below this (~ metro / city span). */
export const CLUSTER_EXIT_DELTA = 0.85;

/** Enter city clusters above this (hysteresis). */
export const CLUSTER_ENTER_DELTA = 1.15;

/** Above this → country bubbles (Europe / multi-country frame). */
export const COUNTRY_ENTER_DELTA = 3.2;

/** Zoomed out past this clears sticky country expansion. */
export const COUNTRY_COLLAPSE_DELTA = 5.5;

/**
 * Focused-city pins collapse back to city bubbles above this.
 * Was 0.95 — Android mapPadding often reports FIRST_OPEN (~0.63) as ≥1.0 and
 * cleared Sofia sticky → Browse showed only purple clusters (m4C) until SOF.
 */
export const CITY_PIN_EXIT_DELTA = 1.45;

/** Max individual Marker views once zoomed into a city (MapKit remount budget). */
export const MAX_INDIVIDUAL_MARKERS = 140;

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
export const MAPKIT_SAFE_PIN_COUNT = 120;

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

/** Display / ISO aliases → ISO2 lowercase for country buckets. */
const COUNTRY_ALIASES = {
  bg: 'bg',
  bulgaria: 'bg',
  'българия': 'bg',
  de: 'de',
  germany: 'de',
  deutschland: 'de',
  'германия': 'de',
  fr: 'fr',
  france: 'fr',
  'франция': 'fr',
  be: 'be',
  belgium: 'be',
  nl: 'nl',
  netherlands: 'nl',
  pl: 'pl',
  poland: 'pl',
  cz: 'cz',
  'czech republic': 'cz',
  czechia: 'cz',
  ro: 'ro',
  romania: 'ro',
  'румъния': 'ro',
  rs: 'rs',
  serbia: 'rs',
  'сърбия': 'rs',
  gr: 'gr',
  greece: 'gr',
  'гърция': 'gr',
  mk: 'mk',
  'north macedonia': 'mk',
  macedonia: 'mk',
  tr: 'tr',
  turkey: 'tr',
  'türkiye': 'tr',
  at: 'at',
  austria: 'at',
  hu: 'hu',
  hungary: 'hu',
  it: 'it',
  italy: 'it',
  es: 'es',
  spain: 'es',
  uk: 'gb',
  gb: 'gb',
  'united kingdom': 'gb',
};

export function normalizeCountryKey(shop) {
  const code = String(shop?.country_code || shop?.country_iso2 || '')
    .trim()
    .toLowerCase();
  if (code && COUNTRY_ALIASES[code]) return COUNTRY_ALIASES[code];
  if (code.length === 2) return code;
  const name = String(shop?.country_name || shop?.seo_country || shop?.country || '')
    .trim()
    .toLowerCase();
  if (name && COUNTRY_ALIASES[name]) return COUNTRY_ALIASES[name];
  if (name) return `name:${name}`;
  return null;
}

export function normalizeCitySlug(shop) {
  const raw = shop?.city_name || shop?.seo_city || shop?.city || '';
  const name = String(raw).trim().toLowerCase().replace(/\s+/g, ' ');
  if (!name) return null;
  return CITY_ALIASES[name] || name;
}

/**
 * First-open / locate: seed sticky hierarchy so Browse shows city pins
 * immediately (no need to tap SOF). Soft-default Sofia when coords match.
 */
export function inferDiscoveryHierarchy(coords, cityName = null, countryCode = null) {
  const cityRaw = String(cityName || '').trim().toLowerCase().replace(/\s+/g, ' ');
  let cityKey = cityRaw ? (CITY_ALIASES[cityRaw] || cityRaw) : null;
  let countryKey = null;
  const code = String(countryCode || '').trim().toLowerCase();
  if (code && COUNTRY_ALIASES[code]) countryKey = COUNTRY_ALIASES[code];
  else if (code.length === 2) countryKey = code;

  const lat = Number(coords?.[0] ?? coords?.latitude);
  const lon = Number(coords?.[1] ?? coords?.longitude);
  if (Number.isFinite(lat) && Number.isFinite(lon)) {
    // Sofia metro box — soft BG default camera.
    if (Math.hypot(lat - 42.6977, lon - 23.3219) < 0.45) {
      cityKey = cityKey || 'sofia';
      countryKey = countryKey || 'bg';
    }
  }
  if (cityKey && !countryKey) {
    // Major BG cities → BG when country missing from IP/GPS.
    if (['sofia', 'plovdiv', 'varna', 'burgas', 'ruse'].includes(cityKey)) {
      countryKey = 'bg';
    }
  }
  return { countryKey, cityKey };
}

function normalizeCityKey(shop) {
  const slug = normalizeCitySlug(shop);
  return slug ? `city:${slug}` : null;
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
  const selectedId = options.selectedListId != null ? String(options.selectedListId) : '';
  const byDistThenSticky = (a, b) => {
    const aSel = shopRowId(a) === selectedId ? 0 : 1;
    const bSel = shopRowId(b) === selectedId ? 0 : 1;
    if (aSel !== bSel) return aSel - bSel;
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
    ? rows.filter((row) => {
      const id = shopRowId(row);
      if (selectedId && id === selectedId) return true;
      return inBounds(row.coord, visibleBounds);
    })
    : rows;

  const picked = onScreen
    .slice()
    .sort(byDistThenSticky)
    .slice(0, pinCap)
    .map(({ shop }) => ({ type: 'shop', shop }));

  if (selectedId && !picked.some((item) => shopRowId({ shop: item.shop }) === selectedId)) {
    const selectedRow = rows.find((row) => shopRowId(row) === selectedId);
    if (selectedRow) {
      picked.unshift({ type: 'shop', shop: selectedRow.shop });
      if (picked.length > pinCap) picked.pop();
    }
  }
  return picked;
}

/**
 * Resolve sticky hierarchy against the current camera.
 * Zooming far out clears expansions so Europe returns to country bubbles.
 */
export function resolveHierarchyKeys(latDelta, expandedCountryKey, focusedCityKey) {
  const delta = Number.isFinite(latDelta) ? latDelta : COUNTRY_ENTER_DELTA;
  let country = expandedCountryKey ? String(expandedCountryKey).toLowerCase() : null;
  let city = focusedCityKey ? String(focusedCityKey).toLowerCase() : null;

  // Continent / far Europe — always country bubbles; clear sticky expand.
  if (delta >= COUNTRY_COLLAPSE_DELTA || delta >= COUNTRY_ENTER_DELTA) {
    return { countryKey: null, cityKey: null, mode: 'country' };
  }

  if (city && delta >= CITY_PIN_EXIT_DELTA) {
    city = null;
  }

  // Sticky expanded country (after tap) → cities or focused-city pins.
  if (country) {
    return {
      countryKey: country,
      cityKey: city,
      mode: city && delta < CITY_PIN_EXIT_DELTA ? 'pins' : 'city',
    };
  }

  // Mid zoom without sticky country → city bubbles.
  if (delta >= CLUSTER_EXIT_DELTA) {
    return { countryKey: null, cityKey: null, mode: 'city' };
  }
  return { countryKey: null, cityKey: null, mode: 'pins' };
}

function tagClusterLevel(items, level) {
  return (items || []).map((item) => (
    item?.type === 'cluster' ? { ...item, level } : item
  ));
}

/**
 * @param {object[]} shops
 * @param {object|null} region
 * @param {{ clustering?: boolean, mapHeightPx?: number, stickyPinIds?: string[],
 *   forcePins?: boolean, pinCap?: number, expandedCountryKey?: string|null,
 *   focusedCityKey?: string|null }} [options]
 */
export function buildDiscoveryMapMarkerItems(shops, region, options = {}) {
  const list = Array.isArray(shops) ? shops : [];
  if (!list.length) return { items: [], clustering: false, inViewCount: 0 };

  const latDelta = parseShopCoordinate(region?.latitudeDelta) || CLUSTER_ENTER_DELTA;
  const bounds = regionBounds(region, markerViewportPad(latDelta));
  const inView = [];
  for (const shop of list) {
    const coord = shopMapCoordinate(shop);
    if (!coord) continue;
    if (bounds && !inBounds(coord, bounds)) continue;
    inView.push({ shop, coord });
  }

  const pinCap = Number.isFinite(options.pinCap) ? options.pinCap : MAPKIT_SAFE_PIN_COUNT;
  const pinOpts = {
    pinCap,
    stickyPinIds: options.stickyPinIds,
    selectedListId: options.selectedListId,
    bottomCoverFraction: options.bottomCoverFraction,
    topCoverFraction: options.topCoverFraction,
  };

  // forcePins: category PNG pins only, never count clusters.
  // Small filters (Гуми 32 / Преглед 11): mount every pin — viewport cull
  // remounts blanked MapKit icons on every zoom/pan.
  if (options.forcePins) {
    if (list.length <= pinCap) {
      const items = [];
      for (const shop of list) {
        if (!shopMapCoordinate(shop)) continue;
        items.push({ type: 'shop', shop });
      }
      return {
        clustering: false,
        inViewCount: items.length,
        items,
        hierarchy: { mode: 'pins', countryKey: null, cityKey: null },
      };
    }
    return {
      clustering: false,
      inViewCount: inView.length,
      items: pickStablePinItems(inView, region, pinOpts),
      hierarchy: { mode: 'pins', countryKey: null, cityKey: null },
    };
  }

  const hierarchy = resolveHierarchyKeys(
    latDelta,
    options.expandedCountryKey,
    options.focusedCityKey
  );

  // Europe / multi-country: one bubble per country.
  if (hierarchy.mode === 'country' || (!hierarchy.countryKey && latDelta >= COUNTRY_ENTER_DELTA)) {
    let items = tagClusterLevel(bucketizeByCountry(inView), 'country');
    if (items.length > MAX_CLUSTER_MARKERS) {
      items = mergeNearbyClusters(items, Math.max(2.5, latDelta * 0.12)).map((item) => ({
        ...item,
        level: 'country',
      }));
    }
    return {
      clustering: true,
      inViewCount: inView.length,
      items,
      hierarchy: { ...hierarchy, mode: 'country' },
    };
  }

  // Focused city pins (sticky), even when country_code is still missing on pins API.
  if (hierarchy.mode === 'pins' && hierarchy.cityKey) {
    const focusCity = hierarchy.cityKey;
    const focusCountry = hierarchy.countryKey;
    const cityRows = [];
    const siblingRows = [];
    const otherCountryRows = [];
    for (const row of inView) {
      const slug = normalizeCitySlug(row.shop);
      const country = normalizeCountryKey(row.shop);
      if (slug === focusCity) {
        cityRows.push(row);
        continue;
      }
      if (focusCountry && country && country !== focusCountry) {
        otherCountryRows.push(row);
        continue;
      }
      siblingRows.push(row);
    }
    const pins = pickStablePinItems(cityRows.length ? cityRows : inView, region, pinOpts);
    const siblingClusters = tagClusterLevel(
      mergeNearbyClusters(bucketizeByCity(siblingRows), 0.35),
      'city'
    );
    const otherItems = tagClusterLevel(bucketizeByCountry(otherCountryRows), 'country');
    return {
      clustering: siblingClusters.length > 0 || otherItems.length > 0,
      inViewCount: inView.length,
      items: [...otherItems, ...siblingClusters, ...pins].slice(0, MAX_CLUSTER_MARKERS + pinCap),
      hierarchy,
    };
  }

  // Expanded country: city bubbles inside + country bubbles for everyone else.
  if (hierarchy.countryKey) {
    const focusKey = hierarchy.countryKey;
    const inCountry = [];
    const otherCountries = [];
    let knownCountryRows = 0;
    for (const row of inView) {
      const key = normalizeCountryKey(row.shop);
      if (key) knownCountryRows += 1;
      if (key === focusKey) inCountry.push(row);
      else otherCountries.push(row);
    }
    // Pins API without country_code yet → treat all in-view as the expanded country.
    const citySource = knownCountryRows > 0 ? inCountry : inView;
    const otherItems = knownCountryRows > 0
      ? tagClusterLevel(bucketizeByCountry(otherCountries), 'country')
      : [];

    let cityItems = tagClusterLevel(
      mergeNearbyClusters(bucketizeByCity(citySource), Math.max(0.35, latDelta * 0.06)),
      'city'
    );
    if (cityItems.length + otherItems.length > MAX_CLUSTER_MARKERS) {
      cityItems = cityItems.slice(0, Math.max(8, MAX_CLUSTER_MARKERS - otherItems.length));
    }
    return {
      clustering: true,
      inViewCount: inView.length,
      items: [...otherItems, ...cityItems],
      hierarchy: { ...hierarchy, mode: 'city' },
    };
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
      items: pickStablePinItems(inView, region, pinOpts),
      hierarchy: { ...hierarchy, mode: 'pins' },
    };
  }

  const useCity = shouldUseCityBuckets(latDelta);
  let cell = useCity ? CITY_FALLBACK_CELL_DEG : clusterCellForDelta(latDelta, options.mapHeightPx);
  let items = useCity ? bucketizeByCity(inView, cell) : bucketizeByGeo(inView, cell);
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
  items = tagClusterLevel(items, useCity ? 'city' : 'geo');

  return {
    clustering: true,
    inViewCount: inView.length,
    items,
    hierarchy: { ...hierarchy, mode: useCity ? 'city' : 'geo' },
  };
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

function bucketizeByCountry(inView) {
  const buckets = new Map();
  for (const row of inView) {
    const countryKey = normalizeCountryKey(row.shop) || geoFallbackKey(row.coord, 4);
    const id = countryKey.startsWith('geo:') ? countryKey : `country:${countryKey}`;
    let bucket = buckets.get(id);
    if (!bucket) {
      bucket = { id, shops: [], sumLat: 0, sumLon: 0, countryKey };
      buckets.set(id, bucket);
    }
    bucket.shops.push(row.shop);
    bucket.sumLat += row.coord.latitude;
    bucket.sumLon += row.coord.longitude;
  }
  return bucketsToItems(buckets).map((item) => ({
    ...item,
    level: 'country',
    countryKey: String(item.id || '')
      .replace(/^cluster-/, '')
      .replace(/^country:/, ''),
  }));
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
 * Camera region that expands a cluster.
 * - country → country frame (city bubbles next)
 * - city → metro frame below CLUSTER_EXIT_DELTA (pins next)
 * Never widen past the level max (one bad geocode must not yank to Europe).
 */
export function regionForClusterShops(shops, fallback, { level = 'city' } = {}) {
  const coords = [];
  for (const shop of shops || []) {
    const coord = shopMapCoordinate(shop);
    if (coord) coords.push(coord);
  }
  if (!coords.length) return fallback || null;
  const use = level === 'country'
    ? trimCoordinateOutliers(coords, 4.5)
    : trimCoordinateOutliers(coords);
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

  if (level === 'country') {
    const spanLat = Math.max((maxLat - minLat) * 1.25, 1.6);
    const spanLon = Math.max((maxLon - minLon) * 1.25, 1.8);
    const maxDelta = COUNTRY_ENTER_DELTA - 0.15;
    return {
      latitude: latCenter,
      longitude: lonCenter,
      latitudeDelta: Math.min(spanLat, maxDelta),
      longitudeDelta: Math.min(spanLon, maxDelta),
    };
  }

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

/**
 * Street-ish frame for a selected shop.
 * Camera is shifted south so the pin sits in the map face *above* the preview
 * sheet — centering on the shop puts the icon under the card (looks “gone”).
 */
export function regionForSelectedShop(shop, fallbackDelta = 0.035, { sheetCoverFraction = 0.34 } = {}) {
  const coord = shopMapCoordinate(shop);
  if (!coord) return null;
  const delta = Math.min(Math.max(
    Number.isFinite(fallbackDelta) && fallbackDelta > 0 ? fallbackDelta : 0.035,
    0.02
  ), 0.12);
  const cover = Math.min(0.55, Math.max(0, Number(sheetCoverFraction) || 0));
  return {
    latitude: coord.latitude - delta * cover * 0.5,
    longitude: coord.longitude,
    latitudeDelta: delta,
    longitudeDelta: delta,
  };
}
