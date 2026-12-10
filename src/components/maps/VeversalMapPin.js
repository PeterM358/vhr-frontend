// Native (default) map pin marker body for react-native-maps.

import React from 'react';
import { View, Text, StyleSheet, Platform, PixelRatio } from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';

import { resolveShopMapPin } from '../../utils/resolveShopMapPin';

/** Base pin diameter (logical). Android custom Marker bitmaps often render ~¼ size. */
export const PIN_SIZE = 38;
/**
 * Extra scale for Android map marker snapshots (density-aware, capped).
 * Keep moderate — oversized emoji/views on Xiaomi became unreadable skewed blobs.
 */
export const ANDROID_MAP_PIN_SCALE = Math.min(Math.max(PixelRatio.get(), 1.75), 2.5);
const ICON_SIZE = 18;
const BADGE_INSET = 2;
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
  const iconSize = Math.round(ICON_SIZE * densityScale * scale);
  const badgeSize = Math.max(12, Math.round(14 * densityScale));
  const statusSize = Math.max(8, Math.round(10 * densityScale));
  const labelH = isMyShop ? Math.round(20 * densityScale) : 0;
  const chipGap = isMyShop ? Math.round(4 * densityScale) : 0;
  // Keep badges inside the bitmap bounds — Android Marker snapshots clip overflow into weird triangles.
  const wrapWidth = Math.max(
    diameter + badgeSize,
    isMyShop ? Math.round(88 * densityScale) : diameter + badgeSize
  );
  const wrapHeight = diameter + badgeSize / 2 + chipGap + labelH;

  let statusColor = null;
  if (openNow === true) statusColor = '#22c55e';
  else if (openNow === false) statusColor = '#94a3b8';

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
        <View style={[styles.youChip, { marginBottom: chipGap }]}>
          <Text
            style={[styles.youChipText, { fontSize: Math.round(11 * densityScale) }]}
            numberOfLines={1}
          >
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
          Platform.OS !== 'android' && styles.pinShadow,
          selected && !isMyShop && styles.pinSelected,
          isMyShop && styles.pinMyShop,
          isMyShop && Platform.OS !== 'android' && styles.pinMyShopShadow,
        ]}
      >
        {/* Vector icons on Android too — emoji glyphs snapshot as skewed blobs on Maps. */}
        <MaterialCommunityIcons name={pin.icon} size={iconSize} color="#fff" />
      </View>
      {verified ? (
        <View
          style={[
            styles.badge,
            styles.verifiedBadge,
            {
              width: badgeSize,
              height: badgeSize,
              borderRadius: badgeSize / 2,
              right: BADGE_INSET,
              top: isMyShop ? labelH + chipGap : BADGE_INSET,
            },
          ]}
        >
          <MaterialCommunityIcons
            name="check-decagram"
            size={Math.max(10, badgeSize - 4)}
            color="#fff"
          />
        </View>
      ) : null}
      {statusColor ? (
        <View
          style={[
            styles.badge,
            styles.statusDot,
            {
              width: statusSize,
              height: statusSize,
              borderRadius: statusSize / 2,
              backgroundColor: statusColor,
              left: BADGE_INSET,
              bottom: BADGE_INSET,
              top: undefined,
            },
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
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
  youChip: {
    backgroundColor: '#F59E0B',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    maxWidth: 120,
  },
  youChipText: {
    color: '#0f172a',
    fontWeight: '800',
    letterSpacing: 0.1,
  },
  pin: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#fff',
  },
  pinShadow: {
    shadowColor: '#0f172a',
    shadowOpacity: 0.28,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  pinSelected: {
    borderColor: '#c4b5fd',
    borderWidth: 3,
  },
  pinMyShop: {
    borderColor: '#F59E0B',
    borderWidth: 3,
  },
  pinMyShopShadow: {
    shadowColor: '#F59E0B',
    shadowOpacity: 0.55,
    shadowRadius: 8,
  },
  badge: {
    position: 'absolute',
  },
  verifiedBadge: {
    backgroundColor: '#0F4C81',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#fff',
  },
  statusDot: {
    borderWidth: 1.5,
    borderColor: '#fff',
  },
});
