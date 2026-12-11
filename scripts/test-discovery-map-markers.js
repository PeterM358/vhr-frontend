/**
 * Node smoke test for discovery map marker clustering / cull.
 * Run: node scripts/test-discovery-map-markers.js
 */

const assert = require('assert');
const path = require('path');

function shouldUseClusters(latDelta, inViewCount, currentlyClustering, {
  exitDelta = 0.12,
  enterDelta = 0.22,
  maxIndividual = 120,
  densityMin = 36,
} = {}) {
  if (inViewCount > maxIndividual) return true;
  if (inViewCount >= densityMin && latDelta >= exitDelta * 0.65) return true;
  if (currentlyClustering) return latDelta >= exitDelta;
  return latDelta >= enterDelta;
}

function clusterCellForDelta(latDelta, mapHeightPx = 640, { minCell = 0.011, radiusPx = 64 } = {}) {
  const delta = Number.isFinite(latDelta) && latDelta > 0 ? latDelta : 0.22;
  const height = Number.isFinite(mapHeightPx) && mapHeightPx > 0 ? mapHeightPx : 640;
  return Math.max(delta * (radiusPx / height), minCell);
}

let clustering = true;
clustering = shouldUseClusters(2.0, 500, clustering);
assert.strictEqual(clustering, true, 'europe stays clustered');

// City zoom with many shops must stay clustered (was exiting at 0.5 → stacked pins).
clustering = shouldUseClusters(0.25, 101, true);
assert.strictEqual(clustering, true, 'sofia city density stays clustered');

// Below density floor → street zoom can dissolve to pins.
clustering = shouldUseClusters(0.08, 20, true);
assert.strictEqual(clustering, false, 'street exits cluster');

clustering = shouldUseClusters(0.15, 20, false);
assert.strictEqual(clustering, false, 'hysteresis keeps pins mid-band');

clustering = shouldUseClusters(0.3, 20, false);
assert.strictEqual(clustering, true, 'zoom-out re-enters cluster');

const sofiaCell = clusterCellForDelta(0.25, 640);
assert.ok(sofiaCell < 0.05, `sofia cell too coarse: ${sofiaCell}`);

const europeCell = clusterCellForDelta(8, 640);
assert.ok(europeCell > sofiaCell * 10, 'europe cell should dwarf sofia cell');

console.log('ok', path.basename(__filename));
