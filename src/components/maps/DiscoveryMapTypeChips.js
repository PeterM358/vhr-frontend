/**
 * Map type chips — where category icons + counts live.
 * Locate / pan → see nearby counts (Гуми 12 · Преглед 4 · …); tap to filter
 * the ordinary pins on the map.
 */

import React, { useMemo } from 'react';
import { ScrollView, Pressable, Text, StyleSheet, View } from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';

import { useTranslation } from '../../i18n';
import { resolveShopMapPinKey } from '../../utils/resolveShopMapPin';
import { getMapPinDefinition } from '../../utils/pinRegistry';
import { COLORS } from '../../styles/colors';

const PREFERRED_ORDER = [
  'tire_center',
  'body_shop',
  'glass_repair',
  'diagnostics',
  'vehicle_inspection',
  'car_wash',
  'general_service',
  'road_assistance',
  'oil_change',
];

/**
 * @param {object} props
 * @param {object[]} props.shops
 * @param {string|null} props.selectedKey
 * @param {(key: string|null) => void} props.onSelect
 */
export default function DiscoveryMapTypeChips({ shops = [], selectedKey = null, onSelect }) {
  const { t } = useTranslation();

  const chips = useMemo(() => {
    const counts = new Map();
    for (const shop of shops || []) {
      const key = resolveShopMapPinKey(shop);
      if (!key) continue;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const keys = [...counts.keys()].sort((a, b) => {
      const ia = PREFERRED_ORDER.indexOf(a);
      const ib = PREFERRED_ORDER.indexOf(b);
      if (ia !== ib) {
        if (ia < 0) return 1;
        if (ib < 0) return -1;
        return ia - ib;
      }
      return (counts.get(b) || 0) - (counts.get(a) || 0);
    });
    return keys.slice(0, 10).map((key) => {
      const def = getMapPinDefinition(key);
      return {
        key,
        count: counts.get(key) || 0,
        label: t(`mapPins.${key}`, null, def?.label || key),
        color: def?.color || COLORS.primary,
        icon: def?.icon || 'wrench',
      };
    });
  }, [shops, t]);

  if (!chips.length) return null;

  return (
    <View style={styles.wrap}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          onPress={() => onSelect?.(null)}
          style={({ pressed }) => [
            styles.chip,
            !selectedKey && styles.chipSelected,
            pressed && styles.chipPressed,
          ]}
          accessibilityRole="button"
          accessibilityState={{ selected: !selectedKey }}
        >
          <Text style={[styles.chipText, !selectedKey && styles.chipTextSelected]} numberOfLines={1}>
            {t('serviceCenters.any', null, 'All')}
          </Text>
        </Pressable>
        {chips.map((chip) => {
          const selected = selectedKey === chip.key;
          return (
            <Pressable
              key={chip.key}
              onPress={() => onSelect?.(selected ? null : chip.key)}
              style={({ pressed }) => [
                styles.chip,
                selected && styles.chipSelected,
                selected && { borderColor: chip.color },
                pressed && styles.chipPressed,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected }}
            >
              <View style={[styles.iconWrap, { backgroundColor: chip.color }]}>
                <MaterialCommunityIcons name={chip.icon} size={12} color="#fff" />
              </View>
              <Text
                style={[styles.chipText, selected && styles.chipTextSelected]}
                numberOfLines={1}
              >
                {chip.label}
              </Text>
              <Text style={styles.count}>{chip.count}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(15,23,42,0.12)',
  },
  chipSelected: {
    backgroundColor: '#eff6ff',
    borderColor: COLORS.primary,
  },
  chipPressed: {
    opacity: 0.85,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
    maxWidth: 110,
  },
  chipTextSelected: {
    color: COLORS.primary,
  },
  count: {
    fontSize: 11,
    fontWeight: '600',
    color: '#94a3b8',
  },
  iconWrap: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
