/**
 * Node smoke test for discovery map marker clustering / cull.
 * Run: node scripts/test-discovery-map-markers.js
 */

const assert = require('assert');
const path = require('path');

function shouldUseClusters(latDelta, inViewCount, currentlyClustering, {
  exitDelta = 0.5,
  enterDelta = 0.95,
  maxIndividual = 160,
} = {}) {
  if (inViewCount > maxIndividual) return true;
  if (currentlyClustering) return latDelta >= exitDelta;
  return latDelta >= enterDelta;
}

function clusterCellForDelta(latDelta, mapHeightPx = 640, { minCell = 0.014, radiusPx = 56 } = {}) {
  const delta = Number.isFinite(latDelta) && latDelta > 0 ? latDelta : 0.95;
  const height = Number.isFinite(mapHeightPx) && mapHeightPx > 0 ? mapHeightPx : 640;
  return Math.max(delta * (radiusPx / height), minCell);
}

let clustering = true;
clustering = shouldUseClusters(2.0, 500, clustering);
assert.strictEqual(clustering, true, 'europe stays clustered');

clustering = shouldUseClusters(0.35, 40, clustering);
assert.strictEqual(clustering, false, 'street exits cluster');

clustering = shouldUseClusters(0.7, 40, clustering);
assert.strictEqual(clustering, false, 'hysteresis keeps pins mid-band');

clustering = shouldUseClusters(1.0, 40, clustering);
assert.strictEqual(clustering, true, 'zoom-out re-enters cluster');

clustering = shouldUseClusters(0.2, 200, false);
assert.strictEqual(clustering, true, 'over cap forces cluster even close');

// City zoom must stay fine (screen-pixel radius), never ~50km cells.
const sofiaCell = clusterCellForDelta(0.25, 640);
assert.ok(sofiaCell < 0.05, `sofia cell too coarse: ${sofiaCell}`);
assert.ok(sofiaCell >= 0.014, `sofia cell too fine: ${sofiaCell}`);

const europeCell = clusterCellForDelta(8, 640);
assert.ok(europeCell > 0.4, `europe cell too fine: ${europeCell}`);

// Same on-screen radius → larger geo cell when zoomed out.
assert.ok(europeCell > sofiaCell * 10, 'europe cell should dwarf sofia cell');

console.log('ok', path.basename(__filename));
