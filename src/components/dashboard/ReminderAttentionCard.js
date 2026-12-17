import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import DashboardCard from './DashboardCard';
import { COLORS } from '../../constants/colors';
import { useTranslation } from '../../i18n';

const MAX_ROWS = 4;

export default function ReminderAttentionCard({ items = [], onPressItem, onPressAll }) {
  const { t } = useTranslation();
  if (!items.length) return null;

  const visible = items.slice(0, MAX_ROWS);
  const extra = items.length - visible.length;

  return (
    <DashboardCard style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.iconWrap}>
          <MaterialCommunityIcons name="bell-alert-outline" size={18} color="#FCA5A5" />
        </View>
        <View style={styles.headerText}>
          <Text style={styles.title}>{t('dashboard.reminderAttention.title')}</Text>
          <Text style={styles.subtitle}>{t('dashboard.reminderAttention.subtitle')}</Text>
        </View>
      </View>

      <View style={styles.list}>
        {visible.map((row) => (
          <Pressable
            key={`${row.vehicleId}-${row.reminderType}-${row.uiStatus}`}
            onPress={() => onPressItem?.(row)}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            accessibilityRole="button"
          >
            <View style={styles.rowText}>
              <Text style={styles.rowPlate} numberOfLines={1}>
                {row.plate}
              </Text>
              <Text style={styles.rowDetail} numberOfLines={1}>
                {row.title} · {row.label}
              </Text>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={20} color="rgba(255,255,255,0.45)" />
          </Pressable>
        ))}
      </View>

      {extra > 0 || typeof onPressAll === 'function' ? (
        <Pressable
          onPress={onPressAll}
          style={({ pressed }) => [styles.footerBtn, pressed && styles.rowPressed]}
          accessibilityRole="button"
        >
          <Text style={styles.footerText}>
            {extra > 0
              ? t('dashboard.reminderAttention.viewMore', { count: extra })
              : t('dashboard.reminderAttention.openVehicles')}
          </Text>
        </Pressable>
      ) : null}
    </DashboardCard>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 14,
    borderColor: 'rgba(248,113,113,0.35)',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 12,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(220,38,38,0.18)',
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 2,
  },
  subtitle: {
    color: 'rgba(255,255,255,0.68)',
    fontSize: 12,
    lineHeight: 16,
  },
  list: {
    gap: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: COLORS.BORDER_SOFT,
  },
  rowPressed: {
    opacity: 0.88,
  },
  rowText: {
    flex: 1,
    minWidth: 0,
  },
  rowPlate: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '700',
  },
  rowDetail: {
    marginTop: 2,
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12,
  },
  footerBtn: {
    marginTop: 10,
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  footerText: {
    color: COLORS.ACCENT,
    fontSize: 13,
    fontWeight: '600',
  },
});
