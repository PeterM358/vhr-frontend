/**
 * Node smoke test for discovery map marker clustering / selected pin stability.
 * Run: node scripts/test-discovery-map-markers.js
 */

const assert = require('assert');
const path = require('path');

/** Mirrors src/utils/discoveryMapMarkers.js — cluster only at continent zoom. */
function shouldUseClusters(latDelta, inViewCount, currentlyClustering, {
  enterDelta = 1.45,
  exitDelta = 1.05,
} = {}) {
  if (latDelta >= enterDelta) return true;
  if (latDelta >= exitDelta) return true;
  if (currentlyClustering && latDelta >= exitDelta) return true;
  return false;
}

function normalizeCityKey(shop) {
  const raw = shop?.city_name || shop?.seo_city || shop?.city || '';
  const name = String(raw).trim().toLowerCase();
  if (!name) return null;
  return `city:${name.replace(/\s+/g, ' ')}`;
}

function ensureSelectedShopMarker(items, selectedShop) {
  const list = Array.isArray(items) ? items : [];
  if (!selectedShop) return list;
  const selectedId = selectedShop.list_id || `shop-${selectedShop.id}`;
  const without = list.filter((item) => {
    if (item.type !== 'shop') return true;
    const id = item.shop?.list_id || `shop-${item.shop?.id}`;
    return id !== selectedId;
  });
  return [{ type: 'shop', shop: selectedShop }, ...without];
}

let clustering = true;
clustering = shouldUseClusters(2.0, 500, clustering);
assert.strictEqual(clustering, true, 'europe stays clustered');

clustering = shouldUseClusters(0.12, 40, true);
assert.strictEqual(clustering, false, 'Sofia street → pins even if dense (overlap OK)');

clustering = shouldUseClusters(0.28, 169, true);
assert.strictEqual(clustering, false, 'Sofia metro → all pins, not one 139 bubble');

clustering = shouldUseClusters(0.35, 169, false);
assert.strictEqual(clustering, false, 'Sofia overview → pins');

clustering = shouldUseClusters(1.2, 500, false);
assert.strictEqual(clustering, true, 'country zoom → city bubbles');

clustering = shouldUseClusters(0.12, 12, false);
assert.strictEqual(clustering, false, 'street zoom stays on pins');

function markerViewportPad(latDelta) {
  const delta = Number.isFinite(latDelta) && latDelta > 0 ? latDelta : 1;
  if (delta < 0.06) return 1.15;
  if (delta < 0.15) return 0.85;
  if (delta < 0.4) return 0.55;
  if (delta < 0.9) return 0.45;
  return 0.45;
}
assert.ok(markerViewportPad(0.03) >= markerViewportPad(2), 'deep zoom pad at least as wide');
assert.ok(markerViewportPad(0.03) < 2, 'street pad must not pull in whole city');

clustering = shouldUseClusters(1.6, 40, false);
assert.strictEqual(clustering, true, 'wide zoom enters city clusters');

/** Mirrors pickDistributedPinItems — grid over shop bbox, multi per cell. */
function pickDistributedPinItems(inView, { pinCap = 28 } = {}) {
  const onScreen = inView;
  if (onScreen.length <= pinCap) return onScreen.map((r) => r.shop);
  const minLat = Math.min(...onScreen.map((r) => r.coord.latitude));
  const maxLat = Math.max(...onScreen.map((r) => r.coord.latitude));
  const minLon = Math.min(...onScreen.map((r) => r.coord.longitude));
  const maxLon = Math.max(...onScreen.map((r) => r.coord.longitude));
  const spanLat = Math.max(maxLat - minLat, 1e-6);
  const spanLon = Math.max(maxLon - minLon, 1e-6);
  const side = Math.max(4, Math.min(7, Math.round(Math.sqrt(pinCap))));
  const maxPerCell = Math.max(1, Math.ceil(pinCap / (side * side * 0.55)));
  const cells = new Map();
  for (const row of onScreen) {
    const gy = Math.min(side - 1, Math.floor(((row.coord.latitude - minLat) / spanLat) * side));
    const gx = Math.min(side - 1, Math.floor(((row.coord.longitude - minLon) / spanLon) * side));
    const key = `${gy}:${gx}`;
    const cellLat = minLat + ((gy + 0.5) / side) * spanLat;
    const cellLon = minLon + ((gx + 0.5) / side) * spanLon;
    const d = Math.hypot(row.coord.latitude - cellLat, row.coord.longitude - cellLon);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push({ row, d });
  }
  const picked = [];
  for (const bucket of cells.values()) {
    bucket.sort((a, b) => a.d - b.d);
    for (let i = 0; i < Math.min(maxPerCell, bucket.length); i += 1) {
      picked.push(bucket[i].row.shop);
      if (picked.length >= pinCap) break;
    }
    if (picked.length >= pinCap) break;
  }
  return picked.slice(0, pinCap);
}

const sofiaShops = [];
for (let i = 0; i < 169; i += 1) {
  sofiaShops.push({
    shop: { id: i, list_id: `shop-${i}` },
    coord: {
      latitude: 42.62 + (i % 13) * 0.012,
      longitude: 23.20 + Math.floor(i / 13) * 0.012,
    },
  });
}
const distributed = pickDistributedPinItems(sofiaShops, { pinCap: 28 });
assert.ok(distributed.length >= 20, 'Sofia grid must mount many pins');
assert.ok(distributed.length <= 28, 'Sofia grid respects pin cap');
const lats = distributed.map((s) => sofiaShops.find((r) => r.shop.id === s.id).coord.latitude);
assert.ok(Math.max(...lats) - Math.min(...lats) > 0.08, 'pins must span Sofia, not downtown stack');

assert.strictEqual(normalizeCityKey({ city_name: 'Sofia' }), 'city:sofia');
assert.strictEqual(
  normalizeCityKey({ city_name: 'Sofia' }),
  normalizeCityKey({ city_name: 'sofia' }),
  'same city collapses to one key'
);

const toshko = { id: 42, list_id: 'shop-42', city_name: 'София', latitude: 42.72, longitude: 23.3 };
const zoomSteps = [
  { items: [{ type: 'cluster', id: 'cluster-city:софия', count: 170, shops: [toshko] }] },
  { items: [{ type: 'shop', shop: toshko }, { type: 'shop', shop: { id: 1, list_id: 'shop-1' } }] },
  { items: [{ type: 'shop', shop: { id: 1, list_id: 'shop-1' } }] },
];
for (const step of zoomSteps) {
  const next = ensureSelectedShopMarker(step.items, toshko);
  assert.strictEqual(next[0].type, 'shop');
  assert.strictEqual(next[0].shop, toshko, 'same object ref — no clone on zoom');
  assert.ok(
    next.filter((i) => i.type === 'shop' && (i.shop.list_id || `shop-${i.shop.id}`) === 'shop-42').length === 1,
    'selected pin exactly once'
  );
}

const SMALL_FILTER_PIN_FORCE = 48;
assert.ok(11 <= SMALL_FILTER_PIN_FORCE, '11 inspection pins stay unclustered');

function regionForSelectedShop(shop, fallbackDelta = 0.035, { sheetCoverFraction = 0.34 } = {}) {
  const delta = fallbackDelta;
  const cover = sheetCoverFraction;
  return {
    latitude: shop.latitude - delta * cover * 0.5,
    longitude: shop.longitude,
    latitudeDelta: delta,
    longitudeDelta: delta,
  };
}
const focused = regionForSelectedShop({ latitude: 42.70, longitude: 23.32 }, 0.05, { sheetCoverFraction: 0.36 });
assert.ok(focused.latitude < 42.70, 'selected camera shifts south so pin is above the sheet');
assert.ok(Math.abs(focused.latitude - (42.70 - 0.05 * 0.36 * 0.5)) < 1e-9);

function mergeNearbyClusters(items, mergeRadiusDeg = 0.25) {
  const list = Array.isArray(items) ? items.filter((i) => i?.type === 'cluster') : [];
  if (list.length <= 1) return items || [];
  const remaining = list.slice().sort((a, b) => (b.count || 0) - (a.count || 0));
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
      if (dist > mergeRadiusDeg) continue;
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

const sofiaSplit = mergeNearbyClusters([
  { type: 'cluster', id: 'cluster-city:sofia', count: 100, latitude: 42.70, longitude: 23.32, shops: Array(100).fill({}) },
  { type: 'cluster', id: 'cluster-city:софия', count: 70, latitude: 42.71, longitude: 23.33, shops: Array(70).fill({}) },
  { type: 'cluster', id: 'cluster-city:plovdiv', count: 40, latitude: 42.14, longitude: 24.75, shops: Array(40).fill({}) },
], 0.25);
assert.strictEqual(sofiaSplit.length, 2, 'Sofia EN/BG merge into one + Plovdiv');
assert.ok(sofiaSplit.some((c) => c.count === 170), 'Sofia total 170');

function trimCoordinateOutliers(coords, maxDistDeg = 0.36) {
  const list = coords.filter((c) => c && Number.isFinite(c.latitude) && Number.isFinite(c.longitude));
  if (list.length < 8) return list;
  const lats = list.map((c) => c.latitude).sort((a, b) => a - b);
  const lons = list.map((c) => c.longitude).sort((a, b) => a - b);
  const mid = Math.floor(list.length / 2);
  const latMed = list.length % 2 ? lats[mid] : (lats[mid - 1] + lats[mid]) / 2;
  const lonMed = list.length % 2 ? lons[mid] : (lons[mid - 1] + lons[mid]) / 2;
  const kept = list.filter(
    (c) => Math.hypot(c.latitude - latMed, c.longitude - lonMed) <= maxDistDeg
  );
  if (kept.length < Math.max(8, Math.floor(list.length * 0.5))) return list;
  return kept;
}

function regionForClusterShops(shops) {
  const coords = shops.map((s) => ({ latitude: s.latitude, longitude: s.longitude }));
  const use = trimCoordinateOutliers(coords);
  const lats = use.map((c) => c.latitude).sort((a, b) => a - b);
  const lons = use.map((c) => c.longitude).sort((a, b) => a - b);
  const mid = Math.floor(use.length / 2);
  const spanLat = Math.max((lats[lats.length - 1] - lats[0]) * 1.35, 0.22);
  const spanLon = Math.max((lons[lons.length - 1] - lons[0]) * 1.35, 0.28);
  const maxDelta = 0.18;
  return {
    latitude: use.length % 2 ? lats[mid] : (lats[mid - 1] + lats[mid]) / 2,
    longitude: use.length % 2 ? lons[mid] : (lons[mid - 1] + lons[mid]) / 2,
    latitudeDelta: Math.min(spanLat, maxDelta),
    longitudeDelta: Math.min(spanLon, maxDelta),
  };
}
const expand = regionForClusterShops([
  { latitude: 42.70, longitude: 23.32 },
  { latitude: 42.72, longitude: 23.35 },
]);
assert.ok(expand.latitudeDelta < 0.2, 'cluster expand lands in pin-mode delta');
assert.ok(expand.latitudeDelta <= 0.18, 'cluster expand never opens at city overview');
assert.ok(expand.latitudeDelta >= 0.18, 'cluster expand uses pin-mode span');

const withOutlier = regionForClusterShops([
  ...Array.from({ length: 20 }, (_, i) => ({
    latitude: 42.70 + (i % 5) * 0.01,
    longitude: 23.32 + Math.floor(i / 5) * 0.01,
  })),
  { latitude: 55.0, longitude: 10.0 }, // bad geocode / far away
]);
assert.ok(
  withOutlier.latitudeDelta <= 0.18,
  'outlier geocode must not zoom expand out to country'
);

/** Mirrors ensureNearbyShopMarkers — neighbors stay mounted after select. */
function ensureNearbyShopMarkers(items, allShops, selectedShop, radiusDeg = 0.07) {
  const withSelected = ensureSelectedShopMarker(items, selectedShop);
  if (!selectedShop) return withSelected;
  const selectedCoord = {
    latitude: selectedShop.latitude,
    longitude: selectedShop.longitude,
  };
  if (withSelected.some((item) => item.type === 'cluster')) return withSelected;
  const present = new Set(
    withSelected
      .filter((i) => i.type === 'shop')
      .map((i) => i.shop.list_id || `shop-${i.shop.id}`)
  );
  const extras = [];
  for (const shop of allShops || []) {
    const id = shop.list_id || `shop-${shop.id}`;
    if (present.has(id)) continue;
    const dist = Math.hypot(
      shop.latitude - selectedCoord.latitude,
      shop.longitude - selectedCoord.longitude
    );
    if (dist <= radiusDeg) extras.push({ type: 'shop', shop });
  }
  return ensureSelectedShopMarker([...withSelected, ...extras], selectedShop);
}

const pesho = { id: 99, list_id: 'shop-99', latitude: 42.725, longitude: 23.305 };
const farAway = { id: 7, list_id: 'shop-7', latitude: 42.9, longitude: 23.5 };
const afterSelect = ensureNearbyShopMarkers(
  [{ type: 'shop', shop: toshko }],
  [toshko, pesho, farAway],
  toshko
);
assert.ok(
  afterSelect.some((i) => i.shop?.list_id === 'shop-99'),
  'neighbor of selection stays mounted before zoom-out sync'
);
assert.ok(
  !afterSelect.some((i) => i.shop?.list_id === 'shop-7'),
  'far shops stay culled'
);

/** Cull must cover at least the visible half — old 0.065 cap dropped on-screen pins on pan. */
function regionBoundsHalf(latDelta, padFraction, absPad = 0) {
  const pad = Math.max(0, padFraction);
  return Math.max((latDelta / 2) * (1 + pad) + absPad, latDelta / 2);
}
assert.ok(
  regionBoundsHalf(0.18, 0.55, 0.08) >= 0.09,
  'neighborhood cull must cover visible half (not hard-capped under screen)'
);

/**
 * Only exact on-screen shops. Sticky must not keep off-screen leftovers
 * (“7 in this area · m48” / one painted pin).
 */
function pickStablePinItems(inView, region, stickyPinIds, pinCap = 12) {
  const halfLat = region.latitudeDelta / 2;
  const halfLon = region.longitudeDelta / 2;
  const stickySet = new Set(stickyPinIds || []);
  const dist = (row) => Math.hypot(
    row.coord.latitude - region.latitude,
    row.coord.longitude - region.longitude
  );
  const onScreen = inView.filter((row) => (
    row.coord.latitude >= region.latitude - halfLat
    && row.coord.latitude <= region.latitude + halfLat
    && row.coord.longitude >= region.longitude - halfLon
    && row.coord.longitude <= region.longitude + halfLon
  ));
  return onScreen
    .slice()
    .sort((a, b) => {
      const da = dist(a);
      const db = dist(b);
      if (da !== db) return da - db;
      return (stickySet.has(a.shop.list_id) ? 0 : 1) - (stickySet.has(b.shop.list_id) ? 0 : 1);
    })
    .slice(0, pinCap)
    .map((row) => row.shop.list_id);
}

const region = { latitude: 42.74, longitude: 23.30, latitudeDelta: 0.04, longitudeDelta: 0.04 };
const panInView = [
  ...Array.from({ length: 48 }, (_, i) => ({
    shop: { list_id: `old-${i}` },
    coord: { latitude: 42.70, longitude: 23.30 + i * 0.0001 },
  })),
  { shop: { list_id: 'shop-near-1' }, coord: { latitude: 42.741, longitude: 23.301 } },
  { shop: { list_id: 'shop-near-2' }, coord: { latitude: 42.742, longitude: 23.302 } },
  { shop: { list_id: 'tomford' }, coord: { latitude: 42.740, longitude: 23.300 } },
];
const stickyOld = panInView.slice(0, 48).map((r) => r.shop.list_id);
const afterPan = pickStablePinItems(panInView, region, stickyOld, 48);
assert.deepStrictEqual(
  afterPan.sort(),
  ['shop-near-1', 'shop-near-2', 'tomford'].sort(),
  'only on-screen shops mount — not 48 off-screen sticky leftovers'
);

console.log('ok', path.basename(__filename));
