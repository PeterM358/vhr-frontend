import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';

import {
  addDaysIso,
  clampRange,
  dayOverlapsSpan,
  defaultStatusColor,
  spanDurationDays,
  weekdayLabelsShort,
  weeksInMonth,
} from '../../utils/occupancyCalendar';

const ON_CARD = '#0F172A';
const ON_CARD_MUTED = '#475569';

/**
 * Base occupancy month board (shared shell) — week rows (Mon–Sun), not one long day strip.
 * @see vhr/docs/unified-occupancy-board-vision.md
 *
 * Gestures (reliable on web + native):
 * - Tap empty → select start; second tap same row → create range
 * - Selection bar tap → create
 * - Long-press bar → move mode; tap empty day on same row → reschedule (keep duration)
 * - Long-press empty → extend selection / start create range
 */
export default function OccupancyMonthBoard({
  month,
  rows = [],
  labelWidth = 72,
  rowHeight = 36,
  canEdit = false,
  /** @deprecated Kept for callers; week grid fits width — no horizontal scroll. */
  dayWidth: _dayWidth,
  /** @deprecated Week grid shows the full month; scroll-to-today no longer applies. */
  scrollToToday: _scrollToToday,
  weekStartsOn = 1,
  locale = 'en',
  statusColor = defaultStatusColor,
  rowColLabel = 'Row',
  moveHint,
  createHint,
  onOpenSpan,
  onCreateRange,
  onRescheduleSpan,
  emptyHint,
}) {
  const weeks = useMemo(() => weeksInMonth(month, weekStartsOn), [month, weekStartsOn]);
  const weekdayLabels = useMemo(
    () => weekdayLabelsShort(locale, weekStartsOn),
    [locale, weekStartsOn],
  );
  const [selection, setSelection] = useState(null);
  const [moving, setMoving] = useState(null);

  const clearModes = useCallback(() => {
    setSelection(null);
    setMoving(null);
  }, []);

  const createFromSelection = useCallback(() => {
    if (!selection?.rowId || !selection?.start || !onCreateRange) return;
    onCreateRange({
      rowId: selection.rowId,
      start: selection.start,
      end: selection.end && selection.end !== selection.start ? selection.end : undefined,
    });
    clearModes();
  }, [clearModes, onCreateRange, selection]);

  const onEmptyPress = useCallback(
    (row, dayIso) => {
      if (!canEdit || !dayIso) return;

      if (moving && String(moving.rowId) === String(row.id) && onRescheduleSpan) {
        const duration = Math.max(1, moving.durationDays || 1);
        const start = dayIso;
        const end = duration > 1 ? addDaysIso(start, duration - 1) : undefined;
        onRescheduleSpan({
          rowId: row.id,
          span: moving.span,
          start,
          end,
        });
        clearModes();
        return;
      }

      if (
        selection &&
        String(selection.rowId) === String(row.id) &&
        selection.start &&
        dayIso !== selection.start
      ) {
        const range = clampRange(selection.start, dayIso);
        setSelection(null);
        onCreateRange?.({
          rowId: row.id,
          start: range.start,
          end: range.end === range.start ? undefined : range.end,
        });
        return;
      }

      setMoving(null);
      setSelection({ rowId: row.id, start: dayIso, end: dayIso });
    },
    [canEdit, clearModes, moving, onCreateRange, onRescheduleSpan, selection],
  );

  if (!rows.length) {
    return (
      <View style={styles.emptyWrap}>
        <Text style={styles.emptyText}>{emptyHint || 'No rows'}</Text>
      </View>
    );
  }

  const renderDayCell = (row, cell) => {
    const { day, iso: dayIso } = cell;
    const spans = (row.spans || []).filter((s) => dayOverlapsSpan(dayIso, s));
    const selected =
      selection &&
      !moving &&
      String(selection.rowId) === String(row.id) &&
      dayIso >= selection.start &&
      dayIso <= (selection.end || selection.start);
    const dropTarget = moving && String(moving.rowId) === String(row.id) && !spans.length;

    if (spans.length) {
      const primary = spans[0];
      const activeMove =
        moving &&
        String(moving.span?.id || moving.span?.work_order_id) ===
          String(primary.id || primary.work_order_id);
      return (
        <Pressable
          key={`${row.id}-${day}`}
          onPress={() => {
            if (moving) return;
            onOpenSpan?.(primary, row);
          }}
          onLongPress={() => {
            if (!canEdit || !onRescheduleSpan) return;
            setSelection(null);
            setMoving({
              rowId: row.id,
              span: primary,
              durationDays: spanDurationDays(primary),
            });
          }}
          delayLongPress={250}
          style={[
            styles.dayCell,
            styles.busyCell,
            { minHeight: rowHeight, backgroundColor: statusColor(primary.status) },
            activeMove && styles.activeMoveCell,
          ]}
        >
          <Text style={styles.busyDayNum}>{day}</Text>
        </Pressable>
      );
    }

    return (
      <Pressable
        key={`${row.id}-${day}`}
        onPress={() => onEmptyPress(row, dayIso)}
        style={[
          styles.dayCell,
          styles.emptyCell,
          { minHeight: rowHeight },
          selected && styles.selectedCell,
          dropTarget && styles.dropCell,
        ]}
      >
        <Text style={styles.emptyDayNum}>{day}</Text>
      </Pressable>
    );
  };

  return (
    <View>
      {moving ? (
        <Pressable onPress={clearModes} style={styles.moveBar}>
          <Text style={styles.moveText}>
            {moveHint ||
              'Move mode: tap an empty day on the same row to drop. Tap here to cancel.'}
          </Text>
        </Pressable>
      ) : null}
      {selection?.start && !moving ? (
        <Pressable onPress={createFromSelection} style={styles.selectionBar}>
          <Text style={styles.selectionText}>
            {createHint || 'Selected'} {selection.start}
            {selection.end && selection.end !== selection.start ? ` → ${selection.end}` : ''}
            {' — '}
            tap to create
          </Text>
        </Pressable>
      ) : null}

      <View style={styles.headerRow}>
        <View style={[styles.labelCell, { width: labelWidth, minHeight: 28 }]}>
          <Text style={styles.headerText}>{rowColLabel}</Text>
        </View>
        {weekdayLabels.map((label, i) => (
          <View key={`wd-${i}`} style={styles.dayCell}>
            <Text style={styles.dayHeader}>{label}</Text>
          </View>
        ))}
      </View>

      {weeks.map((week, weekIndex) => {
        const first = week.find((c) => c.day != null);
        const last = [...week].reverse().find((c) => c.day != null);
        const weekHint =
          first && last
            ? first.day === last.day
              ? String(first.day)
              : `${first.day}–${last.day}`
            : '';
        return (
          <View key={`week-${weekIndex}`} style={styles.weekBlock}>
            <View style={styles.weekBand}>
              <Text style={styles.weekBandText}>{weekHint}</Text>
            </View>
            {rows.map((row) => (
              <View key={`${row.id}-w${weekIndex}`} style={[styles.row, { minHeight: rowHeight }]}>
                <View style={[styles.labelCell, { width: labelWidth }]}>
                  <Text style={styles.rowLabel} numberOfLines={2}>
                    {row.label}
                  </Text>
                  {row.subtitle && weekIndex === 0 ? (
                    <Text style={styles.rowSub} numberOfLines={1}>
                      {row.subtitle}
                    </Text>
                  ) : null}
                </View>
                {week.map((cell, cellIndex) => {
                  // Stable key without Math.random (pad cells)
                  if (cell.day == null) {
                    return (
                      <View
                        key={`${row.id}-w${weekIndex}-p${cellIndex}`}
                        style={[styles.dayCell, styles.padCell, { minHeight: rowHeight }]}
                      />
                    );
                  }
                  return renderDayCell(row, cell);
                })}
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  emptyWrap: { padding: 12 },
  emptyText: { color: ON_CARD_MUTED },
  selectionBar: {
    marginBottom: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: '#DBEAFE',
  },
  selectionText: { color: ON_CARD, fontSize: 12 },
  moveBar: {
    marginBottom: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: '#FEF3C7',
  },
  moveText: { color: ON_CARD, fontSize: 12 },
  headerRow: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#CBD5E1',
    backgroundColor: '#F1F5F9',
  },
  weekBlock: {
    marginBottom: 6,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#CBD5E1',
  },
  weekBand: {
    paddingVertical: 3,
    paddingHorizontal: 8,
    backgroundColor: '#E2E8F0',
  },
  weekBandText: {
    fontSize: 10,
    fontWeight: '700',
    color: ON_CARD_MUTED,
  },
  row: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
  },
  labelCell: {
    paddingHorizontal: 4,
    paddingVertical: 4,
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  headerText: { fontSize: 11, fontWeight: '700', color: ON_CARD_MUTED },
  rowLabel: { fontSize: 10, fontWeight: '600', color: ON_CARD },
  rowSub: { fontSize: 9, color: ON_CARD_MUTED },
  dayCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: '#E2E8F0',
  },
  dayHeader: { fontSize: 10, color: ON_CARD_MUTED, fontWeight: '700' },
  emptyCell: { backgroundColor: '#FFFFFF' },
  padCell: { backgroundColor: '#F1F5F9' },
  selectedCell: { backgroundColor: '#DBEAFE' },
  dropCell: { backgroundColor: '#FDE68A' },
  busyCell: { opacity: 0.95 },
  activeMoveCell: { borderWidth: 2, borderColor: '#F59E0B' },
  emptyDayNum: { color: ON_CARD_MUTED, fontSize: 11, fontWeight: '600' },
  busyDayNum: { color: '#fff', fontSize: 11, fontWeight: '700' },
});
