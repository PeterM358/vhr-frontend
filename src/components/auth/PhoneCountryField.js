import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Searchbar, Text, TextInput, useTheme } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../constants/colors';
import {
  POPULAR_DIAL_COUNTRIES,
  countryDisplayName,
  filterDialCountries,
  findDialCountryByPrefix,
} from '../../constants/dialCountries';
import { useTranslation } from '../../i18n';
import { buildE164Phone } from '../../utils/phoneE164';

/**
 * Stripe-style compound phone field: country dial select + national number.
 */
export default function PhoneCountryField({
  prefix,
  national,
  onChangePrefix,
  onChangeNational,
  inputTheme,
  textColor = '#ffffff',
  helperText,
  style,
}) {
  const theme = useTheme();
  const { t, locale } = useTranslation();
  const insets = useSafeAreaInsets();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);

  const selected = useMemo(() => findDialCountryByPrefix(prefix), [prefix]);
  const composedE164 = useMemo(() => buildE164Phone(prefix, national), [prefix, national]);
  const authTheme = inputTheme || theme;

  const filtered = useMemo(() => {
    const q = String(query || '').trim();
    if (!q) {
      const popularIsos = new Set(POPULAR_DIAL_COUNTRIES.map((c) => c.iso));
      const rest = filterDialCountries('', locale).filter((c) => !popularIsos.has(c.iso));
      return { popular: POPULAR_DIAL_COUNTRIES, rest };
    }
    return { popular: [], rest: filterDialCountries(q, locale) };
  }, [query, locale]);

  const openPicker = () => {
    setQuery('');
    setPickerOpen(true);
  };

  const selectCountry = (country) => {
    if (country?.dial) onChangePrefix?.(country.dial);
    setPickerOpen(false);
  };

  const listData = useMemo(() => {
    const rows = [];
    if (filtered.popular.length) {
      rows.push({ type: 'header', key: 'popular', label: t('auth.phoneCountryPopular') });
      filtered.popular.forEach((c) => rows.push({ type: 'country', key: `p-${c.iso}`, country: c }));
    }
    if (filtered.rest.length) {
      if (filtered.popular.length) {
        rows.push({ type: 'header', key: 'all', label: t('auth.phoneCountryAll') });
      }
      filtered.rest.forEach((c) => rows.push({ type: 'country', key: `a-${c.iso}-${c.dial}`, country: c }));
    }
    return rows;
  }, [filtered, t]);

  return (
    <View style={style}>
      <View
        style={[
          styles.shell,
          focused || pickerOpen ? styles.shellFocused : null,
        ]}
      >
        <Pressable
          onPress={openPicker}
          accessibilityRole="button"
          accessibilityLabel={t('auth.phoneCountrySelect')}
          style={styles.countryBtn}
        >
          <Text style={styles.flag}>{selected?.flag || '🌐'}</Text>
          <Text style={[styles.dial, { color: textColor }]}>
            {selected?.dial || prefix || '+'}
          </Text>
          <MaterialCommunityIcons name="chevron-down" size={18} color="rgba(226,232,240,0.75)" />
        </Pressable>
        <View style={styles.divider} />
        <TextInput
          label={t('auth.phoneNumber')}
          mode="flat"
          theme={authTheme}
          underlineColor="transparent"
          activeUnderlineColor="transparent"
          textColor={textColor}
          value={national}
          onChangeText={(v) => onChangeNational?.(String(v || '').replace(/[^\d\s]/g, ''))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          keyboardType="phone-pad"
          style={styles.nationalInput}
          dense
        />
      </View>
      {composedE164 ? (
        <Text style={styles.previewText}>
          {t('auth.phoneWillSaveAs', { phone: composedE164 })}
        </Text>
      ) : null}
      {helperText && String(helperText).trim() ? (
        <Text style={styles.helperText}>{helperText}</Text>
      ) : null}

      <Modal
        visible={pickerOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setPickerOpen(false)}
      >
        <View style={styles.modalRoot}>
          <Pressable style={styles.backdrop} onPress={() => setPickerOpen(false)} />
          <View
            style={[
              styles.sheet,
              { paddingBottom: Math.max(insets.bottom, 16) },
            ]}
          >
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>{t('auth.phoneCountrySelect')}</Text>
            <Searchbar
              placeholder={t('auth.phoneCountrySearch')}
              value={query}
              onChangeText={setQuery}
              style={styles.search}
              inputStyle={styles.searchInput}
              iconColor="rgba(226,232,240,0.7)"
              placeholderTextColor="rgba(226,232,240,0.45)"
            />
            <FlatList
              data={listData}
              keyExtractor={(item) => item.key}
              keyboardShouldPersistTaps="handled"
              style={styles.list}
              ListEmptyComponent={
                <Text style={styles.empty}>{t('auth.phoneCountryEmpty')}</Text>
              }
              renderItem={({ item }) => {
                if (item.type === 'header') {
                  return <Text style={styles.sectionHeader}>{item.label}</Text>;
                }
                const c = item.country;
                const active = selected?.iso === c.iso && selected?.dial === c.dial;
                return (
                  <Pressable
                    onPress={() => selectCountry(c)}
                    style={[styles.row, active ? styles.rowActive : null]}
                  >
                    <Text style={styles.rowFlag}>{c.flag}</Text>
                    <View style={styles.rowText}>
                      <Text style={styles.rowName}>{countryDisplayName(c, locale)}</Text>
                      <Text style={styles.rowDial}>{c.dial}</Text>
                    </View>
                    {active ? (
                      <MaterialCommunityIcons name="check" size={20} color={COLORS.ACCENT} />
                    ) : null}
                  </Pressable>
                );
              }}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(148,163,184,0.45)',
    borderRadius: 10,
    backgroundColor: 'rgba(7,17,31,0.55)',
    minHeight: 56,
    overflow: 'hidden',
  },
  shellFocused: {
    borderColor: COLORS.ACCENT,
  },
  countryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 12,
    paddingRight: 8,
    gap: 6,
    minWidth: 108,
    alignSelf: 'stretch',
  },
  flag: {
    fontSize: 18,
  },
  dial: {
    fontSize: 15,
    fontWeight: '600',
  },
  divider: {
    width: 1,
    alignSelf: 'stretch',
    backgroundColor: 'rgba(148,163,184,0.35)',
    marginVertical: 10,
  },
  nationalInput: {
    flex: 1,
    backgroundColor: 'transparent',
    height: 56,
  },
  previewText: {
    marginTop: 8,
    color: '#93c5fd',
    fontSize: 13,
    fontWeight: '600',
  },
  helperText: {
    marginTop: 6,
    color: 'rgba(226,232,240,0.65)',
    fontSize: 12,
  },
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(2,6,23,0.55)',
  },
  sheet: {
    maxHeight: '78%',
    backgroundColor: '#0b1220',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(148,163,184,0.25)',
    paddingHorizontal: 14,
    paddingTop: 8,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(148,163,184,0.45)',
    marginBottom: 10,
  },
  sheetTitle: {
    color: '#f8fafc',
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 10,
  },
  search: {
    backgroundColor: 'rgba(15,23,42,0.9)',
    marginBottom: 8,
    borderRadius: 10,
  },
  searchInput: {
    color: '#f8fafc',
  },
  list: {
    flexGrow: 0,
  },
  sectionHeader: {
    color: 'rgba(226,232,240,0.55)',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginTop: 10,
    marginBottom: 4,
    paddingHorizontal: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 8,
    gap: 10,
  },
  rowActive: {
    backgroundColor: 'rgba(59,130,246,0.14)',
  },
  rowFlag: {
    fontSize: 22,
    width: 28,
    textAlign: 'center',
  },
  rowText: {
    flex: 1,
  },
  rowName: {
    color: '#f8fafc',
    fontSize: 15,
    fontWeight: '600',
  },
  rowDial: {
    color: 'rgba(226,232,240,0.65)',
    fontSize: 13,
    marginTop: 2,
  },
  empty: {
    color: 'rgba(226,232,240,0.65)',
    textAlign: 'center',
    paddingVertical: 24,
  },
});
