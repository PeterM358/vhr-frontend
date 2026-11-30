/**
 * Imperative bridge so openPartnerDrawerMenu can toggle the global partner
 * menu overlay when the current screen sits outside ShopDrawer.
 */

let toggleFn = null;
let closeFn = null;

export function registerPartnerMenuOverlayHandlers({ toggle, close } = {}) {
  toggleFn = typeof toggle === 'function' ? toggle : null;
  closeFn = typeof close === 'function' ? close : null;
}

export function togglePartnerMenuOverlay() {
  toggleFn?.();
}

export function closePartnerMenuOverlay() {
  closeFn?.();
}
