// Native (default) map pin marker body for react-native-maps.

import React from 'react';
import { View, Text, StyleSheet, Platform, PixelRatio } from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';

import { resolveShopMapPin } from '../../utils/resolveShopMapPin';

/** Base pin diameter (logical). Android custom Marker bitmaps often render ~¼ size. */
export const PIN_SIZE = 38;
/** Extra scale for Android map marker snapshots (density-aware, capped). */
export const ANDROID_MAP_PIN_SCALE = Math.min(Math.max(PixelRatio.get(), 2), 3.5);
const ICON_SIZE = 18;
const BADGE_PAD_X = 8;
const BADGE_PAD_TOP = 4;
const YOU_SCALE = 1.38;

/**
 * @param {object} props
 * @param {object} props.shop
 * @param {boolean} [props.selected]
 * @param {number} [props.size]
 * @param {string} [props.youLabel]
 * @param {import('react-native').ViewProps['onLayout']} [props.onLayout]
 */
export default function VeversalMapPin({
  shop,
  selected = false,
  size = PIN_SIZE,
  youLabel = 'You',
  onLayout,
}) {
  const pin = resolveShopMapPin(shop);
  const verified = Boolean(shop?.is_verified);
  const openNow = shop?.is_open_now;
  const isMyShop = Boolean(shop?.isMyShop);
  const densityScale = Platform.OS === 'android' ? ANDROID_MAP_PIN_SCALE : 1;
  const baseSize = size * densityScale;
  const scale = isMyShop ? YOU_SCALE : selected ? 1.12 : 1;
  const diameter = baseSize * scale;
  const iconSize = ICON_SIZE * densityScale * scale;
  const labelH = isMyShop ? 20 : 0;
  const wrapWidth = Math.max(diameter + BADGE_PAD_X, isMyShop ? 88 : diameter + BADGE_PAD_X);
  const wrapHeight = diameter + BADGE_PAD_TOP + 8 + labelH;

  let statusColor = null;
  if (openNow === true) statusColor = '#22c55e';
  else if (openNow === false) statusColor = '#94a3b8';

  const useAndroidGlyph = Platform.OS === 'android';

  return (
    <View
      collapsable={false}
      onLayout={onLayout}
      style={[
        styles.wrap,
        {
          width: wrapWidth,
          height: wrapHeight,
          minWidth: wrapWidth,
          minHeight: wrapHeight,
        },
      ]}
    >
      {isMyShop ? (
        <View style={styles.youChip}>
          <Text style={styles.youChipText} numberOfLines={1}>
            {youLabel}
          </Text>
        </View>
      ) : null}
      <View
        style={[
          styles.pin,
          {
            width: diameter,
            height: diameter,
            borderRadius: diameter / 2,
            backgroundColor: pin.color,
          },
          selected && !isMyShop && styles.pinSelected,
          isMyShop && styles.pinMyShop,
        ]}
      >
        {useAndroidGlyph ? (
          <Text style={[styles.glyph, { fontSize: iconSize }]}>{pin.webGlyph}</Text>
        ) : (
          <MaterialCommunityIcons name={pin.icon} size={iconSize} color="#fff" />
        )}
      </View>
      {verified ? (
        <View style={[styles.badge, styles.verifiedBadge, { right: selected || isMyShop ? 0 : 2 }]}>
          {useAndroidGlyph ? (
            <Text style={styles.badgeGlyph}>✓</Text>
          ) : (
            <MaterialCommunityIcons name="check-decagram" size={12} color="#fff" />
          )}
        </View>
      ) : null}
      {statusColor ? (
        <View
          style={[
            styles.badge,
            styles.statusDot,
            { backgroundColor: statusColor, left: selected || isMyShop ? 0 : 2 },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    overflow: 'visible',
    backgroundColor: 'transparent',
  },
  youChip: {
    marginBottom: 4,
    backgroundColor: '#F59E0B',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    maxWidth: 120,
  },
  youChipText: {
    color: '#0f172a',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
  pin: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#fff',
    shadowColor: '#0f172a',
    shadowOpacity: 0.28,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
  },
  glyph: {
    color: '#fff',
    textAlign: 'center',
    includeFontPadding: false,
    lineHeight: 20,
  },
  badgeGlyph: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 12,
    includeFontPadding: false,
  },
  pinSelected: {
    borderColor: '#c4b5fd',
    borderWidth: 3,
  },
  pinMyShop: {
    borderColor: '#F59E0B',
    borderWidth: 3,
    shadowColor: '#F59E0B',
    shadowOpacity: 0.55,
    shadowRadius: 8,
    elevation: 10,
  },
  badge: {
    position: 'absolute',
    top: 0,
  },
  verifiedBadge: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#0F4C81',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#fff',
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#fff',
    bottom: 2,
    top: undefined,
  },
});
