// PATH: src/screens/ServiceCenterDiscovery.native.js
/**
 * Native service center discovery — map-first with draggable results sheet.
 */
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  Keyboard,
  Platform,
  Dimensions,
  InteractionManager,
} from 'react-native';
import { Marker } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { AuthContext } from '../context/AuthManager';

import { COLORS } from '../styles/colors';
import { API_BASE_URL } from '../api/config';
import BASE_STYLES from '../styles/base';
import BackHeaderButton from '../components/navigation/BackHeaderButton';
import ScreenBackground from '../components/ScreenBackground';
import DiscoveryFiltersBottomSheet from '../components/serviceCenters/DiscoveryFiltersBottomSheet';
import DiscoverySortSheet from '../components/serviceCenters/DiscoverySortSheet';
import DiscoveryMapBottomSheet from '../components/serviceCenters/DiscoveryMapBottomSheet';
import DiscoverySearchInput from '../components/serviceCenters/DiscoverySearchInput';
import DISCOVERY_MOBILE, { discoveryMinFont } from '../components/serviceCenters/discoveryMobileTokens';
import {
  spreadShopMarkersForMap,
  buildDiscoveryMapRegion,
  shopMapCoordinate,
  parseShopCoordinate,
  MIN_MAP_REGION_DELTA,
  MAX_MAP_REGION_DELTA,
  FIRST_OPEN_RADIUS_KM,
  LOCATE_ME_RADIUS_KM,
  regionDeltaForRadiusKm,
  regionForNearbyShopChoice,
  SOFIA_FALLBACK_COORD,
  resolveCityMapRegion,
} from '../utils/mapMarkerSpread';
import {
  filterShopsInMapViewport,
  logMapDiscoveryData,
  shopHasMappableCoordinates,
  shopStableListId,
} from '../utils/mapDiscoveryData';
import {
  buildDiscoveryMapMarkerItems,
  ensureNearbyShopMarkers,
  ensureSelectedShopMarker,
  inferDiscoveryHierarchy,
  normalizeCitySlug,
  normalizeCountryKey,
  regionForClusterShops,
  regionForSelectedShop,
  COUNTRY_COLLAPSE_DELTA,
  CITY_PIN_EXIT_DELTA,
} from '../utils/discoveryMapMarkers';
import DiscoveryClusterMarker from '../components/maps/DiscoveryClusterMarker';
import DiscoveryMapCanvas from '../components/maps/DiscoveryMapCanvas';
import DiscoveryMapTypeChips from '../components/maps/DiscoveryMapTypeChips';
import UserLocationHud from '../components/maps/UserLocationHud';
import {
  SimpleDiscoveryShopPinMemo,
  buildSimpleShopMarkerKey,
} from '../components/maps/SimpleDiscoveryMapMarkers';
import { discoveryMapPlatform } from '../utils/discoveryMapPlatform';
import { resolveShopMapPinKey } from '../utils/resolveShopMapPin';
import { openShopInMaps } from '../utils/shopMapsLink';
import { resolveDiscoveryUserLocation } from '../utils/discoveryUserLocation';
import { reverseGeocodeLatLon } from '../utils/reverseGeocodeLocation';
import { fetchApproxGeoFromIp } from '../utils/approxClientGeo';
import ServiceCenterMapMarker, {
  buildServiceCenterMarkerKey,
} from '../components/maps/ServiceCenterMapMarker';
import CompactLanguageSelector from '../components/common/CompactLanguageSelector';
import { applySoftLocaleFromCountry } from '../i18n';
import MapPinLegend from '../components/maps/MapPinLegend';
import {
  useServiceCenterDiscovery,
  SORT_OPTIONS,
} from '../hooks/useServiceCenterDiscovery';
import { brandSlugFromId } from '../utils/seo/seoSlugCatalog';
import {
  goBackFromServiceCenters,
  navigateToServiceCenterProfile,
  navigateToServiceCenterDetail,
} from '../navigation/serviceCentersNavigation';
import { navigateToPartnerDashboard } from '../navigation/webNavigation';
import {
  buildRepairRequestReturnPath,
  navigateToSignIn,
} from '../navigation/authNavigation';
import {
  loadServiceRecordFormDraft,
  saveServiceRecordFormDraft,
} from '../utils/serviceRecordDraftStorage';
import {
  formatVehicleAuthorizeLabel,
  resolveAuthorizeVehicleId,
} from '../utils/vehicleShopAuthorization';
import { getCurrentShopId } from '../utils/currentShop';
import { useTranslation } from '../i18n';

const DEFAULT_REGION = {
  ...SOFIA_FALLBACK_COORD,
  ...regionDeltaForRadiusKm(FIRST_OPEN_RADIUS_KM),
};

/** Only refresh markers after the gesture ends — mid-pinch remounts crash MapKit. */

const SCREEN_H = Dimensions.get('window').height;
const COLLAPSED_SHEET_FRACTION = 0.14;

function sanitizeMapRegion(region) {
  if (!region) return DEFAULT_REGION;
  const latitude = parseShopCoordinate(region.latitude);
  const longitude = parseShopCoordinate(region.longitude);
  if (latitude == null || longitude == null) return DEFAULT_REGION;
  return {
    latitude,
    longitude,
    latitudeDelta: clampMapDelta(region.latitudeDelta, DEFAULT_REGION.latitudeDelta),
    longitudeDelta: clampMapDelta(region.longitudeDelta, DEFAULT_REGION.longitudeDelta),
  };
}

function clampMapDelta(value, fallback = MIN_MAP_REGION_DELTA) {
  const n = Number(value);
  // Invalid → fallback. Too-zoomed-in → floor at MIN (do NOT jump to city-wide DEFAULT).
  if (!Number.isFinite(n)) return fallback;
  if (n < MIN_MAP_REGION_DELTA) return MIN_MAP_REGION_DELTA;
  return Math.min(n, MAX_MAP_REGION_DELTA);
}

function shopListId(shop) {
  return shopStableListId(shop) || `shop-${shop?.id}`;
}

const RATING_SUMMARY_KEYS = { 3: '3plus', 4: '4plus', 4.5: '4_5plus' };
const DISTANCE_SUMMARY_KEYS = { 10: '10km', 25: '25km', 50: '50km', 100: '100km' };

function buildActiveFilterSummary(filters, t) {
  const parts = [];
  if (filters.citySlug || filters.matchedCity?.name) {
    parts.push(
      filters.matchedCity?.name
        || t(`serviceCenters.cities.${filters.citySlug}`, null, filters.citySlug),
    );
  }
  if (filters.selectedVehicleType) {
    parts.push(t(`vehicleTypes.${filters.selectedVehicleType}`, null, filters.selectedVehicleType));
  }
  if (filters.openNowOnly) parts.push(t('serviceCenters.openNow'));
  if (filters.verifiedOnly) parts.push(t('serviceCenters.verified'));
  if (filters.selectedCategory) {
    const cat = filters.categoryOptions?.find((c) => c.slug === filters.selectedCategory);
    parts.push(cat?.display_name || cat?.name || cat?.label || filters.selectedCategory);
  }
  if (filters.selectedRepairType) {
    const rt = filters.repairTypeChipOptions?.find((r) => r.slug === filters.selectedRepairType);
    parts.push(rt?.display_name || rt?.name || rt?.label || filters.selectedRepairType);
  }
  if (filters.selectedBrand) {
    const brand = filters.brands?.find((b) => b.id === filters.selectedBrand);
    parts.push(brand?.name || String(filters.selectedBrand));
  }
  if (filters.minRating != null) {
    const key = RATING_SUMMARY_KEYS[filters.minRating];
    parts.push(
      key
        ? t(`serviceCenters.ratingFilter.${key}`)
        : `${filters.minRating}+`
    );
  }
  if (filters.radiusKm != null) {
    const key = DISTANCE_SUMMARY_KEYS[filters.radiusKm];
    parts.push(
      key
        ? t(`serviceCenters.distanceFilter.${key}`)
        : `${filters.radiusKm} km`
    );
  }
  return parts.join(' · ');
}

export default function ServiceCenterDiscovery({ navigation, route, partnerMode = false }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const mapRef = useRef(null);
  const listRef = useRef(null);
  const searchInputRef = useRef(null);

  const dismissSearchKeyboard = useCallback(() => {
    searchInputRef.current?.blur?.();
    Keyboard.dismiss();
  }, []);
  const sheetRef = useRef(null);
  const skipNextRegionSyncRef = useRef(false);
  const autoFitRegionRef = useRef(true);
  const sheetSnapRef = useRef(0);
  const lastSelectedListIdRef = useRef(null);
  const clusteringModeRef = useRef(false);
  /** Stable pin ids across zooms — avoids MapKit remount blanks. */
  const stickyPinIdsRef = useRef([]);
  /** After select/expand, fit ≤12 pins into the chrome-free map face once. */
  const shouldFitPinsRef = useRef(false);
  /** Booking-style: swap pin membership only after zoom/pan settles. */
  const regionDebounceRef = useRef(null);
  const selectShopOnMapRef = useRef(null);
  const { isAuthenticated } = useContext(AuthContext);

  const focusShopId = route.params?.focusShopId ?? route.params?.shopId ?? null;
  const discovery = useServiceCenterDiscovery({
    initialCitySlug: route.params?.citySlug || null,
    initialRepairType: route.params?.repairType || null,
    initialVehicleType: route.params?.vehicleType || null,
    initialBrandSlug: route.params?.brandSlug || null,
    ownShopId: focusShopId,
  });
  const focusAppliedRef = useRef(false);
  const youLabel = t('serviceCenters.pinYouShort', null, 'You');

  const [selectedListId, setSelectedListId] = useState(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoHint, setGeoHint] = useState('');
  const [viewportRegion, setViewportRegion] = useState(DEFAULT_REGION);
  const [currentShopId, setCurrentShopId] = useState(null);
  /**
   * Sticky hierarchy: tap country → cities; tap city → pins.
   * Seed Sofia — DEFAULT_REGION is Sofia; Browse must show pins without tapping SOF.
   */
  const [expandedCountryKey, setExpandedCountryKey] = useState('bg');
  const [focusedCityKey, setFocusedCityKey] = useState('sofia');
  /** Client-side type chips (category PNG filter) — not the sheet category slug. */
  const [selectedMapPinKey, setSelectedMapPinKey] = useState(null);
  /** Bumps after Locate so the you-are-here Marker remounts above shop pins. */
  const [userBeaconTick, setUserBeaconTick] = useState(0);
  const [mapLayout, setMapLayout] = useState({ width: 0, height: 0 });

  const {
    shops,
    loading,
    addressQuery,
    selectedVehicleType,
    setSelectedVehicleType,
    selectedCategory,
    setSelectedCategory,
    selectedRepairType,
    setSelectedRepairType,
    selectedBrand,
    setSelectedBrand,
    brandSlug,
    setBrandSlug,
    verifiedOnly,
    setVerifiedOnly,
    openNowOnly,
    setOpenNowOnly,
    minRating,
    setMinRating,
    radiusKm,
    setRadiusKm,
    matchedCity,
    citySlug,
    selectCity,
    sort,
    setSort,
    brands,
    categoryOptions,
    repairTypeChipOptions,
    userLocation,
    setUserLocation,
    userLocatedExplicitly,
    setUserLocatedExplicitly,
    runSearch,
    clearFilters,
    showAllInMatchedCity,
    loadFilterTaxonomy,
    fetchShops,
    loadError,
    authRequired,
  } = discovery;

  const handleBrandChange = useCallback(
    (value) => {
      setSelectedBrand(value);
      setBrandSlug(brandSlugFromId(value, brands));
    },
    [brands, setBrandSlug, setSelectedBrand]
  );

  const closeFilters = useCallback(() => setFiltersOpen(false), []);

  const openFilters = useCallback(() => {
    dismissSearchKeyboard();
    setFiltersOpen(true);
    loadFilterTaxonomy().catch(() => {});
  }, [dismissSearchKeyboard, loadFilterTaxonomy]);

  const pickForServiceRecord = Boolean(route.params?.pickShopForServiceRecord);
  const authorizeVehicleId = resolveAuthorizeVehicleId(route.params);
  const serviceRecordVehicleId = route.params?.vehicleId;
  const authorizeMode = authorizeVehicleId != null && !pickForServiceRecord;

  const [authorizeVehicle, setAuthorizeVehicle] = useState(null);

  useEffect(() => {
    let alive = true;
    if (!authorizeVehicleId) {
      setAuthorizeVehicle(null);
      return undefined;
    }
    (async () => {
      try {
        const token = await AsyncStorage.getItem('@access_token');
        if (!token) return;
        const res = await fetch(`${API_BASE_URL}/api/vehicles/${authorizeVehicleId}/`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        if (alive) setAuthorizeVehicle(data);
      } catch (error) {
        console.warn('Could not load vehicle for authorize context:', error);
      }
    })();
    return () => {
      alive = false;
    };
  }, [authorizeVehicleId]);

  useEffect(() => {
    let alive = true;
    getCurrentShopId()
      .then((shopId) => {
        if (alive) setCurrentShopId(shopId);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const mappableShops = useMemo(
    () => shops.filter((shop) => shopHasMappableCoordinates(shop)),
    [shops]
  );

  const mapShops = useMemo(
    () =>
      // Always nudge shops off the user coord — otherwise 100+ pins bury the beacon.
      spreadShopMarkersForMap(
        mappableShops,
        userLocation
          ? { latitude: userLocation[0], longitude: userLocation[1] }
          : null
      ),
    [mappableShops, userLocation]
  );

  const markerSourceShops = useMemo(() => {
    if (!selectedMapPinKey) return mapShops;
    return mapShops.filter((shop) => resolveShopMapPinKey(shop) === selectedMapPinKey);
  }, [mapShops, selectedMapPinKey]);

  // Sheet “in this area” follows the camera. Marker views are viewport-culled;
  // wide zoom may cluster — mounting 1k+ MapKit markers still SIGABRTs.
  // Match pins to what is actually visible above sheet + search chrome.
  const mapChromeInsets = useMemo(
    () => ({
      bottomCoverFraction: discoveryMapPlatform.bottomCoverFraction,
      topCoverFraction: discoveryMapPlatform.topCoverFraction,
    }),
    []
  );

  const visibleShops = useMemo(
    () =>
      filterShopsInMapViewport(
        selectedMapPinKey ? markerSourceShops : shops,
        viewportRegion,
        mapChromeInsets
      ),
    [shops, markerSourceShops, selectedMapPinKey, viewportRegion, mapChromeInsets]
  );

  // Type chip (Гуми / …): never hierarchical clusters — icons were vanishing on pan.
  const forceCategoryPins = Boolean(selectedMapPinKey);

  const mapMarkerItems = useMemo(() => {
    const built = buildDiscoveryMapMarkerItems(markerSourceShops, viewportRegion, {
      clustering: clusteringModeRef.current,
      // Category chip OR small set → category PNG pins only (no city/country bubbles).
      forcePins:
        forceCategoryPins
        || discoveryMapPlatform.forcePins
        || markerSourceShops.length <= 48,
      pinCap: forceCategoryPins
        ? Math.max(discoveryMapPlatform.pinCap, 160)
        : discoveryMapPlatform.pinCap,
      stickyPinIds: stickyPinIdsRef.current,
      selectedListId,
      expandedCountryKey,
      focusedCityKey,
      // Platform-specific chrome cull — Android must not wipe country zoom to m0P.
      bottomCoverFraction: discoveryMapPlatform.bottomCoverFraction,
      topCoverFraction: discoveryMapPlatform.topCoverFraction,
    });
    clusteringModeRef.current = Boolean(built.clustering);
    // Keep selected pin mounted across zoom (sheet card ↔ map). Do not clone
    // shop objects — #5911 repro remounts markers by spreading new refs each pan.
    const selected = selectedListId
      ? markerSourceShops.find((shop) => shopListId(shop) === selectedListId)
        || mapShops.find((shop) => shopListId(shop) === selectedListId)
        || shops.find((shop) => shopListId(shop) === selectedListId)
      : null;
    // Nearby of selection stay mounted even if the first zoom-out frame
    // has not synced viewport yet (skip race / lag → blank neighbors).
    const items = selected
      ? ensureNearbyShopMarkers(built.items, markerSourceShops, selected, undefined, viewportRegion)
      : ensureSelectedShopMarker(built.items, selected);
    if (!built.clustering) {
      stickyPinIdsRef.current = items
        .filter((item) => item.type === 'shop')
        .map((item) => shopListId(item.shop))
        .filter(Boolean)
        .slice(0, 12);
    } else {
      stickyPinIdsRef.current = [];
    }
    if (__DEV__) {
      const top = built.clustering
        ? built.items
            .slice()
            .sort((a, b) => (b.count || 0) - (a.count || 0))
            .slice(0, 3)
            .map((c) => `${c.count}`)
            .join(',')
        : '';
      console.log(
        '[map-markers]',
        `mode=${built.clustering ? 'cluster' : 'pins'}`,
        `inView=${built.inViewCount}`,
        `mounted=${items.length}`,
        `shops=${mapShops.length}`,
        `center=${Number(viewportRegion?.latitude || 0).toFixed(4)},${Number(viewportRegion?.longitude || 0).toFixed(4)}`,
        `delta=${Number(viewportRegion?.latitudeDelta || 0).toFixed(3)}x${Number(viewportRegion?.longitudeDelta || 0).toFixed(3)}`,
        `hier=${expandedCountryKey || '-'}/${focusedCityKey || '-'}`,
        top ? `top=${top}` : ''
      );
    }
    return items;
  }, [
    markerSourceShops,
    mapShops,
    viewportRegion,
    selectedListId,
    shops,
    mapChromeInsets,
    expandedCountryKey,
    focusedCityKey,
    forceCategoryPins,
  ]);

  const visibleMapShops = useMemo(
    () =>
      mapMarkerItems
        .filter((item) => item.type === 'shop')
        .map((item) => item.shop),
    [mapMarkerItems]
  );

  // Type chip counts stay local (~locate radius), not nation-wide totals.
  const typeChipShops = useMemo(() => {
    if (!userLocation) return mapShops;
    const [ulat, ulon] = userLocation;
    const latPad = (LOCATE_ME_RADIUS_KM * 1.4) / 111;
    const lonPad = latPad / Math.max(0.2, Math.cos((ulat * Math.PI) / 180));
    return mapShops.filter((shop) => {
      const coord = shopMapCoordinate(shop);
      if (!coord) return false;
      return (
        Math.abs(coord.latitude - ulat) <= latPad
        && Math.abs(coord.longitude - ulon) <= lonPad
      );
    });
  }, [mapShops, userLocation]);

  const hasOwnShopOnMap = useMemo(
    () => mapShops.some((shop) => shop.isMyShop),
    [mapShops]
  );

  useEffect(() => {
    logMapDiscoveryData({
      api_count: shops.length,
      normalized_count: shops.length,
      unique_count: shops.length,
      rendered_marker_count: mapMarkerItems.length,
      cluster_count: mapMarkerItems.filter((item) => item.type === 'cluster').length,
      user_marker_count: userLocatedExplicitly && userLocation ? 1 : 0,
      duplicate_ids: [],
    });
  }, [shops, mapMarkerItems, userLocatedExplicitly, userLocation]);

  const applyMapRegion = useCallback((nextRegion) => {
    const region = sanitizeMapRegion(nextRegion);
    // Optimistic viewport for markers; never skip the real
    // onRegionChangeComplete — discarding it after select ate zoom-outs
    // and left neighbors blank until a manual map tap.
    skipNextRegionSyncRef.current = false;
    setViewportRegion(region);
    mapRef.current?.animateToRegion?.(region, 280);
    if (__DEV__) {
      console.log(
        '[search] region=',
        `${region.latitude.toFixed(4)},${region.longitude.toFixed(4)}`,
        `delta=${region.latitudeDelta.toFixed(3)}`
      );
    }
  }, []);

  useEffect(() => {
    if (focusAppliedRef.current || focusShopId == null || !mapShops.length) return;
    const shop = mapShops.find((row) => Number(row.id) === Number(focusShopId));
    if (!shop) return;
    focusAppliedRef.current = true;
    setSelectedListId(shopListId(shop));
    const coord = shopMapCoordinate(shop);
    if (coord) {
      autoFitRegionRef.current = false;
      applyMapRegion({
        ...DEFAULT_REGION,
        latitude: coord.latitude,
        longitude: coord.longitude,
        latitudeDelta: 0.04,
        longitudeDelta: 0.04,
      });
    }
  }, [mapShops, focusShopId, applyMapRegion]);

  const panToMatchedCity = useCallback(
    (city) => {
      const region = resolveCityMapRegion(city);
      if (!region) return false;
      autoFitRegionRef.current = false;
      applyMapRegion(region);
      return true;
    },
    [applyMapRegion]
  );

  const handleSearch = useCallback(async (term) => {
    const { matchedCity: searchedCity } = await runSearch(term);
    if (searchedCity) {
      setUserLocatedExplicitly(false);
      // City match pans explicitly; do not arm nearby autofit.
      panToMatchedCity(searchedCity);
    }
    // No city: keep the user's camera (Europe / street). Hook refetch updates pins.
    closeFilters();
  }, [runSearch, closeFilters, panToMatchedCity, setUserLocatedExplicitly]);

  useEffect(() => {
    if (!matchedCity) return;
    if (userLocatedExplicitly) return;
    panToMatchedCity(matchedCity);
  }, [matchedCity, panToMatchedCity, userLocatedExplicitly]);

  // One-shot camera fit only (open / locate / search). Never re-arm on filter or
  // shop-list refetch — that yanked zoom back to the soft ~75 km frame.
  useEffect(() => {
    if (!autoFitRegionRef.current) return;
    if (!mappableShops.length && !userLocation && !matchedCity) return;
    const region = buildDiscoveryMapRegion(mappableShops, {
      userLocation: userLocation || null,
      matchedCity,
    });
    applyMapRegion(region);
    autoFitRegionRef.current = false;
  }, [applyMapRegion, mappableShops, matchedCity, userLocation]);

  const handleMapReady = useCallback(() => {
    if (!autoFitRegionRef.current) return;
    const region = buildDiscoveryMapRegion(mappableShops, {
      userLocation: userLocation || null,
      matchedCity,
    });
    applyMapRegion(region);
  }, [applyMapRegion, mappableShops, matchedCity, userLocation]);

  // Resolve GPS/IP in the background. First shop fetch already runs from the hook
  // (Sofia nearby soft radius) so the map is usable without waiting on permission.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLocating(true);
      setGeoHint('');
      try {
        const result = await resolveDiscoveryUserLocation({ preferGps: true });
        if (cancelled) return;
        if (!result.coords) {
          // Simulator / VPN IP (e.g. PL) → stay on Sofia, do not scream “failed”
          // unless the user denied permission.
          const fallback = [SOFIA_FALLBACK_COORD.latitude, SOFIA_FALLBACK_COORD.longitude];
          setUserLocation(fallback);
          setUserLocatedExplicitly(false);
          setExpandedCountryKey('bg');
          setFocusedCityKey('sofia');
          autoFitRegionRef.current = false;
          applyMapRegion(
            sanitizeMapRegion({
              latitude: fallback[0],
              longitude: fallback[1],
              ...regionDeltaForRadiusKm(FIRST_OPEN_RADIUS_KM, fallback[0]),
            }),
          );
          setGeoHint(
            result.permissionDenied
              ? t('serviceCenters.geoPermissionDenied')
              : t('serviceCenters.geoApproxIpGeneric'),
          );
          return;
        }
        setUserLocation(result.coords);
        if (result.countryCode) {
          applySoftLocaleFromCountry(result.countryCode).catch(() => {});
        } else if (result.source === 'gps') {
          // GPS has no country — still soft-default BG UI from IP when allowed.
          fetchApproxGeoFromIp()
            .then((approx) => {
              if (!cancelled && approx?.countryCode) {
                return applySoftLocaleFromCountry(approx.countryCode);
              }
              return null;
            })
            .catch(() => {});
        }
        if (result.source === 'gps') {
          setUserLocatedExplicitly(true);
        } else {
          setUserLocatedExplicitly(false);
          const place = result.city || result.countryCode || '';
          setGeoHint(
            place
              ? t('serviceCenters.geoApproxIp', { place })
              : t('serviceCenters.geoApproxIpGeneric'),
          );
        }
        // First open = metro around resolved coords (~35 km) + sticky city pins
        // so Browse is not empty until the user taps SOF.
        autoFitRegionRef.current = false;
        const inferred = inferDiscoveryHierarchy(
          result.coords,
          result.city,
          result.countryCode,
        );
        setExpandedCountryKey(inferred.countryKey || 'bg');
        setFocusedCityKey(inferred.cityKey || 'sofia');
        applyMapRegion(
          sanitizeMapRegion({
            latitude: result.coords[0],
            longitude: result.coords[1],
            ...regionDeltaForRadiusKm(FIRST_OPEN_RADIUS_KM, result.coords[0]),
          }),
        );
        // Refetch with resolved coords (GPS also flips userLocatedExplicitly for distance UI).
        await discovery.fetchShops({ mode: 'nearby' });
      } catch {
        if (!cancelled) {
          setUserLocation((prev) =>
            prev || [SOFIA_FALLBACK_COORD.latitude, SOFIA_FALLBACK_COORD.longitude]
          );
          setGeoHint(t('serviceCenters.geoError'));
        }
      } finally {
        if (!cancelled) setLocating(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once on open
  }, []);

  const handleRegionChangeComplete = useCallback((region) => {
    // Always sync camera → viewport. Skipping here (old programmatic flag)
    // swallowed the first zoom-out after select and culled neighbors.
    skipNextRegionSyncRef.current = false;
    autoFitRegionRef.current = false;
    // Debounce ~280ms after settle — mid-pinch remount blanks MapKit pins.
    const sanitized = sanitizeMapRegion(region);
    const delta = sanitized.latitudeDelta;
    if (regionDebounceRef.current) clearTimeout(regionDebounceRef.current);
    regionDebounceRef.current = setTimeout(() => {
      InteractionManager.runAfterInteractions(() => {
        if (delta >= COUNTRY_COLLAPSE_DELTA) {
          setExpandedCountryKey(null);
          setFocusedCityKey(null);
        } else if (delta >= CITY_PIN_EXIT_DELTA) {
          setFocusedCityKey(null);
        } else {
          // Re-seed city pins if sticky was wiped but camera is still metro
          // (Android FIRST_OPEN padding race → empty Browse until SOF).
          const inferred = inferDiscoveryHierarchy(
            [sanitized.latitude, sanitized.longitude],
            null,
            null,
          );
          setFocusedCityKey((prev) => prev || inferred.cityKey || prev);
          setExpandedCountryKey((prev) => prev || inferred.countryKey || prev);
        }
        setViewportRegion(sanitized);
      });
    }, 280);
  }, []);

  const activeAdvancedFilterCount = [
    citySlug,
    selectedCategory,
    selectedRepairType,
    selectedBrand,
    minRating,
    radiusKm,
  ].filter(Boolean).length;

  const activeQuickFilterCount = [
    selectedVehicleType,
    openNowOnly,
    verifiedOnly,
  ].filter(Boolean).length;

  const totalActiveFilterCount = activeAdvancedFilterCount + activeQuickFilterCount;

  const filtersLabel = useMemo(() => {
    if (totalActiveFilterCount) {
      return t('serviceCenters.filtersCount', { count: totalActiveFilterCount });
    }
    return t('serviceCenters.filters');
  }, [totalActiveFilterCount, t]);

  const filterSummary = useMemo(
    () =>
      buildActiveFilterSummary(
        {
          citySlug,
          matchedCity,
          selectedVehicleType,
          openNowOnly,
          verifiedOnly,
          selectedCategory,
          selectedRepairType,
          selectedBrand,
          minRating,
          radiusKm,
          categoryOptions,
          repairTypeChipOptions,
          brands,
        },
        t
      ),
    [
      brands,
      categoryOptions,
      citySlug,
      matchedCity,
      minRating,
      openNowOnly,
      radiusKm,
      repairTypeChipOptions,
      selectedBrand,
      selectedCategory,
      selectedRepairType,
      selectedVehicleType,
      t,
      verifiedOnly,
    ]
  );

  const sortOptions = useMemo(
    () =>
      SORT_OPTIONS.map((opt) => ({
        ...opt,
        label: t(`serviceCenters.sort.${opt.value}`),
      })),
    [t]
  );

  const activeSortLabel = useMemo(
    () => sortOptions.find((opt) => opt.value === sort)?.label || t('serviceCenters.sortBy'),
    [sort, sortOptions, t]
  );

  const cityLabel = matchedCity?.name || 'Sofia';

  const frameNearbyShops = useCallback(
    (coords, shopList) => {
      const region = regionForNearbyShopChoice(shopList, coords, {
        maxShops: 50,
        maxRadiusKm: LOCATE_ME_RADIUS_KM,
        maxDelta: 0.28,
        minDelta: 0.12,
      });
      if (!region) return;
      autoFitRegionRef.current = false;
      shouldFitPinsRef.current = false;
      applyMapRegion(sanitizeMapRegion(region));
    },
    [applyMapRegion]
  );

  const handleSelectMapPinKey = useCallback(
    (key) => {
      setSelectedMapPinKey(key);
      setSelectedListId(null);
      lastSelectedListIdRef.current = null;
      if (!key) return;
      const coords = userLocation || [
        SOFIA_FALLBACK_COORD.latitude,
        SOFIA_FALLBACK_COORD.longitude,
      ];
      const matching = mapShops.filter(
        (shop) => resolveShopMapPinKey(shop) === key
      );
      const inferred = inferDiscoveryHierarchy(coords, null, null);
      setExpandedCountryKey(inferred.countryKey || 'bg');
      setFocusedCityKey(inferred.cityKey || 'sofia');
      frameNearbyShops(coords, matching);
    },
    [frameNearbyShops, mapShops, userLocation]
  );

  const handleLocateMe = async () => {
    setLocating(true);
    setGeoHint('');
    try {
      const result = await resolveDiscoveryUserLocation({ preferGps: true });
      const coords = result.coords || [
        SOFIA_FALLBACK_COORD.latitude,
        SOFIA_FALLBACK_COORD.longitude,
      ];
      if (!result.coords) {
        setUserLocation(coords);
        setUserLocatedExplicitly(false);
        setExpandedCountryKey('bg');
        setFocusedCityKey('sofia');
        setGeoHint(
          result.permissionDenied
            ? t('serviceCenters.geoPermissionDenied')
            : t('serviceCenters.geoApproxIpGeneric'),
        );
      } else {
        setUserLocation(coords);
        if (result.source === 'gps') {
          setUserLocatedExplicitly(true);
          setGeoHint(t('serviceCenters.youAreHere', null, 'You are here'));
        } else {
          setUserLocatedExplicitly(false);
          const place = result.city || result.countryCode || '';
          setGeoHint(
            place
              ? t('serviceCenters.youAreHereApprox', { place })
              : t('serviceCenters.geoApproxIpGeneric'),
          );
        }
        reverseGeocodeLatLon(coords[0], coords[1])
          .then((geo) => {
            const place = [geo?.street, geo?.cityName].filter(Boolean).join(', ');
            if (!place) return;
            if (result.source === 'gps') {
              setGeoHint(t('serviceCenters.youAreHereAt', { place }));
            } else {
              setGeoHint(t('serviceCenters.youAreHereApprox', { place }));
            }
          })
          .catch(() => {});
      }
      const inferred = inferDiscoveryHierarchy(coords, result.city, result.countryCode);
      setExpandedCountryKey(inferred.countryKey || 'bg');
      setFocusedCityKey(inferred.cityKey || 'sofia');
      setSelectedMapPinKey(null);
      setSelectedListId(null);
      lastSelectedListIdRef.current = null;
      // Remount beacon above shop pins before framing (MapKit paint order).
      setUserBeaconTick((n) => n + 1);
      const nextShops = (await discovery.fetchShops({ mode: 'nearby' })) || [];
      frameNearbyShops(coords, nextShops);
      // Second bump after pins settle so the chip is not blanked under remounts.
      setTimeout(() => setUserBeaconTick((n) => n + 1), 450);
    } catch {
      setGeoHint(t('serviceCenters.geoError'));
    } finally {
      setLocating(false);
    }
  };

  const selectCenterForServiceRecord = async (shop) => {
    if (!serviceRecordVehicleId || !shop?.id) return;
    const existing = (await loadServiceRecordFormDraft(serviceRecordVehicleId)) || {};
    await saveServiceRecordFormDraft(serviceRecordVehicleId, {
      ...existing,
      providerMode: 'authorized',
      selectedShopProfileId: String(shop.id),
    });
    navigation.navigate('LogServiceRecord', {
      vehicleId: serviceRecordVehicleId,
      type: route.params?.type,
    });
  };

  const openShopProfile = (shop) => {
    const slug = shop.public_slug || shop.slug;
    const profileParams = {
      returnTo: route.params?.returnTo,
      vehicleId: route.params?.vehicleId,
      shopId: shop.id,
    };
    if (slug) {
      navigateToServiceCenterProfile(navigation, slug, profileParams);
      return;
    }
    navigateToServiceCenterDetail(navigation, shop.id, profileParams);
  };

  const handleRequestService = (shop) => {
    const repairType = route.params?.repairType || selectedRepairType || undefined;
    const vehicleType = route.params?.vehicleType || selectedVehicleType || undefined;
    if (!isAuthenticated) {
      navigateToSignIn(navigation, {
        returnPath: buildRepairRequestReturnPath({
          serviceCenter: shop.id,
          repairType,
          vehicleType,
        }),
      }).catch(() => {});
      return;
    }
    navigation.navigate('CreateRepair', {
      serviceCenter: shop.id,
      repairType,
      vehicleType,
      vehicleId: route.params?.vehicleId,
      // Returning from Choose-on-map — CreateRepair hydrates AsyncStorage draft.
      returnTo: route.params?.returnTo === 'CreateRepair' ? undefined : route.params?.returnTo,
      fromMapPick: route.params?.pickForRequest === true || route.params?.returnTo === 'CreateRepair',
    });
  };

  const handleDirections = (shop) => {
    openShopInMaps({
      googleMapsUrl: shop.google_maps_url,
      latitude: shop.latitude,
      longitude: shop.longitude,
      address: shop.address,
      cityName: shop.city_name,
      countryName: shop.country_name,
    }).catch(() => {});
  };

  const deselectShop = useCallback(() => {
    setSelectedListId(null);
    lastSelectedListIdRef.current = null;
  }, []);

  const handleSelectCityFilter = useCallback(
    (city) => {
      deselectShop();
      Promise.resolve(selectCity(city))
        .then((resolved) => {
          if (!resolved) return;
          setUserLocatedExplicitly(false);
          autoFitRegionRef.current = true;
          const region = resolveCityMapRegion(resolved);
          if (region) applyMapRegion(region);
        })
        .catch(() => {});
    },
    [applyMapRegion, deselectShop, selectCity, setUserLocatedExplicitly]
  );

  const expandedFilterProps = {
    selectedVehicleType,
    setSelectedVehicleType,
    selectedCategory,
    setSelectedCategory,
    selectedRepairType,
    setSelectedRepairType,
    selectedBrand,
    setSelectedBrand: handleBrandChange,
    minRating,
    setMinRating,
    radiusKm,
    setRadiusKm,
    categoryOptions,
    repairTypeChipOptions,
    brands,
    openNowOnly,
    setOpenNowOnly,
    verifiedOnly,
    setVerifiedOnly,
    citySlug,
    cityLabel: matchedCity?.name || '',
    onSelectCity: handleSelectCityFilter,
  };

  const scrollSheetListToTop = useCallback(() => {
    requestAnimationFrame(() => {
      listRef.current?.scrollToOffset?.({ offset: 0, animated: true });
      listRef.current?.scrollToIndex?.({ index: 0, animated: true, viewPosition: 0 });
    });
  }, []);

  // Preview snap (~34%) keeps the map visible with one selected card — not full sheet.
  const expandSheetForSelection = useCallback(
    (targetSnap = 1) => {
      requestAnimationFrame(() => {
        sheetRef.current?.snapTo?.(targetSnap);
        setTimeout(() => scrollSheetListToTop(), 280);
      });
    },
    [scrollSheetListToTop]
  );

  const handleSheetSnapChange = useCallback(
    (index) => {
      sheetSnapRef.current = index;
      if (index === 0 && selectedListId) {
        deselectShop();
      }
    },
    [deselectShop, selectedListId]
  );

  const selectShopOnMap = useCallback(
    (shop) => {
      dismissSearchKeyboard();
      const listId = shopListId(shop);
      const isReselect = lastSelectedListIdRef.current === listId;
      setSelectedListId(listId);
      lastSelectedListIdRef.current = listId;

      const coord = shopMapCoordinate(shop);
      // Re-tap while zoomed out (Sofia/EU) must still dive to street pins —
      // otherwise “already selected” skips the camera and leaves one purple stack.
      const delta = Number(viewportRegion?.latitudeDelta) || 0;
      const needsStreetFocus = !isReselect || delta >= 0.2;
      if (coord && needsStreetFocus) {
        const region = regionForSelectedShop(shop, 0.05, { sheetCoverFraction: 0.36 });
        if (region) {
          clusteringModeRef.current = false;
          autoFitRegionRef.current = false;
          // Do not fitToCoordinates after select — that pans the chosen pin
          // under the sheet and MapKit drops it on remount.
          shouldFitPinsRef.current = false;
          applyMapRegion(region);
        }
      }

      expandSheetForSelection(1);
    },
    [
      applyMapRegion,
      dismissSearchKeyboard,
      expandSheetForSelection,
      viewportRegion?.latitudeDelta,
    ]
  );

  selectShopOnMapRef.current = selectShopOnMap;

  const sheetShops = useMemo(() => {
    if (!selectedListId) return visibleShops;
    // One selection in the sheet — full list stays for map markers via visibleMapShops.
    const selected = shops.find((shop) => shopListId(shop) === selectedListId)
      || visibleShops.find((shop) => shopListId(shop) === selectedListId);
    return selected ? [selected] : visibleShops;
  }, [selectedListId, shops, visibleShops]);

  const handleBack = () => {
    if (route.params?.returnTo === 'ManageVehicleServiceCenters' && authorizeVehicleId != null) {
      navigation.navigate('ManageVehicleServiceCenters', { vehicleId: authorizeVehicleId });
      return;
    }
    if (route.params?.returnTo === 'VehicleDetail' && authorizeVehicleId != null) {
      navigation.navigate('VehicleDetail', { vehicleId: authorizeVehicleId });
      return;
    }
    if (partnerMode) {
      navigateToPartnerDashboard(navigation);
      return;
    }
    goBackFromServiceCenters(navigation);
  };

  const handleClusterPress = useCallback(
    (cluster) => {
      dismissSearchKeyboard();
      const shopsInCluster = cluster?.shops || [];
      if (!shopsInCluster.length && !Number.isFinite(cluster?.latitude)) return;
      // Hierarchical expand: country → city bubbles; city → pins.
      // Never fitToCoordinates over every child (one bad geocode → Europe).
      autoFitRegionRef.current = false;
      const level = cluster?.level === 'country' ? 'country' : 'city';
      if (level === 'country') {
        const countryKey = cluster.countryKey
          || normalizeCountryKey(shopsInCluster[0])
          || null;
        setExpandedCountryKey(countryKey);
        setFocusedCityKey(null);
        shouldFitPinsRef.current = false;
        clusteringModeRef.current = true;
      } else {
        const cityKey = normalizeCitySlug(shopsInCluster[0]) || null;
        const countryKey = normalizeCountryKey(shopsInCluster[0]) || expandedCountryKey;
        if (countryKey) setExpandedCountryKey(countryKey);
        setFocusedCityKey(cityKey);
        shouldFitPinsRef.current = true;
        clusteringModeRef.current = false;
      }
      const fallback = Number.isFinite(cluster?.latitude)
        && Number.isFinite(cluster?.longitude)
        ? {
          latitude: cluster.latitude,
          longitude: cluster.longitude,
          latitudeDelta: level === 'country' ? 2.4 : 0.35,
          longitudeDelta: level === 'country' ? 2.8 : 0.42,
        }
        : viewportRegion;
      const region = regionForClusterShops(shopsInCluster, fallback, { level }) || fallback;
      if (region) applyMapRegion(region);
    },
    [applyMapRegion, dismissSearchKeyboard, expandedCountryKey, viewportRegion]
  );

  // After select/expand: pull ≤12 on-screen pins into the chrome-free map face
  // so “4 in this area” are actually visible (not under the sheet).
  useEffect(() => {
    if (!shouldFitPinsRef.current) return;
    const pinShops = mapMarkerItems
      .filter((item) => item.type === 'shop')
      .map((item) => item.shop);
    if (pinShops.length < 2 || pinShops.length > 12) return;
    const coords = pinShops.map((shop) => shopMapCoordinate(shop)).filter(Boolean);
    if (coords.length < 2) return;
    if (
      userLocatedExplicitly
      && userLocation
      && Number.isFinite(userLocation[0])
      && Number.isFinite(userLocation[1])
    ) {
      coords.push({ latitude: userLocation[0], longitude: userLocation[1] });
    }
    shouldFitPinsRef.current = false;
    const bottomPad = Math.round(SCREEN_H * COLLAPSED_SHEET_FRACTION) + 56;
    InteractionManager.runAfterInteractions(() => {
      mapRef.current?.fitToCoordinates?.(coords, {
        edgePadding: { top: 150, right: 44, bottom: bottomPad, left: 44 },
        animated: true,
      });
    });
  }, [mapMarkerItems, userLocatedExplicitly, userLocation]);

  const mapMarkers = useMemo(
    () =>
      mapMarkerItems.map((item) => {
        if (item.type === 'cluster') {
          return (
            <DiscoveryClusterMarker
              key={item.id}
              cluster={item}
              onPress={handleClusterPress}
            />
          );
        }
        const shop = item.shop;
        const listId = shopListId(shop);
        const isSelected = selectedListId === listId;
        if (discoveryMapPlatform.useCategoryPins) {
          return (
            <ServiceCenterMapMarker
              key={buildServiceCenterMarkerKey(shop)}
              shop={shop}
              selected={isSelected}
              youLabel={youLabel}
              onPress={() => selectShopOnMapRef.current?.(shop)}
            />
          );
        }
        return (
          <SimpleDiscoveryShopPinMemo
            key={buildSimpleShopMarkerKey(shop, isSelected)}
            shop={shop}
            selected={isSelected}
            youLabel={youLabel}
            onPress={() => selectShopOnMapRef.current?.(shop)}
          />
        );
      }),
    // Press goes through ref — do not remount every Marker when callbacks change.
    [mapMarkerItems, handleClusterPress, selectedListId, youLabel]
  );

  const emptyState = (
    <View style={styles.emptyState}>
      {loadError ? (
        <>
          <Text style={styles.emptyTitle}>
            {authRequired
              ? t('serviceCenters.signInRequired', null, 'Sign in to view service centers')
              : t('serviceCenters.loadError', null, 'Could not load service centers')}
          </Text>
          {authRequired ? (
            <Pressable style={styles.emptyButton} onPress={() => navigateToSignIn(navigation)}>
              <Text style={styles.emptyButtonText}>{t('auth.signIn')}</Text>
            </Pressable>
          ) : (
            <Pressable style={styles.emptyButton} onPress={() => fetchShops().catch(() => {})}>
              <Text style={styles.emptyButtonText}>{t('common.retry', null, 'Try again')}</Text>
            </Pressable>
          )}
        </>
      ) : (
        <>
          <Text style={styles.emptyTitle}>{t('serviceCenters.emptyTitle')}</Text>
          <Pressable style={styles.emptyButton} onPress={() => clearFilters().catch(() => {})}>
            <Text style={styles.emptyButtonText}>{t('serviceCenters.clearFilters')}</Text>
          </Pressable>
          <Pressable style={styles.emptyButtonSecondary} onPress={() => showAllInMatchedCity().catch(() => {})}>
            <Text style={styles.emptyButtonSecondaryText}>
              {t('serviceCenters.showAllInCity', { city: cityLabel })}
            </Text>
          </Pressable>
        </>
      )}
    </View>
  );

  const resultsLabel = __DEV__
    ? `${t('serviceCenters.resultsCountInArea', { count: visibleShops.length })} · m${mapMarkerItems.length}${
      mapMarkerItems.some((item) => item.type === 'shop') ? 'P' : 'C'
    }`
    : t('serviceCenters.resultsCountInArea', { count: visibleShops.length });

  const mapBottomPadding = selectedListId
    ? Math.round(SCREEN_H * 0.36) + 24
    : Math.round(SCREEN_H * COLLAPSED_SHEET_FRACTION) + 24;

  const screenTitle = authorizeMode
    ? t('serviceCenters.authorizeTitle')
    : partnerMode
      ? t('serviceCenters.exploreTitle')
      : t('serviceCenters.findTitle');

  if (loading && shops.length === 0 && !addressQuery) {
    return (
      <ScreenBackground safeArea={false}>
        <View style={[BASE_STYLES.flexFill, styles.loaderWrap]}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      </ScreenBackground>
    );
  }

  const userCoord = userLocation || [
    SOFIA_FALLBACK_COORD.latitude,
    SOFIA_FALLBACK_COORD.longitude,
  ];
  const userHudLabel = userLocatedExplicitly
    ? t('serviceCenters.youAreHere', null, 'You are here')
    : t('serviceCenters.youAreHereApproxGeneric', null, 'Approximate location');
  const mapChromePadding = {
    top: insets.top + 120,
    right: 16,
    bottom: mapBottomPadding,
    left: 16,
  };

  return (
    <ScreenBackground safeArea={false}>
      <View style={styles.container}>
        <View
          style={styles.map}
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            setMapLayout((prev) =>
              prev.width === width && prev.height === height ? prev : { width, height }
            );
          }}
        >
          <DiscoveryMapCanvas
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            initialRegion={DEFAULT_REGION}
            onMapReady={handleMapReady}
            onRegionChangeComplete={handleRegionChangeComplete}
            onPress={dismissSearchKeyboard}
            // No Apple puck — blank without GPS, and doubles our HUD when GPS works.
            showsUserLocation={false}
            mapPadding={mapChromePadding}
          >
            {mapMarkers}
          </DiscoveryMapCanvas>
        </View>

        {/* Screen overlay: chip + blue DOT (GPS + approx). Not a map Marker — those vanish under pins. */}
        {userLocation ? (
          <UserLocationHud
            key={`user-hud-${userBeaconTick}`}
            latitude={userCoord[0]}
            longitude={userCoord[1]}
            region={viewportRegion}
            layout={mapLayout}
            mapPadding={mapChromePadding}
            label={userHudLabel}
          />
        ) : null}

        <MapPinLegend
          shops={visibleMapShops}
          showYou={hasOwnShopOnMap}
          style={[styles.mapLegend, { bottom: mapBottomPadding + 8 }]}
        />

        <View style={[styles.headerOverlay, { paddingTop: insets.top + 6 }]} pointerEvents="box-none">
          <View style={styles.headerRow}>
            <BackHeaderButton
              onPress={handleBack}
              label={t('navigation.back')}
              variant="light"
              iconOnly
            />
            <Text style={styles.title} numberOfLines={1}>
              {screenTitle}
            </Text>
          </View>

          <DiscoverySearchInput
            ref={searchInputRef}
            testID="discovery-search-input"
            committedValue={addressQuery}
            onSubmit={(term) => handleSearch(term).catch(() => {})}
            onSelectCity={(city) => {
              dismissSearchKeyboard();
              handleSelectCityFilter(city);
              handleSearch(city?.name || '').catch(() => {});
            }}
            placeholder={t('serviceCenters.searchPlaceholderCity')}
            wrapStyle={styles.searchFloating}
            inputStyle={styles.searchInput}
          />

          <View style={styles.filtersRow}>
            <Pressable
              style={({ pressed }) => [styles.filtersBtn, pressed && styles.filtersBtnPressed]}
              onPress={openFilters}
              accessibilityLabel={filtersLabel}
            >
              <MaterialCommunityIcons name="tune-variant" size={16} color={COLORS.primary} />
              <Text style={styles.filtersBtnText} numberOfLines={1}>
                {filtersLabel}
              </Text>
            </Pressable>
            <CompactLanguageSelector
              variant="light"
              compact
              presentation="modal"
              style={styles.langSelector}
            />
            {filterSummary ? (
              <Text style={styles.filterSummary} numberOfLines={1}>
                {filterSummary}
              </Text>
            ) : null}
            {__DEV__ ? (
              <>
                <Pressable
                  testID="dev-map-europe"
                  accessibilityLabel="dev-map-europe"
                  hitSlop={12}
                  onPress={() => {
                    autoFitRegionRef.current = false;
                    setSelectedListId(null);
                    setExpandedCountryKey(null);
                    setFocusedCityKey(null);
                    stickyPinIdsRef.current = [];
                    clusteringModeRef.current = true;
                    // Centered on Balkans so Sofia is on-screen in “Europe” smoke.
                    applyMapRegion({
                      latitude: 45.2,
                      longitude: 16.5,
                      latitudeDelta: 28,
                      longitudeDelta: 36,
                    });
                  }}
                  style={styles.devMapBtn}
                >
                  <Text style={styles.devMapBtnText}>EU</Text>
                </Pressable>
                <Pressable
                  testID="dev-map-sofia"
                  accessibilityLabel="dev-map-sofia"
                  hitSlop={12}
                  onPress={() => {
                    autoFitRegionRef.current = false;
                    setExpandedCountryKey('bg');
                    setFocusedCityKey('sofia');
                    applyMapRegion({
                      latitude: 42.6977,
                      longitude: 23.3219,
                      latitudeDelta: 0.28,
                      longitudeDelta: 0.36,
                    });
                  }}
                  style={styles.devMapBtn}
                >
                  <Text style={styles.devMapBtnText}>SOF</Text>
                </Pressable>
                <Pressable
                  testID="dev-map-toshko"
                  accessibilityLabel="dev-map-toshko"
                  hitSlop={12}
                  onPress={() => {
                    const needle = 'тошко';
                    const shop = mapShops.find((row) =>
                      String(row?.name || '').toLowerCase().includes(needle)
                    ) || shops.find((row) =>
                      String(row?.name || '').toLowerCase().includes(needle)
                    );
                    if (shop) {
                      selectShopOnMap(shop);
                      return;
                    }
                    handleSearch('Тошко').catch(() => {});
                  }}
                  style={styles.devMapBtn}
                >
                  <Text style={styles.devMapBtnText}>TK</Text>
                </Pressable>
                <Pressable
                  testID="dev-map-zoomout"
                  accessibilityLabel="dev-map-zoomout"
                  hitSlop={12}
                  onPress={() => {
                    autoFitRegionRef.current = false;
                    const center = selectedListId
                      ? shopMapCoordinate(
                        mapShops.find((row) => shopListId(row) === selectedListId)
                          || shops.find((row) => shopListId(row) === selectedListId)
                      )
                      : null;
                    // City overview — sibling cities as bubbles; clear pin focus.
                    setFocusedCityKey(null);
                    clusteringModeRef.current = true;
                    applyMapRegion({
                      latitude: center?.latitude ?? viewportRegion.latitude,
                      longitude: center?.longitude ?? viewportRegion.longitude,
                      latitudeDelta: 0.45,
                      longitudeDelta: 0.55,
                    });
                  }}
                  style={styles.devMapBtn}
                >
                  <Text style={styles.devMapBtnText}>OUT</Text>
                </Pressable>
                <Pressable
                  testID="dev-map-expand-cluster"
                  accessibilityLabel="dev-map-expand-cluster"
                  hitSlop={12}
                  onPress={() => {
                    const clusters = mapMarkerItems.filter((item) => item.type === 'cluster');
                    const sofia = clusters.find((item) => {
                      const id = String(item.id || '').toLowerCase();
                      if (id.includes('sofia') || id.includes('софия')) return true;
                      return (item.shops || []).some((shop) =>
                        /sofia|софия/i.test(String(shop?.city_name || shop?.city || ''))
                      );
                    });
                    // Always land on Sofia metro for this smoke control — cluster
                    // mean can be geocode-skewed even when the bubble looks right.
                    autoFitRegionRef.current = false;
                    clusteringModeRef.current = false;
                    if (sofia) {
                      handleClusterPress({
                        ...sofia,
                        latitude: 42.6977,
                        longitude: 23.3219,
                      });
                      return;
                    }
                    applyMapRegion({
                      latitude: 42.6977,
                      longitude: 23.3219,
                      latitudeDelta: 0.35,
                      longitudeDelta: 0.42,
                    });
                  }}
                  style={styles.devMapBtn}
                >
                  <Text style={styles.devMapBtnText}>CL</Text>
                </Pressable>
                <Pressable
                  testID={
                    mapMarkerItems.some((item) => item.type === 'cluster')
                      ? 'dev-map-mode-cluster'
                      : 'dev-map-mode-pins'
                  }
                  accessibilityLabel={
                    mapMarkerItems.some((item) => item.type === 'cluster')
                      ? 'dev-map-mode-cluster'
                      : 'dev-map-mode-pins'
                  }
                  accessible
                  style={styles.devMapBtn}
                >
                  <Text
                    testID="dev-map-marker-count"
                    accessibilityLabel="dev-map-marker-count"
                    style={styles.devMapBtnText}
                  >
                    {`m${mapMarkerItems.length}${mapMarkerItems.some((item) => item.type === 'cluster') ? 'C' : 'P'}`}
                  </Text>
                </Pressable>
              </>
            ) : null}
          </View>

          <DiscoveryMapTypeChips
            shops={typeChipShops}
            selectedKey={selectedMapPinKey}
            onSelect={handleSelectMapPinKey}
          />

          {authorizeMode ? (
            <View style={styles.authorizeBanner}>
              <MaterialCommunityIcons name="car-info" size={16} color={COLORS.primary} />
              <Text style={styles.authorizeBannerText} numberOfLines={2}>
                {t('serviceCenters.authorizeBanner', {
                  vehicle: formatVehicleAuthorizeLabel(authorizeVehicle),
                })}
              </Text>
            </View>
          ) : null}
          {geoHint ? <Text style={styles.geoHint}>{geoHint}</Text> : null}
        </View>

        <Pressable
          testID="discovery-locate-me"
          accessibilityLabel="discovery-locate-me"
          style={[
            styles.locateBtn,
            { bottom: mapBottomPadding + Math.max(insets.bottom, 8) },
            locating && styles.locateBtnDisabled,
          ]}
          onPress={handleLocateMe}
          disabled={locating}
          accessibilityLabel={t('serviceCenters.locateMe')}
        >
          {locating ? (
            <ActivityIndicator size="small" color={COLORS.primary} />
          ) : (
            <MaterialCommunityIcons name="crosshairs-gps" size={22} color={COLORS.primary} />
          )}
        </Pressable>

        <DiscoveryMapBottomSheet
          ref={sheetRef}
          shops={sheetShops}
          loading={loading}
          selectedId={selectedListId}
          userLocation={userLocation}
          userLocatedExplicitly={userLocatedExplicitly}
          resultsLabel={resultsLabel}
          sortLabel={activeSortLabel}
          onOpenSort={() => setSortOpen(true)}
          onSelectShop={selectShopOnMap}
          onDeselectShop={deselectShop}
          onViewProfile={openShopProfile}
          onDirections={handleDirections}
          onRequestService={
            pickForServiceRecord
              ? selectCenterForServiceRecord
              : handleRequestService
          }
          ownShopId={currentShopId}
          emptyComponent={emptyState}
          bottomInset={insets.bottom}
          listRef={listRef}
          onSnapChange={handleSheetSnapChange}
          initialSnapIndex={0}
        />
      </View>

      <DiscoveryFiltersBottomSheet
        visible={filtersOpen}
        onClose={closeFilters}
        onApply={() => {
          // Apply filters in place — do not re-fit camera; search/city paths set fit explicitly.
          handleSearch().catch(() => {});
        }}
        activeFilterCount={activeAdvancedFilterCount}
        filterProps={expandedFilterProps}
      />

      <DiscoverySortSheet
        visible={sortOpen}
        onClose={() => setSortOpen(false)}
        value={sort}
        options={sortOptions}
        onSelect={setSort}
      />
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loaderWrap: { justifyContent: 'center', alignItems: 'center' },
  map: { ...StyleSheet.absoluteFillObject },
  mapLegend: {
    position: 'absolute',
    left: 12,
    zIndex: 12,
  },
  headerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    paddingHorizontal: DISCOVERY_MOBILE.space.screenX,
    paddingBottom: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  title: {
    flex: 1,
    fontSize: DISCOVERY_MOBILE.type.title,
    fontWeight: '700',
    color: DISCOVERY_MOBILE.color.text,
    textShadowColor: 'rgba(255,255,255,0.9)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },
  searchFloating: {
    zIndex: 20,
    borderWidth: 1,
    borderColor: DISCOVERY_MOBILE.color.border,
    borderRadius: DISCOVERY_MOBILE.radius.search,
    backgroundColor: 'rgba(255,255,255,0.97)',
    paddingHorizontal: 10,
    paddingVertical: 2,
    minHeight: DISCOVERY_MOBILE.height.search,
    overflow: 'visible',
    ...DISCOVERY_MOBILE.shadow.card,
  },
  searchIcon: { marginRight: 6 },
  searchInput: {
    flex: 1,
    fontSize: discoveryMinFont(15),
    color: DISCOVERY_MOBILE.color.text,
    paddingVertical: Platform.OS === 'ios' ? 10 : 8,
  },
  filtersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  filtersBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    minHeight: DISCOVERY_MOBILE.height.chip,
    borderRadius: DISCOVERY_MOBILE.radius.chip,
    borderWidth: 1,
    borderColor: DISCOVERY_MOBILE.color.border,
    backgroundColor: 'rgba(255,255,255,0.97)',
    maxWidth: 150,
    ...DISCOVERY_MOBILE.shadow.card,
  },
  filtersBtnPressed: { opacity: 0.92 },
  langSelector: {
    flexShrink: 0,
  },
  filtersBtnText: {
    fontSize: discoveryMinFont(DISCOVERY_MOBILE.type.meta),
    fontWeight: '600',
    color: DISCOVERY_MOBILE.color.text,
  },
  /** __DEV__ only — Maestro / Device Hub camera jumps (Europe / Sofia). */
  devMapBtn: {
    minWidth: 48,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: DISCOVERY_MOBILE.radius.chip,
    borderWidth: 1,
    borderColor: DISCOVERY_MOBILE.color.border,
    backgroundColor: 'rgba(255,255,255,0.97)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  devMapBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  filterSummary: {
    flex: 1,
    fontSize: discoveryMinFont(DISCOVERY_MOBILE.type.caption),
    color: DISCOVERY_MOBILE.color.textMuted,
    backgroundColor: 'rgba(255,255,255,0.88)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: 'hidden',
  },
  authorizeBanner: {
    marginTop: 8,
    padding: 8,
    borderRadius: DISCOVERY_MOBILE.radius.cta,
    backgroundColor: 'rgba(255,255,255,0.95)',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    ...DISCOVERY_MOBILE.shadow.card,
  },
  authorizeBannerText: {
    flex: 1,
    color: '#1e3a8a',
    fontSize: discoveryMinFont(12),
    lineHeight: 16,
  },
  geoHint: {
    marginTop: 6,
    color: '#b45309',
    fontSize: discoveryMinFont(12),
    backgroundColor: 'rgba(255,255,255,0.9)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  locateBtn: {
    position: 'absolute',
    right: DISCOVERY_MOBILE.space.screenX,
    zIndex: 15,
    width: DISCOVERY_MOBILE.height.locateBtn,
    height: DISCOVERY_MOBILE.height.locateBtn,
    borderRadius: DISCOVERY_MOBILE.radius.search,
    borderWidth: 1,
    borderColor: DISCOVERY_MOBILE.color.border,
    backgroundColor: 'rgba(255,255,255,0.97)',
    alignItems: 'center',
    justifyContent: 'center',
    ...DISCOVERY_MOBILE.shadow.card,
  },
  locateBtnDisabled: { opacity: 0.75 },
  emptyState: { paddingVertical: 20, paddingHorizontal: 8, alignItems: 'center' },
  emptyTitle: { color: '#64748b', textAlign: 'center', marginBottom: 14, fontSize: 15 },
  emptyButton: {
    backgroundColor: COLORS.primary,
    borderRadius: DISCOVERY_MOBILE.radius.cta,
    paddingVertical: 12,
    paddingHorizontal: 20,
    alignItems: 'center',
    marginBottom: 8,
    width: '100%',
    maxWidth: 300,
  },
  emptyButtonText: { color: '#fff', fontWeight: '700', fontSize: discoveryMinFont(14) },
  emptyButtonSecondary: {
    borderRadius: DISCOVERY_MOBILE.radius.cta,
    paddingVertical: 12,
    paddingHorizontal: 20,
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#cbd5e1',
    backgroundColor: '#fff',
    width: '100%',
    maxWidth: 300,
  },
  emptyButtonSecondaryText: { color: '#334155', fontWeight: '600', textAlign: 'center' },
});
