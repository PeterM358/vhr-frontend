#!/usr/bin/env node
/**
 * Keep one shared marketing version (expo.version) for iOS + Android.
 *
 * - Source of truth: app.config.js → version "x.y.z"
 * - Syncs: Info.plist CFBundleShortVersionString + android versionName
 * - If version ≤ lastClosedTrainVersion (App Store approved train), auto +1 patch
 *
 * Runs automatically on EAS via eas-build-pre-install.sh — bare
 * `eas build --profile production --platform ios|android` is enough.
 *
 * After Apple APPROVES a version:
 *   npm run store:mark-train-closed -- 1.0.6
 *
 * Note: iOS buildNumber (19) vs Android versionCode (20) are SEPARATE
 * store counters (EAS autoIncrement). They should differ. Users see x.y.z.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const STATE_PATH = path.join(ROOT, 'store-release-state.json');
const APP_CONFIG_PATH = path.join(ROOT, 'app.config.js');
const INFO_PLIST_PATH = path.join(ROOT, 'ios/vhrfrontend/Info.plist');
const GRADLE_PATH = path.join(ROOT, 'android/app/build.gradle');

function parseArgs(argv) {
  const args = { bump: false, check: false, markClosed: null, quiet: false };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--bump') args.bump = true;
    else if (a === '--check') args.check = true;
    else if (a === '--quiet') args.quiet = true;
    else if (a === '--mark-closed') {
      args.markClosed = argv[i + 1];
      i += 1;
    } else if (a === '--help' || a === '-h') args.help = true;
  }
  return args;
}

function readState() {
  return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
}

function writeState(state) {
  fs.writeFileSync(STATE_PATH, `${JSON.stringify(state, null, 2)}\n`);
}

function parseSemver(v) {
  const m = String(v).trim().match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!m) throw new Error(`Expected x.y.z semver, got: ${v}`);
  return { major: +m[1], minor: +m[2], patch: +m[3], raw: `${m[1]}.${m[2]}.${m[3]}` };
}

function cmpSemver(a, b) {
  const A = parseSemver(a);
  const B = parseSemver(b);
  if (A.major !== B.major) return A.major - B.major;
  if (A.minor !== B.minor) return A.minor - B.minor;
  return A.patch - B.patch;
}

function bumpPatch(v) {
  const s = parseSemver(v);
  return `${s.major}.${s.minor}.${s.patch + 1}`;
}

function readExpoVersion() {
  const src = fs.readFileSync(APP_CONFIG_PATH, 'utf8');
  const m = src.match(/version:\s*["'](\d+\.\d+\.\d+)["']/);
  if (!m) throw new Error('Could not find expo.version in app.config.js');
  return { version: m[1], src };
}

function writeExpoVersion(src, next) {
  fs.writeFileSync(
    APP_CONFIG_PATH,
    src.replace(/version:\s*["']\d+\.\d+\.\d+["']/, `version: "${next}"`)
  );
}

function syncInfoPlist(next) {
  if (!fs.existsSync(INFO_PLIST_PATH)) return;
  let plist = fs.readFileSync(INFO_PLIST_PATH, 'utf8');
  plist = plist.replace(
    /(<key>CFBundleShortVersionString<\/key>\s*<string>)[^<]+(<\/string>)/,
    `$1${next}$2`
  );
  fs.writeFileSync(INFO_PLIST_PATH, plist);
}

function syncAndroidVersionName(next) {
  if (!fs.existsSync(GRADLE_PATH)) return;
  let gradle = fs.readFileSync(GRADLE_PATH, 'utf8');
  if (!/versionName\s+"[^"]+"/.test(gradle)) return;
  fs.writeFileSync(
    GRADLE_PATH,
    gradle.replace(/versionName\s+"[^"]+"/, `versionName "${next}"`)
  );
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log('sync-store-marketing-version.js [--bump|--check|--quiet|--mark-closed x.y.z]');
    process.exit(0);
  }

  const state = readState();
  if (args.markClosed) {
    parseSemver(args.markClosed);
    state.ios = state.ios || {};
    state.ios.lastClosedTrainVersion = args.markClosed;
    state.ios.updatedAt = new Date().toISOString();
    writeState(state);
    console.log(`Closed marketing train recorded: ${args.markClosed}`);
    console.log('Next EAS build will auto-bump past that version for BOTH platforms.');
    process.exit(0);
  }

  const closed = state.ios?.lastClosedTrainVersion;
  if (!closed) throw new Error('store-release-state.json missing ios.lastClosedTrainVersion');

  const { version: current, src } = readExpoVersion();
  let next = current;
  const mustBump = args.bump || cmpSemver(current, closed) <= 0;

  if (args.check) {
    if (cmpSemver(current, closed) <= 0) {
      console.error(`FAIL: marketing ${current} ≤ closed train ${closed}`);
      process.exit(1);
    }
    console.log(`OK: marketing ${current} > closed ${closed}`);
    process.exit(0);
  }

  const from = current;
  if (mustBump) {
    do {
      next = bumpPatch(next);
    } while (cmpSemver(next, closed) <= 0);
    writeExpoVersion(src, next);
  }

  syncInfoPlist(next);
  syncAndroidVersionName(next);

  if (!args.quiet) {
    const changed = from !== next;
    console.log('');
    console.log('############################################################');
    console.log(`#  STORE MARKETING VERSION (iOS + Android):  ${next}`);
    if (changed) {
      console.log(`#  bumped from ${from}  (closed App Store train was ${closed})`);
    } else {
      console.log(`#  unchanged (already > closed train ${closed})`);
    }
    console.log('#  NOTE: EAS "19 → 20" is buildNumber/versionCode, NOT this.');
    console.log('#  In TestFlight / ASC / Play you will see Version ' + next);
    console.log('############################################################');
    console.log('');
    if (changed && (process.env.EAS_BUILD === 'true' || process.env.EAS_BUILD_PLATFORM)) {
      console.log('[store-version] Bump applied on EAS builder — commit the same bump locally when you can.');
    }
  }
}

main();
