#!/usr/bin/env node
/**
 * Guard against ITMS-90186 / ITMS-90062 (closed App Store train).
 *
 * Usage:
 *   node scripts/prepare-ios-store-build.js              # bump if <= last closed train
 *   node scripts/prepare-ios-store-build.js --bump       # always bump patch
 *   node scripts/prepare-ios-store-build.js --check      # exit 1 if would be rejected
 *   node scripts/prepare-ios-store-build.js --mark-closed 1.0.6
 *
 * Prefer: npm run eas:ios  (prepare + eas build)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const STATE_PATH = path.join(ROOT, 'store-release-state.json');
const APP_CONFIG_PATH = path.join(ROOT, 'app.config.js');
const INFO_PLIST_PATH = path.join(ROOT, 'ios/vhrfrontend/Info.plist');
const GRADLE_PATH = path.join(ROOT, 'android/app/build.gradle');

function parseArgs(argv) {
  const args = { bump: false, check: false, markClosed: null };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--bump') args.bump = true;
    else if (a === '--check') args.check = true;
    else if (a === '--mark-closed') {
      args.markClosed = argv[i + 1];
      i += 1;
    } else if (a === '--help' || a === '-h') {
      args.help = true;
    }
  }
  return args;
}

function readState() {
  const raw = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
  return raw;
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
  const out = src.replace(/version:\s*["']\d+\.\d+\.\d+["']/, `version: "${next}"`);
  fs.writeFileSync(APP_CONFIG_PATH, out);
}

function syncInfoPlist(next) {
  if (!fs.existsSync(INFO_PLIST_PATH)) return;
  let plist = fs.readFileSync(INFO_PLIST_PATH, 'utf8');
  if (!plist.includes('CFBundleShortVersionString')) {
    throw new Error('Info.plist missing CFBundleShortVersionString');
  }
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
  gradle = gradle.replace(/versionName\s+"[^"]+"/, `versionName "${next}"`);
  fs.writeFileSync(GRADLE_PATH, gradle);
}

function printSdkNote() {
  console.log(`
SDK note (ITMS-90725):
  Apple’s “use iOS 27 SDK” mail is a soft warning until April 2027.
  This app is Expo SDK 53 + Xcode 26.2 — that is correct today.
  Switching eas.json to Xcode 27 now will break launches (needs Expo 57+
  UIKit scene support). Track Expo upgrade separately; do not flip the image.
`);
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log(`prepare-ios-store-build.js [--bump|--check|--mark-closed x.y.z]`);
    process.exit(0);
  }

  const state = readState();
  if (args.markClosed) {
    parseSemver(args.markClosed);
    state.ios = state.ios || {};
    state.ios.lastClosedTrainVersion = args.markClosed;
    state.ios.updatedAt = new Date().toISOString();
    writeState(state);
    console.log(`Recorded closed iOS train: ${args.markClosed}`);
    console.log('Next prepare/eas:ios will refuse to reuse that marketing version.');
    process.exit(0);
  }

  const closed = state.ios?.lastClosedTrainVersion;
  if (!closed) throw new Error('store-release-state.json missing ios.lastClosedTrainVersion');

  const { version: current, src } = readExpoVersion();
  let next = current;
  const mustBump = args.bump || cmpSemver(current, closed) <= 0;

  if (args.check) {
    if (cmpSemver(current, closed) <= 0) {
      console.error(
        `FAIL: expo.version ${current} is on/behind closed train ${closed} (ITMS-90186 / ITMS-90062).`
      );
      console.error(`Run: npm run eas:ios   (or: node scripts/prepare-ios-store-build.js --bump)`);
      process.exit(1);
    }
    console.log(`OK: expo.version ${current} > closed train ${closed}`);
    printSdkNote();
    process.exit(0);
  }

  if (mustBump) {
    do {
      next = bumpPatch(next);
    } while (cmpSemver(next, closed) <= 0);
    writeExpoVersion(src, next);
    syncInfoPlist(next);
    syncAndroidVersionName(next);
    console.log(`Bumped marketing version: ${current} → ${next} (closed train was ${closed})`);
    console.log('Synced: app.config.js, ios/.../Info.plist, android versionName');
    console.log('Commit this bump after the build (EAS uses your working tree).');
  } else {
    syncInfoPlist(current);
    syncAndroidVersionName(current);
    console.log(`Marketing version OK: ${current} > closed train ${closed}`);
  }

  printSdkNote();
}

main();
