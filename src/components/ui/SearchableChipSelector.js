import React, { useMemo, useState } from 'react';
import { View, StyleSheet, Pressable } from 'react-native';
import { Text, TextInput, Button } from 'react-native-paper';
import { COLORS } from '../../constants/colors';
import { useTranslation } from '../../i18n';

/**
 * Searchable multi-select chip list with select-all / clear.
 */
export default function SearchableChipSelector({
  items = [],
  selectedIds = [],
  onChangeSelectedIds,
  searchPlaceholder,
  emptyHint,
  showSelectAll = true,
  allMode = false,
  allModeLabel,
  onToggleAllMode,
  allModeHint,
  allowCustomAdd = false,
  customLabels = [],
  onChangeCustomLabels,
  customAddLabel,
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const resolvedSearchPlaceholder =
    searchPlaceholder ?? t('chipSelector.searchPlaceholder', null, 'Search…');
  const resolvedEmptyHint = emptyHint ?? t('chipSelector.noMatches', null, 'No matches.');
  const resolvedAllModeLabel = allModeLabel ?? t('chipSelector.all', null, 'All');
  const resolvedCustomAddLabel =
    customAddLabel ?? t('chipSelector.addCustom', null, 'Add');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const label = String(item.label || '').toLowerCase();
      const meta = String(item.meta || '').toLowerCase();
      return label.includes(q) || meta.includes(q);
    });
  }, [items, query]);

  const toggleId = (id) => {
    const n = Number(id);
    if (allMode && onToggleAllMode) onToggleAllMode(false);
    onChangeSelectedIds(
      selectedIds.includes(n) ? selectedIds.filter((x) => x !== n) : [...selectedIds, n]
    );
  };

  const selectAllFiltered = () => {
    if (onToggleAllMode) onToggleAllMode(false);
    const merged = new Set(selectedIds.map(Number));
    filtered.forEach((item) => merged.add(Number(item.id)));
    onChangeSelectedIds(Array.from(merged));
  };

  const clearAll = () => {
    if (onToggleAllMode) onToggleAllMode(false);
    onChangeSelectedIds([]);
  };

  const selectAllItems = () => {
    if (onToggleAllMode) onToggleAllMode(false);
    onChangeSelectedIds(items.map((item) => Number(item.id)));
  };

  const normalizedCustom = Array.isArray(customLabels)
    ? customLabels.map((x) => String(x || '').trim()).filter(Boolean)
    : [];

  const addCustomFromQuery = () => {
    if (!allowCustomAdd || typeof onChangeCustomLabels !== 'function') return;
    const label = query.trim();
    if (!label) return;
    const existsCatalog = items.some(
      (item) => String(item.label || '').trim().toLowerCase() === label.toLowerCase(),
    );
    if (existsCatalog) {
      const match = items.find(
        (item) => String(item.label || '').trim().toLowerCase() === label.toLowerCase(),
      );
      if (match) toggleId(match.id);
      setQuery('');
      return;
    }
    if (normalizedCustom.some((x) => x.toLowerCase() === label.toLowerCase())) {
      setQuery('');
      return;
    }
    onChangeCustomLabels([...normalizedCustom, label]);
    setQuery('');
  };

  const removeCustomLabel = (label) => {
    if (typeof onChangeCustomLabels !== 'function') return;
    onChangeCustomLabels(normalizedCustom.filter((x) => x !== label));
  };

  return (
    <View style={styles.wrap}>
      {onToggleAllMode ? (
        <Pressable
          onPress={() => onToggleAllMode(!allMode)}
          style={[styles.allModeChip, allMode && styles.allModeChipSelected]}
        >
          <Text style={[styles.allModeText, allMode && styles.allModeTextSelected]}>{resolvedAllModeLabel}</Text>
        </Pressable>
      ) : null}
      {allModeHint && allMode ? (
        <Text style={styles.allModeHint}>{allModeHint}</Text>
      ) : null}

      {!allMode ? (
        <>
          <TextInput
            mode="outlined"
            dense
            placeholder={resolvedSearchPlaceholder}
            value={query}
            onChangeText={setQuery}
            style={styles.search}
            left={<TextInput.Icon icon="magnify" />}
          />

          {showSelectAll ? (
            <View style={styles.actionRow}>
              <Button compact mode="text" onPress={selectAllItems} disabled={!items.length}>
                {t('chipSelector.selectAll', null, 'Select all')}
              </Button>
              <Button compact mode="text" onPress={selectAllFiltered} disabled={!filtered.length}>
                {t('chipSelector.selectShown', null, 'Select shown')}
              </Button>
              <Button compact mode="text" onPress={clearAll} disabled={!selectedIds.length}>
                {t('chipSelector.clear', null, 'Clear')}
              </Button>
            </View>
          ) : null}

          <Text style={styles.countHint}>
            {t('chipSelector.selectedCount', { count: selectedIds.length }, `${selectedIds.length} selected`)}
            {query.trim()
              ? ` · ${t('chipSelector.shownCount', { count: filtered.length }, `${filtered.length} shown`)}`
              : ''}
          </Text>

          <View style={styles.chipWrap}>
            {filtered.map((item) => {
              const selected = selectedIds.includes(Number(item.id));
              return (
                <Pressable
                  key={item.id}
                  onPress={() => toggleId(item.id)}
                  style={[styles.chip, selected && styles.chipSelected]}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                    {item.prefix ? `${item.prefix} ` : ''}
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {!filtered.length ? <Text style={styles.emptyHint}>{resolvedEmptyHint}</Text> : null}

          {allowCustomAdd ? (
            <View style={styles.customRow}>
              <Button
                compact
                mode="outlined"
                onPress={addCustomFromQuery}
                disabled={!query.trim()}
              >
                {resolvedCustomAddLabel}
              </Button>
              <Text style={styles.customHint}>
                {t(
                  'chipSelector.customHint',
                  null,
                  'Type a name above, then add it if it is not in the list.',
                )}
              </Text>
            </View>
          ) : null}

          {normalizedCustom.length ? (
            <View style={styles.chipWrap}>
              {normalizedCustom.map((label) => (
                <Pressable
                  key={`custom-${label}`}
                  onPress={() => removeCustomLabel(label)}
                  style={[styles.chip, styles.customChip]}
                >
                  <Text style={styles.chipText}>{label} ×</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 4,
  },
  search: {
    backgroundColor: '#fff',
    marginBottom: 4,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    marginBottom: 2,
  },
  countHint: {
    fontSize: 12,
    color: COLORS.TEXT_MUTED,
    marginBottom: 8,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: 'rgba(226,237,255,0.65)',
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.08)',
  },
  chipSelected: {
    backgroundColor: COLORS.PRIMARY,
    borderColor: COLORS.PRIMARY,
  },
  chipText: {
    fontSize: 13,
    color: '#0f172a',
    fontWeight: '500',
  },
  chipTextSelected: {
    color: '#fff',
  },
  emptyHint: {
    fontSize: 13,
    color: COLORS.TEXT_MUTED,
    fontStyle: 'italic',
    marginTop: 4,
  },
  customRow: {
    marginTop: 8,
    gap: 4,
  },
  customHint: {
    fontSize: 12,
    color: COLORS.TEXT_MUTED,
    lineHeight: 16,
  },
  customChip: {
    backgroundColor: 'rgba(34,197,94,0.18)',
    borderColor: 'rgba(34,197,94,0.45)',
  },
  allModeChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(226,237,255,0.65)',
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.12)',
    marginBottom: 8,
  },
  allModeChipSelected: {
    backgroundColor: COLORS.PRIMARY,
    borderColor: COLORS.PRIMARY,
  },
  allModeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0f172a',
  },
  allModeTextSelected: {
    color: '#fff',
  },
  allModeHint: {
    fontSize: 12,
    color: COLORS.TEXT_MUTED,
    marginBottom: 8,
    lineHeight: 18,
  },
});
