/**
 * Stripe-style city field: one input, type-ahead suggestions (BG/EN prefixes).
 * Replaces the broken "search box + native Picker" pattern.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';

import { getCitiesForCountry } from '../../api/profiles';
import { COLORS } from '../../constants/colors';
import { useTranslation } from '../../i18n';
import { formatCitySuggestionLabel } from '../../utils/discoverySearch';
import { sortCitiesForPicker } from '../../utils/sortCitiesForPicker';

const DEBOUNCE_MS = 220;
const MIN_QUERY = 1;

export default function CitySearchField({
  countryId,
  countryName = '',
  cityId = null,
  cityName = '',
  onChange,
  disabled = false,
  style,
}) {
  const { t, locale } = useTranslation();
  const [query, setQuery] = useState(() => String(cityName || ''));
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [dirty, setDirty] = useState(false);
  const requestIdRef = useRef(0);
  const debounceRef = useRef(null);

  // Keep field in sync when map-pick / parent sets city without typing.
  useEffect(() => {
    if (!dirty) {
      setQuery(String(cityName || ''));
    }
  }, [cityId, cityName, dirty]);

  useEffect(() => {
    setDirty(false);
    setQuery(String(cityName || ''));
    setSuggestions([]);
    setOpen(false);
  }, [countryId]);

  useEffect(
    () => () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    },
    [],
  );

  const fetchSuggestions = useCallback(
    async (term) => {
      if (!countryId || disabled) {
        setSuggestions([]);
        setOpen(false);
        setLoading(false);
        return;
      }
      const q = String(term || '').trim();
      const reqId = ++requestIdRef.current;
      setLoading(true);
      try {
        const rows = await getCitiesForCountry(countryId, {
          search: q.length >= MIN_QUERY ? q : undefined,
          limit: q.length >= MIN_QUERY ? 40 : 30,
          force: true,
        });
        if (reqId !== requestIdRef.current) return;
        const sorted = sortCitiesForPicker(Array.isArray(rows) ? rows : [], countryName);
        setSuggestions(sorted);
        setOpen(true);
      } catch {
        if (reqId !== requestIdRef.current) return;
        setSuggestions([]);
        setOpen(false);
      } finally {
        if (reqId === requestIdRef.current) setLoading(false);
      }
    },
    [countryId, countryName, disabled],
  );

  const handleChangeText = useCallback(
    (text) => {
      setDirty(true);
      setQuery(text);
      // Typing means selection is no longer trusted until they pick a row.
      if (cityId != null) {
        onChange?.({ id: null, name: '' });
      }
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        fetchSuggestions(text).catch(() => {});
      }, DEBOUNCE_MS);
    },
    [cityId, fetchSuggestions, onChange],
  );

  const handleFocus = useCallback(() => {
    if (disabled || !countryId) return;
    fetchSuggestions(query).catch(() => {});
  }, [countryId, disabled, fetchSuggestions, query]);

  const handleSelect = useCallback(
    (city) => {
      if (!city?.id) return;
      const label = formatCitySuggestionLabel(city, locale) || city.name || '';
      setQuery(label);
      setDirty(false);
      setSuggestions([]);
      setOpen(false);
      onChange?.({ id: Number(city.id), name: city.name || label });
    },
    [locale, onChange],
  );

  const handleClear = useCallback(() => {
    setDirty(true);
    setQuery('');
    setSuggestions([]);
    setOpen(false);
    onChange?.({ id: null, name: '' });
    fetchSuggestions('').catch(() => {});
  }, [fetchSuggestions, onChange]);

  const emptyHint = !countryId
    ? t('partnerOnboarding.chooseCountryFirst', null, 'Choose country first')
    : loading
      ? t('common.loading', null, 'Loading…')
      : t('partnerOnboarding.cityNoMatches', null, 'No cities match — try another spelling');

  return (
    <View style={[styles.wrap, style]}>
      <TextInput
        mode="outlined"
        label={t('partnerOnboarding.city', null, 'City')}
        value={query}
        onChangeText={handleChangeText}
        onFocus={handleFocus}
        style={styles.input}
        editable={!disabled && countryId != null && countryId !== ''}
        placeholder={t(
          'partnerOnboarding.citySearchPlaceholder',
          null,
          'Start typing — Sofia, София, sof…',
        )}
        autoCorrect={false}
        autoCapitalize="none"
        right={
          loading ? (
            <TextInput.Icon icon={() => <ActivityIndicator size={16} color={COLORS.PRIMARY} />} />
          ) : query ? (
            <TextInput.Icon icon="close" onPress={handleClear} forceTextInputFocus={false} />
          ) : (
            <TextInput.Icon icon="magnify" />
          )
        }
      />

      {open && !disabled && countryId ? (
        <View style={styles.suggestBox}>
          {suggestions.length === 0 ? (
            <Text style={styles.emptyText}>{emptyHint}</Text>
          ) : (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled
              style={styles.suggestScroll}
            >
              {suggestions.map((city) => {
                const active = cityId != null && Number(city.id) === Number(cityId);
                return (
                  <Pressable
                    key={city.id}
                    onPress={() => handleSelect(city)}
                    style={({ pressed }) => [
                      styles.suggestRow,
                      active && styles.suggestRowActive,
                      pressed && styles.suggestRowPressed,
                    ]}
                  >
                    <MaterialCommunityIcons
                      name={active ? 'check-circle' : 'map-marker-outline'}
                      size={16}
                      color={active ? COLORS.PRIMARY : '#64748b'}
                    />
                    <Text
                      style={[styles.suggestText, active && styles.suggestTextActive]}
                      numberOfLines={1}
                    >
                      {formatCitySuggestionLabel(city, locale)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 8,
    zIndex: 2,
  },
  input: {
    backgroundColor: '#fff',
  },
  suggestBox: {
    marginTop: 4,
    borderRadius: 12,
    backgroundColor: '#fff',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(15,23,42,0.12)',
    overflow: 'hidden',
    shadowColor: '#0f172a',
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  suggestScroll: {
    maxHeight: 220,
  },
  suggestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(15,23,42,0.06)',
  },
  suggestRowActive: {
    backgroundColor: 'rgba(37,99,235,0.08)',
  },
  suggestRowPressed: {
    backgroundColor: 'rgba(37,99,235,0.12)',
  },
  suggestText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: '#0f172a',
  },
  suggestTextActive: {
    color: COLORS.PRIMARY,
  },
  emptyText: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 13,
    color: '#94a3b8',
  },
});
