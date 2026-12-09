/**
 * Discovery city picker — popular chips + search (no dump of all BG cities).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';

import { searchDiscoveryCities } from '../../api/profiles';
import { COLORS } from '../../styles/colors';
import { useTranslation } from '../../i18n';
import {
  DISCOVERY_CITY_CHIPS,
  formatCitySuggestionLabel,
} from '../../utils/discoverySearch';

const DEBOUNCE_MS = 260;
const SEARCH_LIMIT = 12;

export default function DiscoveryCityPickerModal({
  visible,
  onClose,
  onSelectCity,
  citySlug = null,
  cityLabel = '',
}) {
  const { t, locale } = useTranslation();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const debounceRef = useRef(null);
  const requestIdRef = useRef(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!visible) {
      setQuery('');
      setResults([]);
      setLoading(false);
      return;
    }
    const tFocus = setTimeout(() => inputRef.current?.focus?.(), 280);
    return () => clearTimeout(tFocus);
  }, [visible]);

  useEffect(
    () => () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    },
    [],
  );

  const runSearch = useCallback(async (term) => {
    const q = String(term || '').trim();
    if (q.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    const reqId = ++requestIdRef.current;
    setLoading(true);
    try {
      const cities = await searchDiscoveryCities(q, { country: 'BG', limit: SEARCH_LIMIT });
      if (reqId !== requestIdRef.current) return;
      setResults(Array.isArray(cities) ? cities : []);
    } catch {
      if (reqId !== requestIdRef.current) return;
      setResults([]);
    } finally {
      if (reqId === requestIdRef.current) setLoading(false);
    }
  }, []);

  const handleChangeText = useCallback(
    (text) => {
      setQuery(text);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        runSearch(text).catch(() => {});
      }, DEBOUNCE_MS);
    },
    [runSearch],
  );

  const pick = useCallback(
    (city) => {
      Keyboard.dismiss();
      onSelectCity?.(city);
      onClose?.();
    },
    [onClose, onSelectCity],
  );

  const clearCity = useCallback(() => {
    Keyboard.dismiss();
    onSelectCity?.(null);
    onClose?.();
  }, [onClose, onSelectCity]);

  const searching = String(query || '').trim().length >= 2;

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>{t('serviceCenters.cityPickerTitle')}</Text>
            <Pressable onPress={onClose} hitSlop={8} style={styles.closeBtn}>
              <MaterialCommunityIcons name="close" size={22} color="#64748b" />
            </Pressable>
          </View>

          <View style={styles.searchRow}>
            <MaterialCommunityIcons name="magnify" size={18} color="#64748b" />
            <TextInput
              ref={inputRef}
              value={query}
              onChangeText={handleChangeText}
              placeholder={t('serviceCenters.cityPickerSearchPlaceholder')}
              placeholderTextColor="#94a3b8"
              style={styles.searchInput}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              clearButtonMode="while-editing"
            />
            {loading ? <ActivityIndicator size="small" color={COLORS.primary} /> : null}
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
          >
            {citySlug || cityLabel ? (
              <Pressable style={styles.clearRow} onPress={clearCity}>
                <MaterialCommunityIcons name="close-circle-outline" size={18} color="#64748b" />
                <Text style={styles.clearText}>
                  {t('serviceCenters.cityPickerClear', {
                    city: cityLabel || citySlug,
                  })}
                </Text>
              </Pressable>
            ) : (
              <Pressable
                style={[styles.row, !citySlug && styles.rowSelected]}
                onPress={clearCity}
              >
                <MaterialCommunityIcons
                  name="crosshairs-gps"
                  size={18}
                  color={!citySlug ? COLORS.primary : '#64748b'}
                />
                <Text style={[styles.rowText, !citySlug && styles.rowTextSelected]}>
                  {t('serviceCenters.anyCity')}
                </Text>
              </Pressable>
            )}

            {!searching ? (
              <>
                <Text style={styles.sectionLabel}>{t('serviceCenters.cityPickerPopular')}</Text>
                {DISCOVERY_CITY_CHIPS.map((city) => {
                  const selected =
                    citySlug === city.slug_en || citySlug === city.slug_bg;
                  const label = t(
                    `serviceCenters.cities.${city.nameKey}`,
                    null,
                    city.slug_en,
                  );
                  return (
                    <Pressable
                      key={city.slug_en}
                      style={[styles.row, selected && styles.rowSelected]}
                      onPress={() =>
                        pick({
                          ...city,
                          name: label,
                        })
                      }
                    >
                      <MaterialCommunityIcons
                        name="map-marker-outline"
                        size={18}
                        color={selected ? COLORS.primary : '#64748b'}
                      />
                      <Text style={[styles.rowText, selected && styles.rowTextSelected]}>
                        {label}
                      </Text>
                      {selected ? (
                        <MaterialCommunityIcons
                          name="check"
                          size={18}
                          color={COLORS.primary}
                        />
                      ) : null}
                    </Pressable>
                  );
                })}
              </>
            ) : (
              <>
                <Text style={styles.sectionLabel}>{t('serviceCenters.cityPickerResults')}</Text>
                {!loading && results.length === 0 ? (
                  <Text style={styles.empty}>{t('serviceCenters.cityPickerEmpty')}</Text>
                ) : (
                  results.map((city) => {
                    const selected =
                      citySlug === city.slug_en || citySlug === city.slug_bg;
                    const label = formatCitySuggestionLabel(city, locale) || city.name;
                    return (
                      <Pressable
                        key={city.id || city.slug_en || city.name}
                        style={[styles.row, selected && styles.rowSelected]}
                        onPress={() => pick(city)}
                      >
                        <MaterialCommunityIcons
                          name="map-marker-outline"
                          size={18}
                          color={selected ? COLORS.primary : '#64748b'}
                        />
                        <Text
                          style={[styles.rowText, selected && styles.rowTextSelected]}
                          numberOfLines={1}
                        >
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })
                )}
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  sheet: {
    maxHeight: '78%',
    backgroundColor: '#fff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingBottom: 20,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#cbd5e1',
    marginTop: 8,
    marginBottom: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0f172a',
  },
  closeBtn: { padding: 4 },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#f1f5f9',
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: '#0f172a',
    padding: 0,
  },
  scroll: { maxHeight: 420 },
  scrollContent: { paddingHorizontal: 8, paddingBottom: 24 },
  sectionLabel: {
    marginTop: 12,
    marginBottom: 4,
    marginHorizontal: 12,
    fontSize: 12,
    fontWeight: '700',
    color: '#64748b',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  rowSelected: {
    backgroundColor: 'rgba(37, 99, 235, 0.08)',
  },
  rowText: {
    flex: 1,
    fontSize: 15,
    color: '#0f172a',
    fontWeight: '500',
  },
  rowTextSelected: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  clearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  clearText: {
    fontSize: 14,
    color: '#64748b',
    fontWeight: '600',
  },
  empty: {
    marginHorizontal: 12,
    marginTop: 8,
    fontSize: 14,
    color: '#94a3b8',
  },
});
