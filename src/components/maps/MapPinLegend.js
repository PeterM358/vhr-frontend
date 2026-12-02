/**
 * Compact discovery map legend: pin meanings for types currently on the map + "You".
 */

import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';

import { getMapPinDefinition } from '../../utils/pinRegistry';
import { resolveShopMapPinKey } from '../../utils/resolveShopMapPin';
import { useTranslation } from '../../i18n';

const MAX_TYPE_ROWS = 5;

/**
 * @param {object} props
 * @param {object[]} props.shops
 * @param {boolean} [props.showYou]
 * @param {object} [props.style]
 */
export default function MapPinLegend({ shops = [], showYou = false, style }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  const typeRows = useMemo(() => {
    const counts = new Map();
    (shops || []).forEach((shop) => {
      const key = resolveShopMapPinKey(shop);
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_TYPE_ROWS)
      .map(([key]) => {
        const def = getMapPinDefinition(key);
        return {
          key,
          glyph: def.webGlyph || '🔧',
          color: def.color,
          label: t(`mapPins.${key}`, null, def.label),
        };
      });
  }, [shops, t]);

  if (!typeRows.length && !showYou) return null;

  return (
    <View style={[styles.wrap, style]} pointerEvents="box-none">
      <Pressable
        onPress={() => setExpanded((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={t('serviceCenters.pinLegendTitle', null, 'Map legend')}
        style={({ pressed }) => [styles.toggle, pressed && styles.togglePressed]}
      >
        <MaterialCommunityIcons name="information-outline" size={16} color="#0f172a" />
        <Text style={styles.toggleText}>
          {t('serviceCenters.pinLegendTitle', null, 'Map legend')}
        </Text>
        <MaterialCommunityIcons
          name={expanded ? 'chevron-down' : 'chevron-up'}
          size={16}
          color="#64748b"
        />
      </Pressable>
      {expanded ? (
        <View style={styles.body}>
          {showYou ? (
            <View style={styles.row}>
              <View style={[styles.swatch, styles.youSwatch]}>
                <Text style={styles.swatchGlyph}>🔧</Text>
              </View>
              <Text style={styles.rowLabel}>
                {t('serviceCenters.pinYou', null, 'You (your service center)')}
              </Text>
            </View>
          ) : null}
          {typeRows.map((row) => (
            <View key={row.key} style={styles.row}>
              <View style={[styles.swatch, { backgroundColor: row.color }]}>
                <Text style={styles.swatchGlyph}>{row.glyph}</Text>
              </View>
              <Text style={styles.rowLabel} numberOfLines={1}>
                {row.label}
              </Text>
            </View>
          ))}
          <Text style={styles.hint}>
            {t(
              'serviceCenters.pinLegendHint',
              null,
              'Pin icon follows the primary business type — not a custom logo.'
            )}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    maxWidth: 220,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(15,23,42,0.12)',
    shadowColor: '#0f172a',
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
    overflow: 'hidden',
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  togglePressed: {
    backgroundColor: 'rgba(15,23,42,0.04)',
  },
  toggleText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: '#0f172a',
  },
  body: {
    paddingHorizontal: 10,
    paddingBottom: 10,
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(15,23,42,0.08)',
    paddingTop: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  swatch: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#fff',
  },
  youSwatch: {
    backgroundColor: '#0F4C81',
    borderColor: '#F59E0B',
    borderWidth: 2.5,
  },
  swatchGlyph: {
    fontSize: 11,
    lineHeight: 13,
  },
  rowLabel: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  hint: {
    marginTop: 2,
    fontSize: 10,
    lineHeight: 13,
    color: '#64748b',
  },
});
