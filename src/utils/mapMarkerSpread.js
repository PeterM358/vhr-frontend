/** ~9 m per step — separates overlapping shop pins. */
const OFFSET_STEP = 0.00008;
/** Keep shop pins off the you-are-here beacon (~130 m). */
const USER_CLEAR_DEG = 0.0012;

/**
 * Data soft-radius when fetching nearby shops (not the camera frame).
 * Wider than the first-open camera so sheet/list still has regional context.
 */
export const DEFAULT_NEARBY_RADIUS_KM = 200;

/**
 * First-open / GPS camera — metro around the user (~Sofia region).
 * Was 200 km via DEFAULT_NEARBY which painted Serbia/Greece on iOS.
 */
export const FIRST_OPEN_RADIUS_KM = 35;

/** Locate: search nearest shops within this radius, then fit camera to ~50 of them. */
export const LOCATE_ME_RADIUS_KM = 30;
/** How many nearby pins Locate / category chips try to frame. */
export const LOCATE_ME_TARGET_SHOPS = 50;

/** Regional fallback when no user/city/shop anchor is available (Sofia, not global). */
export const SOFIA_FALLBACK_COORD = { latitude: 42.6977, longitude: 23.3219 };

/**
 * Floor for map latitude/longitude deltas.
 * Was 0.08 (~9 km) then 0.01 (~1.1 km) — both still snapped “zoom near me”
 * so the user could not isolate ~1–3 shops. Keep a tiny floor so invalid /
 * near-zero deltas cannot blank Android tiles.
 * ~0.0025 ≈ 280 m — still “few shops”, safer than street-max for MapKit.
 */
export const MIN_MAP_REGION_DELTA = 0.01; // restored conservative floor (~1.1 km) — Dec-11 look

/** Cap so zoom-out can cover continental Europe (~80° span). */
export const MAX_MAP_REGION_DELTA = 80;

function nearlySame(aLat, aLon, bLat, bLon) {
  return Math.abs(aLat - bLat) < 0.00025 && Math.abs(aLon - bLon) < 0.00025;
}

export function parseShopCoordinate(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function isValidMapCoordinate(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return false;
  if (Math.abs(lat) < 0.0001 && Math.abs(lon) < 0.0001) return false;
  return true;
}

function normalizeLatLonPair(lat, lon) {
  let nextLat = parseShopCoordinate(lat);
  let nextLon = parseShopCoordinate(lon);
  if (nextLat == null || nextLon == null) return null;
  // Common data-entry mistake for Bulgaria: lon ~23 stored as latitude.
  if (nextLat >= 20 && nextLat <= 30 && nextLon >= 41 && nextLon <= 45) {
    [nextLat, nextLon] = [nextLon, nextLat];
  }
  if (!isValidMapCoordinate(nextLat, nextLon)) return null;
  return { latitude: nextLat, longitude: nextLon };
}

/**
 * Resolve marker / bounds coordinates from a shop row (spread offsets included).
 */
export function shopMapCoordinate(shop) {
  if (!shop) return null;
  return normalizeLatLonPair(
    shop.displayLatitude ?? shop.latitude,
    shop.displayLongitude ?? shop.longitude
  );
}

function clampRegionDelta(value, fallback = MIN_MAP_REGION_DELTA) {
  const n = Number(value);
  // Invalid → fallback. Below MIN → clamp to MIN (never replace with a larger city-scale delta).
  if (!Number.isFinite(n)) return fallback;
  if (n < MIN_MAP_REGION_DELTA) return MIN_MAP_REGION_DELTA;
  return Math.min(n, MAX_MAP_REGION_DELTA);
}

export function regionDeltaForRadiusKm(radiusKm, atLatitude = SOFIA_FALLBACK_COORD.latitude) {
  const safeRadius = Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm : DEFAULT_NEARBY_RADIUS_KM;
  const diameterKm = safeRadius * 2;
  const latDelta = diameterKm / 111;
  const cosLat = Math.cos((atLatitude * Math.PI) / 180);
  const lonDelta = cosLat > 0.01 ? diameterKm / (111 * cosLat) : latDelta;
  return {
    latitudeDelta: clampRegionDelta(latDelta),
    longitudeDelta: clampRegionDelta(lonDelta),
  };
}

export function resolveDiscoveryMapAnchor(userLocation, matchedCity, shops) {
  if (userLocation && Array.isArray(userLocation)) {
    const coord = normalizeLatLonPair(userLocation[0], userLocation[1]);
    if (coord) return coord;
  }
  if (matchedCity) {
    const coord = shopMapCoordinate(matchedCity);
    if (coord) return coord;
  }
  for (const shop of shops || []) {
    const coord = shopMapCoordinate(shop);
    if (coord) return coord;
  }
  return { ...SOFIA_FALLBACK_COORD };
}

/**
 * Slightly offset markers that sit on top of each other or on the user dot.
 */
export function spreadShopMarkersForMap(shops, userLocation) {
  const placed = [];
  const spread = [];
  for (const shop of shops || []) {
    const base = normalizeLatLonPair(shop.latitude, shop.longitude);
    if (!base) {
      if (__DEV__) {
        console.warn(
          `[map-data] excluded_invalid_marker id=${shop?.list_id || shop?.id} lat=${shop?.latitude} lon=${shop?.longitude}`
        );
      }
      continue;
    }
    let lat = base.latitude;
    let lon = base.longitude;
    let n = 0;
    const onUserBeacon = () => {
      if (!userLocation) return false;
      return (
        Math.abs(lat - userLocation.latitude) < USER_CLEAR_DEG
        && Math.abs(lon - userLocation.longitude) < USER_CLEAR_DEG
      );
    };
    const collides = () => {
      if (onUserBeacon()) return true;
      return placed.some((p) => nearlySame(lat, lon, p.lat, p.lon));
    };
    while (collides() && n < 24) {
      n += 1;
      // Push radially away from the user so the HUD chip stays readable.
      if (userLocation && onUserBeacon()) {
        const dLat = base.latitude - userLocation.latitude;
        const dLon = base.longitude - userLocation.longitude;
        const len = Math.hypot(dLat, dLon) || 1e-6;
        const push = USER_CLEAR_DEG * (1.05 + n * 0.08);
        lat = userLocation.latitude + (dLat / len) * push;
        lon = userLocation.longitude + (dLon / len) * push;
      } else {
        lat = base.latitude + n * OFFSET_STEP;
        lon = base.longitude + n * OFFSET_STEP * 0.65;
      }
    }
    placed.push({ lat, lon });
    spread.push({ ...shop, displayLatitude: lat, displayLongitude: lon });
  }
  return spread;
}

export function regionForMapPoints(points, { userLocation = null } = {}) {
  const coords = points.map(shopMapCoordinate).filter(Boolean);
  if (!coords.length) return null;

  if (userLocation) {
    const userLat = parseShopCoordinate(userLocation.latitude ?? userLocation[0]);
    const userLon = parseShopCoordinate(userLocation.longitude ?? userLocation[1]);
    if (userLat != null && userLon != null) {
      coords.push({ latitude: userLat, longitude: userLon });
    }
  }

  const lats = coords.map((c) => c.latitude);
  const lons = coords.map((c) => c.longitude);
  const latSpan = Math.max(...lats) - Math.min(...lats);
  const lonSpan = Math.max(...lons) - Math.min(...lons);
  return {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitude: (Math.min(...lons) + Math.max(...lons)) / 2,
    latitudeDelta: clampRegionDelta(latSpan + 0.04),
    longitudeDelta: clampRegionDelta(lonSpan + 0.04),
  };
}

function haversineKmSimple(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2
    + Math.cos((lat1 * Math.PI) / 180)
      * Math.cos((lat2 * Math.PI) / 180)
      * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Frame the user + up to `maxShops` nearest shops (Locate / category chips).
 * Caps zoom so we zoom *in* toward the user, not out to Pernik/EU.
 */
export function regionForNearbyShopChoice(
  shops,
  userLocation,
  {
    maxShops = LOCATE_ME_TARGET_SHOPS,
    maxRadiusKm = LOCATE_ME_RADIUS_KM,
    maxDelta = 0.22,
    minDelta = 0.06,
  } = {}
) {
  const userLat = parseShopCoordinate(
    Array.isArray(userLocation) ? userLocation[0] : userLocation?.latitude
  );
  const userLon = parseShopCoordinate(
    Array.isArray(userLocation) ? userLocation[1] : userLocation?.longitude
  );
  if (userLat == null || userLon == null) return null;

  const scored = [];
  for (const shop of shops || []) {
    const coord = shopMapCoordinate(shop);
    if (!coord) continue;
    const km = haversineKmSimple(userLat, userLon, coord.latitude, coord.longitude);
    if (km > maxRadiusKm) continue;
    scored.push({ shop, km });
  }
  scored.sort((a, b) => a.km - b.km);
  const picked = scored.slice(0, Math.max(1, maxShops));

  if (!picked.length) {
    return {
      latitude: userLat,
      longitude: userLon,
      ...regionDeltaForRadiusKm(Math.min(12, maxRadiusKm), userLat),
    };
  }

  // Frame by the Nth nearest shop distance (not tight bbox) so ~50 pins stay
  // on screen — dense Sofia seed used to collapse Locate to a street strip.
  const farthestKm = picked[picked.length - 1].km;
  const radiusKm = Math.min(
    maxRadiusKm,
    Math.max(12, farthestKm * 1.2)
  );
  const deltas = regionDeltaForRadiusKm(radiusKm, userLat);
  return {
    latitude: userLat,
    longitude: userLon,
    latitudeDelta: Math.min(maxDelta, Math.max(minDelta, deltas.latitudeDelta)),
    longitudeDelta: Math.min(maxDelta, Math.max(minDelta, deltas.longitudeDelta)),
  };
}

/**
 * Nearby-first initial region — centers on user/city/first shop, never fits all markers globally.
 * @param {Array} shops normalized shop rows
 * @param {{ userLocation?: [number, number] | null, matchedCity?: object | null, nearbyRadiusKm?: number }} options
 */
export function buildDiscoveryMapRegion(
  shops,
  { userLocation = null, matchedCity = null, nearbyRadiusKm = FIRST_OPEN_RADIUS_KM } = {}
) {
  const anchor = resolveDiscoveryMapAnchor(userLocation, matchedCity, shops);
  return {
    ...anchor,
    ...regionDeltaForRadiusKm(nearbyRadiusKm, anchor.latitude),
  };
}

/** Map region for a matched discovery city (API row or slug fallback). */
export function resolveCityMapRegion(city, nearbyRadiusKm = FIRST_OPEN_RADIUS_KM) {
  if (!city) return null;
  const coord = shopMapCoordinate(city);
  const slug = String(city.slug_en || city.slug_bg || '').toLowerCase();
  const anchor = coord || (slug === 'sofia' ? { ...SOFIA_FALLBACK_COORD } : null);
  if (!anchor) return null;
  return {
    ...anchor,
    ...regionDeltaForRadiusKm(nearbyRadiusKm, anchor.latitude),
  };
}
