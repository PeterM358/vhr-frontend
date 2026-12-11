import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  DISCOVERY_DEFAULT_CENTER,
  getServiceCenters,
} from '../api/serviceCenters';
import { searchDiscoveryCities } from '../api/profiles';
import { API_BASE_URL } from '../api/config';
import { STORAGE_KEYS } from '../constants/storageKeys';
import { sortDiscoveryItems } from '../utils/serviceCenterSort';
import {
  citySlugFromMatch,
  findExactCityMatch,
  normalizeDiscoverySearchTerm,
  shopMatchesSearchTerm,
} from '../utils/discoverySearch';
import {
  fetchRepairTypesCached,
  fetchVehicleMakesCached,
} from '../utils/referenceDataCache';
import { trackDiscoverySearch } from '../analytics/searchAnalytics';
import {
  brandIdFromSlug,
  hydrateSeoSlugCatalog,
} from '../utils/seo/seoSlugCatalog';
import { dedupeShopsByListId, logMapDiscoveryData } from '../utils/mapDiscoveryData';
import {
  buildCategoryFilterOptions,
  normalizeRepairTypeForFilter,
} from '../utils/discoveryFilterTaxonomy';
import { DEFAULT_NEARBY_RADIUS_KM } from '../utils/mapMarkerSpread';
import { getCurrentShopId } from '../utils/currentShop';
import { useTranslation } from '../i18n';

export const SORT_OPTIONS = [
  { value: 'recommended', label: 'Recommended' },
  { value: 'distance', label: 'Distance' },
  { value: 'rating', label: 'Rating' },
];

export const RATING_FILTER_OPTIONS = [
  { value: null, label: 'Any rating' },
  { value: 3, label: '3+ stars' },
  { value: 4, label: '4+ stars' },
  { value: 4.5, label: '4.5+ stars' },
];

export const DISTANCE_FILTER_OPTIONS = [
  { value: null, label: 'Any distance' },
  { value: 10, label: 'Within 10 km' },
  { value: 25, label: 'Within 25 km' },
  { value: 50, label: 'Within 50 km' },
  { value: 100, label: 'Within 100 km' },
];

function normalizeOwnShopId(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function useServiceCenterDiscovery({
  initialCitySlug = null,
  initialRepairType = null,
  initialVehicleType = null,
  initialBrandSlug = null,
  /** Partner "see yourself" / current shop — marks isMyShop on lean map rows. */
  ownShopId = null,
} = {}) {
  const [allShops, setAllShops] = useState([]);
  const [resolvedOwnShopId, setResolvedOwnShopId] = useState(() => normalizeOwnShopId(ownShopId));
  const [resultMeta, setResultMeta] = useState({
    count: 0,
    truncated: false,
    limit: 0,
    scope: null,
  });
  const [loading, setLoading] = useState(true);
  const [addressQuery, setAddressQuery] = useState('');
  const [activeSearchTerm, setActiveSearchTerm] = useState('');
  const [selectedVehicleType, setSelectedVehicleType] = useState(initialVehicleType);
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [selectedRepairType, setSelectedRepairType] = useState(initialRepairType || '');
  const [selectedBrand, setSelectedBrand] = useState(null);
  const [brandSlug, setBrandSlug] = useState(initialBrandSlug);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [openNowOnly, setOpenNowOnly] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [showClosed, setShowClosed] = useState(false);
  const [minRating, setMinRating] = useState(null);
  const [radiusKm, setRadiusKm] = useState(null);
  const [citySlug, setCitySlug] = useState(initialCitySlug);
  const [matchedCity, setMatchedCity] = useState(null);
  const [sort, setSort] = useState('recommended');
  const [repairTypes, setRepairTypes] = useState([]);
  const [brands, setBrands] = useState([]);
  const [taxonomyLoaded, setTaxonomyLoaded] = useState(false);
  const [userLocation, setUserLocation] = useState(null);
  const [userLocatedExplicitly, setUserLocatedExplicitly] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [authRequired, setAuthRequired] = useState(false);
  const { t, locale } = useTranslation();

  const activeSearchRef = useRef('');
  const matchedCityRef = useRef(null);
  const citySlugRef = useRef(initialCitySlug);
  const userLocRef = useRef(null);
  const lastAnalyticsFingerprintRef = useRef('');
  const fetchGenRef = useRef(0);
  /** Last map-camera bbox — keeps Europe / street zoom scope across filter refetches. */
  const viewportGeoRef = useRef(null);

  activeSearchRef.current = activeSearchTerm;
  matchedCityRef.current = matchedCity;
  citySlugRef.current = citySlug;
  // Use any resolved coords for API geo scope; distance labels stay gated on explicit GPS.
  userLocRef.current = userLocation;

  useEffect(() => {
    const fromRoute = normalizeOwnShopId(ownShopId);
    if (fromRoute != null) {
      setResolvedOwnShopId(fromRoute);
      return undefined;
    }
    let alive = true;
    getCurrentShopId()
      .then((raw) => {
        if (!alive) return;
        setResolvedOwnShopId(normalizeOwnShopId(raw));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [ownShopId]);

  const categoryOptions = useMemo(
    () => buildCategoryFilterOptions(repairTypes, { t, locale }),
    [repairTypes, t, locale]
  );

  const repairTypeChipOptions = useMemo(() => {
    const rows = repairTypes
      .map((rt) => normalizeRepairTypeForFilter(rt, { t, locale }))
      .filter(Boolean);
    if (!selectedCategory) return rows;
    return rows.filter((rt) => rt.category_slug === selectedCategory);
  }, [repairTypes, selectedCategory, t, locale]);

  const shops = useMemo(() => {
    const term = activeSearchTerm.trim();
    const citySearch =
      matchedCity
      && term
      && (
        normalizeDiscoverySearchTerm(term) === normalizeDiscoverySearchTerm(matchedCity.name)
        || normalizeDiscoverySearchTerm(term) === normalizeDiscoverySearchTerm(matchedCity.slug_en)
        || normalizeDiscoverySearchTerm(term) === normalizeDiscoverySearchTerm(matchedCity.slug_bg)
      );
    const base =
      !term || citySearch
        ? sortDiscoveryItems(allShops, sort)
        : sortDiscoveryItems(
            allShops.filter((shop) => shopMatchesSearchTerm(shop, term)),
            sort
          );
    // Lean map API omits `users` — mark ownership by current/focus shop id instead.
    if (!Number.isInteger(resolvedOwnShopId)) return base;
    return base.map((shop) => ({
      ...shop,
      isMyShop: Number(shop.id) === resolvedOwnShopId,
    }));
  }, [allShops, activeSearchTerm, matchedCity, sort, resolvedOwnShopId]);

  const loadFilterTaxonomy = useCallback(async () => {
    if (taxonomyLoaded) return;
    try {
      const [typesData, brandsData] = await Promise.all([
        fetchRepairTypesCached(async () => {
          const res = await fetch(`${API_BASE_URL}/api/repairs/types/`);
          const data = await res.json();
          if (!res.ok || !Array.isArray(data)) throw new Error('repair types');
          return data;
        }),
        fetchVehicleMakesCached(async () => {
          const res = await fetch(`${API_BASE_URL}/api/vehicles/makes/`);
          const data = await res.json();
          if (!res.ok || !Array.isArray(data)) throw new Error('vehicle makes');
          return data;
        }),
      ]);
      setRepairTypes(typesData);
      setBrands(brandsData);
      hydrateSeoSlugCatalog({ repairTypes: typesData, brands: brandsData });
      setTaxonomyLoaded(true);
    } catch (e) {
      console.warn('Discovery: could not load filter taxonomy', e);
    }
  }, [taxonomyLoaded]);

  useEffect(() => {
    if (!initialBrandSlug || !brands.length) return;
    const brandId = brandIdFromSlug(initialBrandSlug, brands);
    if (brandId != null) {
      setSelectedBrand(brandId);
      setBrandSlug(initialBrandSlug);
    }
  }, [initialBrandSlug, brands]);

  useEffect(() => {
    loadFilterTaxonomy().catch(() => {});
  }, [loadFilterTaxonomy]);

  useEffect(() => {
    // Deep links (e.g. /oil-change/sofia from reminder emails) set repair type before
    // taxonomy loads. Do not clear while chips are still empty — that dropped the filter
    // and showed unrelated pins (road assistance, etc.).
    if (!selectedRepairType || !taxonomyLoaded) return;
    const existsInCatalog = repairTypes.some((rt) => {
      const normalized = normalizeRepairTypeForFilter(rt, { t, locale });
      return normalized?.slug === selectedRepairType;
    });
    if (!existsInCatalog) {
      setSelectedRepairType('');
      return;
    }
    if (
      selectedCategory
      && !repairTypeChipOptions.some((rt) => rt.slug === selectedRepairType)
    ) {
      setSelectedCategory(null);
    }
  }, [
    repairTypeChipOptions,
    repairTypes,
    selectedCategory,
    selectedRepairType,
    taxonomyLoaded,
    t,
    locale,
  ]);

  const shouldUseCityFilter = useCallback((term, city, slug) => {
    if (!slug || !city || !term) return false;
    const q = normalizeDiscoverySearchTerm(term);
    return (
      q === normalizeDiscoverySearchTerm(city.name)
      || q === normalizeDiscoverySearchTerm(city.slug_en)
      || q === normalizeDiscoverySearchTerm(city.slug_bg)
    );
  }, []);

  /**
   * @param {{ mode?: 'nearby' | 'viewport', min_lat?: number, max_lat?: number, min_lon?: number, max_lon?: number } | null} geoOverride
   * - nearby: clear viewport lock, soft ~75 km around GPS/IP/Sofia
   * - viewport: lock fetch to map bbox (Europe zoom-out / street zoom-in)
   * - omitted: reuse last viewport bbox when set, else soft nearby
   */
  const fetchShops = useCallback(async (geoOverride = null) => {
    const gen = ++fetchGenRef.current;
    const silentViewport =
      geoOverride?.mode === 'viewport'
      || (geoOverride == null && viewportGeoRef.current != null);
    if (!silentViewport) setLoading(true);
    setLoadError(null);
    setAuthRequired(false);
    let hadValidToken = false;
    try {
      const token = await AsyncStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
      hadValidToken = !!token && token !== 'null' && token !== 'undefined';

      if (geoOverride?.mode === 'nearby') {
        viewportGeoRef.current = null;
      } else if (
        geoOverride?.mode === 'viewport'
        && Number.isFinite(geoOverride.min_lat)
        && Number.isFinite(geoOverride.max_lat)
        && Number.isFinite(geoOverride.min_lon)
        && Number.isFinite(geoOverride.max_lon)
      ) {
        viewportGeoRef.current = {
          min_lat: geoOverride.min_lat,
          max_lat: geoOverride.max_lat,
          min_lon: geoOverride.min_lon,
          max_lon: geoOverride.max_lon,
        };
      }

      const rawTerm = activeSearchRef.current.trim();
      const currentCity = matchedCityRef.current;
      const currentCitySlug = citySlugRef.current;
      const useCityFilter = shouldUseCityFilter(rawTerm, currentCity, currentCitySlug);

      // Full pin dump by default (PHP-era). Optional radius only when user picks a distance filter.
      const filters = { sort };
      if (rawTerm && !useCityFilter) filters.search = rawTerm;
      if (currentCitySlug) filters.city_slug = currentCitySlug;
      if (selectedVehicleType) filters.vehicle_type = selectedVehicleType;
      if (selectedCategory) filters.category = selectedCategory;
      if (selectedRepairType) filters.repair_type = selectedRepairType;
      if (verifiedOnly) filters.verified = true;
      if (openNowOnly) filters.open_now = true;
      if (showInactive) filters.show_inactive = true;
      if (showClosed) filters.show_closed = true;
      if (minRating != null) filters.min_rating = minRating;
      if (selectedBrand) filters.brand = selectedBrand;
      // Soft nearby radius by default — full national dumps make the map feel stuck.
      // After the user pans/zooms, lock to viewport bbox so Europe zoom-out works.
      // City alone → city_slug scope. City + distance → geo circle around city center
      // (so Bansko + 50km includes nearby shops, not only city_slug matches).
      const loc = userLocRef.current;
      const hasCityScope = Boolean(currentCitySlug);
      const cityLat = Number(currentCity?.latitude);
      const cityLon = Number(currentCity?.longitude);
      const hasCityCoords =
        Number.isFinite(cityLat)
        && Number.isFinite(cityLon)
        && Math.abs(cityLat) <= 90
        && Math.abs(cityLon) <= 180;
      const viewport = viewportGeoRef.current;

      if (radiusKm != null && hasCityCoords) {
        filters.lat = cityLat;
        filters.lon = cityLon;
        filters.radius_km = radiusKm;
        delete filters.city_slug;
      } else if (radiusKm != null && loc) {
        // Explicit distance chip wins over free pan/zoom bbox.
        filters.lat = loc[0];
        filters.lon = loc[1];
        filters.radius_km = radiusKm;
      } else if (hasCityScope) {
        // Keep city_slug already set; no soft GPS radius while city-scoped.
      } else if (viewport) {
        filters.min_lat = viewport.min_lat;
        filters.max_lat = viewport.max_lat;
        filters.min_lon = viewport.min_lon;
        filters.max_lon = viewport.max_lon;
      } else if (loc) {
        filters.lat = loc[0];
        filters.lon = loc[1];
        filters.radius_km = DEFAULT_NEARBY_RADIUS_KM;
      } else {
        filters.lat = DISCOVERY_DEFAULT_CENTER.lat;
        filters.lon = DISCOVERY_DEFAULT_CENTER.lon;
        filters.radius_km = DEFAULT_NEARBY_RADIUS_KM;
      }

      const headers = hadValidToken ? { Authorization: `Bearer ${token}` } : {};
      const payload = await getServiceCenters(filters, { headers });
      if (gen !== fetchGenRef.current) return;

      const shopsArray = payload.results || [];
      // Ownership (isMyShop) is applied in the shops memo via resolvedOwnShopId —
      // lean map payloads omit `users`, so user-id matching never worked.
      const { shops: uniqueShops, duplicateIds } = dedupeShopsByListId(shopsArray);

      logMapDiscoveryData({
        api_count: shopsArray.length,
        normalized_count: shopsArray.length,
        unique_count: uniqueShops.length,
        duplicate_ids: duplicateIds,
        truncated: payload.truncated,
        scope: payload.scope,
      });

      setAllShops(uniqueShops);
      setResultMeta({
        count: payload.count,
        truncated: payload.truncated,
        limit: payload.limit,
        scope: payload.scope,
      });
    } catch (error) {
      if (gen !== fetchGenRef.current) return;
      const status = error.response?.status;
      console.error('Error fetching shops:', error);
      setAllShops([]);
      setResultMeta({ count: 0, truncated: false, limit: 0, scope: null });
      if (status === 401) {
        setAuthRequired(true);
        setLoadError(error.message || 'Sign in required to view service centers');
        if (hadValidToken) {
          AsyncStorage.multiRemove([
            STORAGE_KEYS.ACCESS_TOKEN,
            STORAGE_KEYS.REFRESH_TOKEN,
            STORAGE_KEYS.USER_ID,
          ]).catch(() => {});
        }
      } else {
        setLoadError(error.message || 'Could not load service centers');
      }
    } finally {
      if (gen === fetchGenRef.current) setLoading(false);
    }
  }, [
    selectedVehicleType,
    selectedCategory,
    selectedRepairType,
    verifiedOnly,
    openNowOnly,
    showInactive,
    showClosed,
    minRating,
    selectedBrand,
    radiusKm,
    sort,
    shouldUseCityFilter,
  ]);

  const runSearch = useCallback(async (termOverride) => {
    const term = String(
      termOverride !== undefined && termOverride !== null ? termOverride : addressQuery || '',
    ).trim();
    // Keep the controlled search field in sync when search runs from Enter / button / chips.
    setAddressQuery(term);
    setActiveSearchTerm(term);
    activeSearchRef.current = term;

    if (!term) {
      setMatchedCity(null);
      matchedCityRef.current = null;
      setCitySlug(null);
      citySlugRef.current = null;
      await fetchShops();
      return { matchedCity: null, citySlug: null };
    }

    let nextMatchedCity = null;
    let nextCitySlug = null;

    try {
      const cities = await searchDiscoveryCities(term, { country: 'BG', limit: 8 });
      // Prefer exact/prefix match; if API returned cities for Cyrillic/Latin query, take best.
      const match = findExactCityMatch(cities, term) || (cities.length === 1 ? cities[0] : null);
      if (match) {
        const slug = citySlugFromMatch(match);
        nextMatchedCity = match;
        nextCitySlug = slug;
        setMatchedCity(match);
        matchedCityRef.current = match;
        setCitySlug(slug);
        citySlugRef.current = slug;
      } else {
        setMatchedCity(null);
        matchedCityRef.current = null;
        setCitySlug(null);
        citySlugRef.current = null;
      }
    } catch (e) {
      console.warn('Discovery: city lookup failed', e);
      setMatchedCity(null);
      matchedCityRef.current = null;
      setCitySlug(null);
      citySlugRef.current = null;
    }

    await fetchShops();
    return { matchedCity: nextMatchedCity, citySlug: nextCitySlug };
  }, [addressQuery, fetchShops]);

  const clearFilters = useCallback(
    async ({ keepCitySlug = null } = {}) => {
      setSelectedVehicleType(null);
      setSelectedCategory(null);
      setSelectedRepairType('');
      setSelectedBrand(null);
      setBrandSlug(null);
      setVerifiedOnly(false);
      setOpenNowOnly(false);
      setShowInactive(false);
      setShowClosed(false);
      setMinRating(null);
      setRadiusKm(null);
      setAddressQuery('');
      setActiveSearchTerm('');
      activeSearchRef.current = '';
      if (keepCitySlug) {
        setCitySlug(keepCitySlug);
        citySlugRef.current = keepCitySlug;
      } else {
        setMatchedCity(null);
        matchedCityRef.current = null;
        setCitySlug(null);
        citySlugRef.current = null;
      }
      await fetchShops();
    },
    [fetchShops]
  );

  /** Chip / select city — no free-text required (works for BG/EN slugs). */
  const selectCity = useCallback((cityOrNull) => {
    if (!cityOrNull) {
      setMatchedCity(null);
      matchedCityRef.current = null;
      setCitySlug(null);
      citySlugRef.current = null;
      setAddressQuery('');
      setActiveSearchTerm('');
      activeSearchRef.current = '';
      return Promise.resolve(null);
    }
    const slug = citySlugFromMatch(cityOrNull);
    const label = cityOrNull.name || cityOrNull.slug_en || slug || '';
    const apply = (row) => {
      const next = {
        name: row?.name || label,
        slug_en: row?.slug_en || cityOrNull.slug_en || slug,
        slug_bg: row?.slug_bg || cityOrNull.slug_bg || null,
        latitude: row?.latitude ?? cityOrNull.latitude ?? null,
        longitude: row?.longitude ?? cityOrNull.longitude ?? null,
      };
      setMatchedCity(next);
      matchedCityRef.current = next;
      setCitySlug(citySlugFromMatch(next) || slug);
      citySlugRef.current = citySlugFromMatch(next) || slug;
      setAddressQuery(next.name);
      setActiveSearchTerm('');
      activeSearchRef.current = '';
      return next;
    };

    const hasCoords =
      Number.isFinite(Number(cityOrNull.latitude))
      && Number.isFinite(Number(cityOrNull.longitude));
    if (hasCoords) {
      return Promise.resolve(apply(cityOrNull));
    }

    // Popular chips often lack lat/lon — resolve from City API so radius works.
    const lookup = label || slug;
    return searchDiscoveryCities(lookup, { country: 'BG', limit: 8 })
      .then((rows) => {
        const list = Array.isArray(rows) ? rows : [];
        const match =
          list.find((c) => citySlugFromMatch(c) === slug)
          || list.find((c) => normalizeDiscoverySearchTerm(c.name) === normalizeDiscoverySearchTerm(label))
          || list[0]
          || null;
        return apply(match || cityOrNull);
      })
      .catch(() => apply(cityOrNull));
  }, []);

  const showAllInMatchedCity = useCallback(async () => {
    const slug = citySlugFromMatch(matchedCity) || citySlug || 'sofia';
    const cityName = matchedCity?.name || 'Sofia';
    setAddressQuery('');
    setActiveSearchTerm('');
    activeSearchRef.current = '';
    setMatchedCity({ name: cityName, slug_en: slug });
    matchedCityRef.current = { name: cityName, slug_en: slug };
    setCitySlug(slug);
    citySlugRef.current = slug;
    await fetchShops();
  }, [citySlug, fetchShops, matchedCity]);

  useEffect(() => {
    fetchShops().catch(() => {});
  }, [
    selectedVehicleType,
    selectedCategory,
    selectedRepairType,
    citySlug,
    verifiedOnly,
    openNowOnly,
    showInactive,
    showClosed,
    minRating,
    selectedBrand,
    radiusKm,
    sort,
    userLocatedExplicitly,
    fetchShops,
  ]);

  useEffect(() => {
    if (loading) return;

    const fingerprint = JSON.stringify({
      q: activeSearchTerm,
      city: citySlug,
      brand: selectedBrand,
      vehicle: selectedVehicleType,
      service: selectedRepairType,
      category: selectedCategory,
      verified: verifiedOnly,
      openNow: openNowOnly,
      rating: minRating,
      radius: radiusKm,
      sort,
      count: shops.length,
    });
    if (fingerprint === lastAnalyticsFingerprintRef.current) return;
    lastAnalyticsFingerprintRef.current = fingerprint;

    trackDiscoverySearch({
      activeSearchTerm,
      citySlug,
      selectedBrand,
      selectedVehicleType,
      selectedRepairType,
      selectedCategory,
      verifiedOnly,
      openNowOnly,
      minRating,
      radiusKm,
      sort,
      resultCount: shops.length,
    });
  }, [
    loading,
    activeSearchTerm,
    citySlug,
    selectedBrand,
    selectedVehicleType,
    selectedRepairType,
    selectedCategory,
    verifiedOnly,
    openNowOnly,
    showInactive,
    showClosed,
    minRating,
    radiusKm,
    sort,
    shops.length,
  ]);

  return {
    shops,
    ownShopId: resolvedOwnShopId,
    resultMeta,
    loading,
    addressQuery,
    setAddressQuery,
    activeSearchTerm,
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
    showInactive,
    setShowInactive,
    showClosed,
    setShowClosed,
    minRating,
    setMinRating,
    radiusKm,
    setRadiusKm,
    citySlug,
    setCitySlug,
    matchedCity,
    selectCity,
    sort,
    setSort,
    repairTypes,
    brands,
    categoryOptions,
    repairTypeChipOptions,
    userLocation,
    setUserLocation,
    userLocatedExplicitly,
    setUserLocatedExplicitly,
    fetchShops,
    runSearch,
    clearFilters,
    showAllInMatchedCity,
    loadFilterTaxonomy,
    taxonomyLoaded,
    loadError,
    authRequired,
    RATING_FILTER_OPTIONS,
    DISTANCE_FILTER_OPTIONS,
    SORT_OPTIONS,
  };
}
