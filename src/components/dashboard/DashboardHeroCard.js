import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import DashboardCard from './DashboardCard';

export default function DashboardHeroCard({ title, subtitle, contextLine, onDismiss, dismissAccessibilityLabel }) {
  return (
    <DashboardCard style={styles.card}>
      <View style={styles.titleRow}>
        <Text style={styles.title}>{title}</Text>
        {typeof onDismiss === 'function' ? (
          <Pressable
            onPress={onDismiss}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={dismissAccessibilityLabel || 'Dismiss'}
            style={({ pressed }) => [styles.dismissBtn, pressed && styles.dismissPressed]}
          >
            <MaterialCommunityIcons name="close" size={18} color="rgba(255,255,255,0.72)" />
          </Pressable>
        ) : null}
      </View>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      {contextLine ? <Text style={styles.context}>{contextLine}</Text> : null}
    </DashboardCard>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 16,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 6,
  },
  title: {
    flex: 1,
    fontSize: 24,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: -0.3,
  },
  dismissBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  dismissPressed: {
    opacity: 0.75,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 21,
    color: 'rgba(255,255,255,0.78)',
    maxWidth: 520,
  },
  context: {
    marginTop: 10,
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.55)',
    letterSpacing: 0.2,
    textTransform: 'uppercase',
  },
});
