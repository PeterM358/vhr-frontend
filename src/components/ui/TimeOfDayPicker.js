/**
 * Tap a time chip → modal slot list (every 30 min). No typing "09:00".
 * Works on web + native.
 */
import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../constants/colors';
import { useTranslation } from '../../i18n';

function buildSlots(stepMinutes = 30) {
  const out = [];
  for (let m = 0; m < 24 * 60; m += stepMinutes) {
    const h = Math.floor(m / 60);
    const min = m % 60;
    out.push(`${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`);
  }
  return out;
}

const DEFAULT_SLOTS = buildSlots(30);

export default function TimeOfDayPicker({
  value = '',
  onChange,
  disabled = false,
  placeholder = '09:00',
  style,
  accessibilityLabel,
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const display = String(value || '').trim() || placeholder;
  const hasValue = Boolean(String(value || '').trim());

  const slots = useMemo(() => {
    const list = [...DEFAULT_SLOTS];
    const v = String(value || '').trim();
    if (v && !list.includes(v)) list.unshift(v);
    return list;
  }, [value]);

  const openPicker = () => {
    if (disabled) return;
    setOpen(true);
  };

  const pick = (slot) => {
    onChange?.(slot);
    setOpen(false);
  };

  return (
    <>
      <Pressable
        onPress={openPicker}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel || display}
        style={({ pressed }) => [
          styles.trigger,
          !hasValue && styles.triggerPlaceholder,
          disabled && styles.triggerDisabled,
          pressed && !disabled && styles.triggerPressed,
          style,
        ]}
      >
        <MaterialCommunityIcons
          name="clock-outline"
          size={16}
          color={hasValue ? COLORS.PRIMARY : COLORS.TEXT_MUTED}
        />
        <Text style={[styles.triggerText, !hasValue && styles.triggerTextPlaceholder]}>
          {display}
        </Text>
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable
            style={[styles.sheet, { paddingBottom: Math.max(16, insets.bottom + 8) }]}
            onPress={(e) => e.stopPropagation?.()}
          >
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>
                {t('partnerOnboarding.pickTime', null, 'Pick a time')}
              </Text>
              <Pressable onPress={() => setOpen(false)} hitSlop={8}>
                <MaterialCommunityIcons name="close" size={22} color={COLORS.TEXT_MUTED} />
              </Pressable>
            </View>
            <ScrollView
              style={styles.slotScroll}
              contentContainerStyle={styles.slotGrid}
              keyboardShouldPersistTaps="handled"
            >
              {slots.map((slot) => {
                const active = String(value || '').trim() === slot;
                return (
                  <Pressable
                    key={slot}
                    onPress={() => pick(slot)}
                    style={[styles.slotChip, active && styles.slotChipActive]}
                  >
                    <Text style={[styles.slotText, active && styles.slotTextActive]}>{slot}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    minWidth: 88,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.14)',
    backgroundColor: '#fff',
  },
  triggerPlaceholder: {
    borderColor: 'rgba(15,23,42,0.1)',
  },
  triggerDisabled: {
    opacity: 0.45,
  },
  triggerPressed: {
    backgroundColor: 'rgba(15,76,129,0.06)',
    borderColor: COLORS.PRIMARY,
  },
  triggerText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.TEXT_DARK,
    fontVariant: ['tabular-nums'],
  },
  triggerTextPlaceholder: {
    color: COLORS.TEXT_MUTED,
    fontWeight: '600',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '70%',
    backgroundColor: '#fff',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 14,
    paddingHorizontal: 14,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.TEXT_DARK,
  },
  slotScroll: {
    maxHeight: 360,
  },
  slotGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingBottom: 8,
  },
  slotChip: {
    minWidth: 72,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.12)',
    backgroundColor: '#f8fafc',
    alignItems: 'center',
  },
  slotChipActive: {
    backgroundColor: COLORS.PRIMARY,
    borderColor: COLORS.PRIMARY,
  },
  slotText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.TEXT_DARK,
    fontVariant: ['tabular-nums'],
  },
  slotTextActive: {
    color: '#fff',
  },
});
