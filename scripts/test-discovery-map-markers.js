/**
 * Node smoke test for discovery map marker clustering / cull.
 * Run: node scripts/test-discovery-map-markers.js
 */

const assert = require('assert');
const path = require('path');

function shouldUseClusters(latDelta, inViewCount, currentlyClustering, {
  exitDelta = 0.85,
  enterDelta = 1.15,
  maxIndividual = 140,
} = {}) {
  if (inViewCount > maxIndividual && latDelta >= exitDelta * 0.5) return true;
  if (currentlyClustering) return latDelta >= exitDelta;
  return latDelta >= enterDelta;
}

function clusterCellForDelta(latDelta, mapHeightPx = 640, { minCell = 0.022, radiusPx = 72 } = {}) {
  const delta = Number.isFinite(latDelta) && latDelta > 0 ? latDelta : 1.15;
  const height = Number.isFinite(mapHeightPx) && mapHeightPx > 0 ? mapHeightPx : 640;
  return Math.max(delta * (radiusPx / height), minCell);
}

let clustering = true;
clustering = shouldUseClusters(2.0, 500, clustering);
assert.strictEqual(clustering, true, 'europe stays clustered');

// City zoom must be pins (web-like), not Veversal bubbles.
clustering = shouldUseClusters(0.25, 101, true);
assert.strictEqual(clustering, false, 'sofia city uses pins');

clustering = shouldUseClusters(0.5, 40, false);
assert.strictEqual(clustering, false, 'regional still pins');

clustering = shouldUseClusters(1.3, 40, false);
assert.strictEqual(clustering, true, 'wide zoom enters cluster');

const sofiaCell = clusterCellForDelta(0.25, 640);
assert.ok(sofiaCell >= 0.022, `sofia cell ${sofiaCell}`);

console.log('ok', path.basename(__filename));
