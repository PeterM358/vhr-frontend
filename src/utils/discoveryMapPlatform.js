/**
 * Per-platform discovery map policy.
 *
 * iOS (MapKit) and Android (Google Maps) do not share marker budgets, icon
 * sizes, or cull rules — Expo/RN Maps behaves differently on each.
 * Marker canvas lives in DiscoveryMapCanvas.ios.js / .android.js.
 */

import { Platform } from 'react-native';

const IS_IOS = Platform.OS === 'ios';

/**
 * Shared product model: hierarchical country → city → pins.
 * Platform only owns paint budget + chrome cull + pin chrome.
 */
export const discoveryMapPlatform = {
  /**
   * Colored category PNG pins on both platforms (maps are split).
   * Android uses a smaller draw size — see MAP_PIN_IMAGE_DP.
   */
  useCategoryPins: true,
  /**
   * Hierarchical clusters are ON — Europe = country bubbles; expanded country
   * = city bubbles (+ other countries stay country); focused city = pins.
   */
  forcePins: false,
  /**
   * Cluster paint is split: DiscoveryClusterMarker.ios.js (V + badge View) vs
   * .android.js (count PNG via Marker image — Google Maps blank custom Views).
   */
  useSystemClusterPins: false,
  /** Max Marker views in the focused camera frame (pins only). */
  pinCap: IS_IOS ? 120 : 180,
  /**
   * Sheet/search chrome fractions for pin picking.
   * Android: keep near-zero so country/BG zoom still gets on-screen shops.
   * iOS: modest inset so sheet cover does not steal the MapKit budget.
   */
  bottomCoverFraction: IS_IOS ? 0.28 : 0.02,
  topCoverFraction: IS_IOS ? 0.18 : 0.02,
};

export default discoveryMapPlatform;
