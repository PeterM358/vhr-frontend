/**
 * Pre-rendered PNG pins for map Markers (iOS MapKit + Android Google Maps).
 * Custom Marker children remount storms crash MapKit; image markers are stable.
 *
 * Source PNGs are ~40px; we upscale via Marker width/height so pins stay readable
 * on modern phones without shipping huge overlapping Android blobs again.
 */

import { Image } from 'react-native';

import { resolveShopMapPinKey } from '../../utils/resolveShopMapPin';

/** Category / shop pin on-screen size (dp). Was 40 — too tiny vs Apple POIs. */
export const ANDROID_MAP_PIN_IMAGE_DP = 56;

/** Cluster pin — slightly larger so Veversal logo + count callout stay tappable. */
export const ANDROID_MAP_CLUSTER_IMAGE_DP = 72;

function asMarkerImage(moduleId, sizeDp = ANDROID_MAP_PIN_IMAGE_DP) {
  const resolved = Image.resolveAssetSource(moduleId);
  if (!resolved?.uri) {
    return moduleId;
  }
  return {
    uri: resolved.uri,
    width: sizeDp,
    height: sizeDp,
    scale: resolved.scale || 1,
  };
}

const PIN_IMAGES = {
  general_service: require('../../assets/map-pins/general_service.png'),
  tire_center: require('../../assets/map-pins/tire_center.png'),
  oil_change: require('../../assets/map-pins/oil_change.png'),
  diagnostics: require('../../assets/map-pins/diagnostics.png'),
  road_assistance: require('../../assets/map-pins/road_assistance.png'),
  body_shop: require('../../assets/map-pins/body_shop.png'),
  paint_shop: require('../../assets/map-pins/paint_shop.png'),
  ac_service: require('../../assets/map-pins/ac_service.png'),
  ev_service: require('../../assets/map-pins/ev_service.png'),
  ev_charging: require('../../assets/map-pins/ev_charging.png'),
  motorcycle_service: require('../../assets/map-pins/motorcycle_service.png'),
  bicycle_service: require('../../assets/map-pins/bicycle_service.png'),
  ebike_service: require('../../assets/map-pins/ebike_service.png'),
  truck_service: require('../../assets/map-pins/truck_service.png'),
  van_service: require('../../assets/map-pins/van_service.png'),
  car_wash: require('../../assets/map-pins/car_wash.png'),
  battery_shop: require('../../assets/map-pins/battery_shop.png'),
  towing: require('../../assets/map-pins/towing.png'),
  vehicle_inspection: require('../../assets/map-pins/vehicle_inspection.png'),
  locksmith: require('../../assets/map-pins/locksmith.png'),
  glass_repair: require('../../assets/map-pins/glass_repair.png'),
  detailing: require('../../assets/map-pins/detailing.png'),
  parts_store: require('../../assets/map-pins/parts_store.png'),
  dealer: require('../../assets/map-pins/dealer.png'),
  fuel_station: require('../../assets/map-pins/fuel_station.png'),
  performance_tuning: require('../../assets/map-pins/performance_tuning.png'),
  parking: require('../../assets/map-pins/parking.png'),
  camper_service: require('../../assets/map-pins/camper_service.png'),
  boat_service: require('../../assets/map-pins/boat_service.png'),
  agricultural: require('../../assets/map-pins/agricultural.png'),
  heavy_equipment: require('../../assets/map-pins/heavy_equipment.png'),
  emergency_repair: require('../../assets/map-pins/emergency_repair.png'),
  battery_assistance: require('../../assets/map-pins/battery_assistance.png'),
  mot_inspection: require('../../assets/map-pins/mot_inspection.png'),
};

const PIN_IMAGES_SELECTED = {
  general_service: require('../../assets/map-pins/general_service_selected.png'),
  tire_center: require('../../assets/map-pins/tire_center_selected.png'),
  oil_change: require('../../assets/map-pins/oil_change_selected.png'),
  diagnostics: require('../../assets/map-pins/diagnostics_selected.png'),
  road_assistance: require('../../assets/map-pins/road_assistance_selected.png'),
  body_shop: require('../../assets/map-pins/body_shop_selected.png'),
  paint_shop: require('../../assets/map-pins/paint_shop_selected.png'),
  ac_service: require('../../assets/map-pins/ac_service_selected.png'),
  ev_service: require('../../assets/map-pins/ev_service_selected.png'),
  ev_charging: require('../../assets/map-pins/ev_charging_selected.png'),
  motorcycle_service: require('../../assets/map-pins/motorcycle_service_selected.png'),
  bicycle_service: require('../../assets/map-pins/bicycle_service_selected.png'),
  ebike_service: require('../../assets/map-pins/ebike_service_selected.png'),
  truck_service: require('../../assets/map-pins/truck_service_selected.png'),
  van_service: require('../../assets/map-pins/van_service_selected.png'),
  car_wash: require('../../assets/map-pins/car_wash_selected.png'),
  battery_shop: require('../../assets/map-pins/battery_shop_selected.png'),
  towing: require('../../assets/map-pins/towing_selected.png'),
  vehicle_inspection: require('../../assets/map-pins/vehicle_inspection_selected.png'),
  locksmith: require('../../assets/map-pins/locksmith_selected.png'),
  glass_repair: require('../../assets/map-pins/glass_repair_selected.png'),
  detailing: require('../../assets/map-pins/detailing_selected.png'),
  parts_store: require('../../assets/map-pins/parts_store_selected.png'),
  dealer: require('../../assets/map-pins/dealer_selected.png'),
  fuel_station: require('../../assets/map-pins/fuel_station_selected.png'),
  performance_tuning: require('../../assets/map-pins/performance_tuning_selected.png'),
  parking: require('../../assets/map-pins/parking_selected.png'),
  camper_service: require('../../assets/map-pins/camper_service_selected.png'),
  boat_service: require('../../assets/map-pins/boat_service_selected.png'),
  agricultural: require('../../assets/map-pins/agricultural_selected.png'),
  heavy_equipment: require('../../assets/map-pins/heavy_equipment_selected.png'),
  emergency_repair: require('../../assets/map-pins/emergency_repair_selected.png'),
  battery_assistance: require('../../assets/map-pins/battery_assistance_selected.png'),
  mot_inspection: require('../../assets/map-pins/mot_inspection_selected.png'),
};

const PIN_IMAGES_VERIFIED = {
  general_service: require('../../assets/map-pins/general_service_verified.png'),
  tire_center: require('../../assets/map-pins/tire_center_verified.png'),
  oil_change: require('../../assets/map-pins/oil_change_verified.png'),
  diagnostics: require('../../assets/map-pins/diagnostics_verified.png'),
  road_assistance: require('../../assets/map-pins/road_assistance_verified.png'),
  body_shop: require('../../assets/map-pins/body_shop_verified.png'),
  paint_shop: require('../../assets/map-pins/paint_shop_verified.png'),
  ac_service: require('../../assets/map-pins/ac_service_verified.png'),
  ev_service: require('../../assets/map-pins/ev_service_verified.png'),
  ev_charging: require('../../assets/map-pins/ev_charging_verified.png'),
  motorcycle_service: require('../../assets/map-pins/motorcycle_service_verified.png'),
  bicycle_service: require('../../assets/map-pins/bicycle_service_verified.png'),
  ebike_service: require('../../assets/map-pins/ebike_service_verified.png'),
  truck_service: require('../../assets/map-pins/truck_service_verified.png'),
  van_service: require('../../assets/map-pins/van_service_verified.png'),
  car_wash: require('../../assets/map-pins/car_wash_verified.png'),
  battery_shop: require('../../assets/map-pins/battery_shop_verified.png'),
  towing: require('../../assets/map-pins/towing_verified.png'),
  vehicle_inspection: require('../../assets/map-pins/vehicle_inspection_verified.png'),
  locksmith: require('../../assets/map-pins/locksmith_verified.png'),
  glass_repair: require('../../assets/map-pins/glass_repair_verified.png'),
  detailing: require('../../assets/map-pins/detailing_verified.png'),
  parts_store: require('../../assets/map-pins/parts_store_verified.png'),
  dealer: require('../../assets/map-pins/dealer_verified.png'),
  fuel_station: require('../../assets/map-pins/fuel_station_verified.png'),
  performance_tuning: require('../../assets/map-pins/performance_tuning_verified.png'),
  parking: require('../../assets/map-pins/parking_verified.png'),
  camper_service: require('../../assets/map-pins/camper_service_verified.png'),
  boat_service: require('../../assets/map-pins/boat_service_verified.png'),
  agricultural: require('../../assets/map-pins/agricultural_verified.png'),
  heavy_equipment: require('../../assets/map-pins/heavy_equipment_verified.png'),
  emergency_repair: require('../../assets/map-pins/emergency_repair_verified.png'),
  battery_assistance: require('../../assets/map-pins/battery_assistance_verified.png'),
  mot_inspection: require('../../assets/map-pins/mot_inspection_verified.png'),
};

const MY_SHOP_IMAGE = require('../../assets/map-pins/my_shop.png');
const CLUSTER_IMAGE = require('../../assets/map-pins/cluster_veversal.png');

/** Shared Veversal cluster pin (image Marker — no custom children). */
export function resolveClusterMapPinImage() {
  return asMarkerImage(CLUSTER_IMAGE, ANDROID_MAP_CLUSTER_IMAGE_DP);
}

/**
 * @param {object} shop
 * @param {boolean} [selected]
 * @returns {import('react-native').ImageSourcePropType}
 */
export function resolveAndroidMapPinImage(shop, selected = false) {
  if (shop?.isMyShop) {
    return asMarkerImage(MY_SHOP_IMAGE);
  }
  const key = resolveShopMapPinKey(shop);
  if (selected && PIN_IMAGES_SELECTED[key]) {
    return asMarkerImage(PIN_IMAGES_SELECTED[key]);
  }
  if (shop?.is_verified && PIN_IMAGES_VERIFIED[key]) {
    return asMarkerImage(PIN_IMAGES_VERIFIED[key]);
  }
  return asMarkerImage(PIN_IMAGES[key] || PIN_IMAGES.general_service);
}
