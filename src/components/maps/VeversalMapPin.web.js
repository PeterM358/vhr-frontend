/**
 * Leaflet divIcon factory for Veversal map pins (web).
 */

import L from 'leaflet';

import { resolveShopMapPin } from '../../utils/resolveShopMapPin';

const BASE_SIZE = 38;
const YOU_SCALE = 1.38;

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * @param {object} shop
 * @param {{ selected?: boolean, size?: number, youLabel?: string }} [options]
 * @returns {L.DivIcon}
 */
export function createVeversalLeafletPinIcon(
  shop,
  { selected = false, size = BASE_SIZE, youLabel = 'You' } = {}
) {
  const pin = resolveShopMapPin(shop);
  const verified = Boolean(shop?.is_verified);
  const openNow = shop?.is_open_now;
  const isMyShop = Boolean(shop?.isMyShop);
  const scale = isMyShop ? YOU_SCALE : selected ? 1.12 : 1;
  const diameter = Math.round(size * scale);
  const labelH = isMyShop ? 22 : 0;
  const padX = isMyShop ? 18 : 8;
  const padY = isMyShop ? 14 : 10;
  const wrapW = diameter + padX;
  const wrapH = diameter + padY + labelH;
  const border = isMyShop
    ? '3px solid #F59E0B'
    : selected
      ? '3px solid #c4b5fd'
      : '2px solid #fff';
  const shadow = isMyShop
    ? '0 0 0 3px rgba(245,158,11,0.35), 0 4px 12px rgba(15,23,42,0.4)'
    : '0 2px 6px rgba(15,23,42,0.28)';
  const statusDot =
    openNow === true
      ? '<span style="position:absolute;left:2px;bottom:2px;width:10px;height:10px;border-radius:50%;background:#22c55e;border:1.5px solid #fff;"></span>'
      : openNow === false
        ? '<span style="position:absolute;left:2px;bottom:2px;width:10px;height:10px;border-radius:50%;background:#94a3b8;border:1.5px solid #fff;"></span>'
        : '';
  const verifiedBadge = verified
    ? '<span style="position:absolute;right:2px;top:2px;width:16px;height:16px;border-radius:50%;background:#0F4C81;color:#fff;font-size:10px;line-height:14px;text-align:center;border:1px solid #fff;">✓</span>'
    : '';
  const youChip = isMyShop
    ? `<div style="
        position:absolute;left:50%;top:0;transform:translateX(-50%);
        background:#F59E0B;color:#0f172a;font-size:11px;font-weight:800;
        line-height:18px;padding:0 8px;border-radius:999px;white-space:nowrap;
        box-shadow:0 1px 4px rgba(15,23,42,0.28);letter-spacing:0.01em;
      ">${escapeHtml(youLabel)}</div>`
    : '';

  const html = `
    <div style="position:relative;width:${wrapW}px;height:${wrapH}px;display:flex;align-items:flex-end;justify-content:center;">
      ${youChip}
      <div style="position:relative;width:${diameter}px;height:${diameter}px;">
        <div title="${escapeHtml(isMyShop ? youLabel : pin.label)}" style="
          width:${diameter}px;height:${diameter}px;border-radius:50%;
          background:${pin.color};border:${border};
          display:flex;align-items:center;justify-content:center;
          box-shadow:${shadow};font-size:${Math.round(diameter * 0.42)}px;
        ">${pin.webGlyph || '🔧'}</div>
        ${verifiedBadge}
        ${statusDot}
      </div>
    </div>
  `;

  return L.divIcon({
    className: 'veversal-map-pin',
    html,
    iconSize: [wrapW, wrapH],
    iconAnchor: [wrapW / 2, wrapH - diameter / 2],
    popupAnchor: [0, -(diameter / 2 + (isMyShop ? labelH : 0))],
  });
}

export { createVeversalLeafletPinIcon as default };
