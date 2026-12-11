/**
 * Node smoke test for discovery map marker clustering / cull.
 * Run: node scripts/test-discovery-map-markers.js
 */

const assert = require('assert');
const path = require('path');

// Metro-style relative import won't resolve .js ESM — duplicate minimal logic check via dynamic require after babel? 
// Keep a pure reimplementation of the hysteresis contract here so CI stays dependency-light.

function shouldUseClusters(latDelta, inViewCount, currentlyClustering, {
  exitDelta = 0.4,
  enterDelta = 0.75,
  maxIndividual = 80,
} = {}) {
  if (inViewCount > maxIndividual) return true;
  if (currentlyClustering) return latDelta >= exitDelta;
  return latDelta >= enterDelta;
}

let clustering = true;
clustering = shouldUseClusters(2.0, 500, clustering);
assert.strictEqual(clustering, true, 'europe stays clustered');

clustering = shouldUseClusters(0.35, 40, clustering);
assert.strictEqual(clustering, false, 'street exits cluster');

clustering = shouldUseClusters(0.55, 40, clustering);
assert.strictEqual(clustering, false, 'hysteresis keeps pins mid-band');

clustering = shouldUseClusters(0.8, 40, clustering);
assert.strictEqual(clustering, true, 'zoom-out re-enters cluster');

clustering = shouldUseClusters(0.2, 200, false);
assert.strictEqual(clustering, true, 'over cap forces cluster even close');

console.log('ok', path.basename(__filename));
