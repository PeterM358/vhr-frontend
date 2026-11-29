/**
 * Shared month-occupancy calendar math (base shell).
 * Domain adapters (fleet WorkOrder, shop Repair) stay outside this file.
 * @see vhr/docs/unified-occupancy-board-vision.md
 */

export function currentMonthIso(date = new Date()) {
  const d = date instanceof Date ? date : new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function shiftMonth(monthIso, delta) {
  const [y, m] = String(monthIso).split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function daysInMonth(monthIso) {
  const [y, m] = String(monthIso).split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return Array.from({ length: last }, (_, i) => i + 1);
}

/**
 * Month days grouped into calendar weeks (Mon-first by default, EU/BG).
 * Each cell: `{ day: 1..31|null, iso: 'YYYY-MM-DD'|null }` — null = padding outside month.
 * @param {string} monthIso YYYY-MM
 * @param {0|1} weekStartsOn 0 = Sunday, 1 = Monday
 * @returns {Array<Array<{ day: number|null, iso: string|null }>>}
 */
export function weeksInMonth(monthIso, weekStartsOn = 1) {
  const [y, m] = String(monthIso).split('-').map(Number);
  if (!y || !m) return [];
  const last = new Date(y, m, 0).getDate();
  const firstDow = new Date(y, m - 1, 1).getDay(); // 0=Sun … 6=Sat
  const padStart =
    weekStartsOn === 0 ? firstDow : firstDow === 0 ? 6 : firstDow - 1;

  const cells = [];
  for (let i = 0; i < padStart; i += 1) {
    cells.push({ day: null, iso: null });
  }
  for (let d = 1; d <= last; d += 1) {
    cells.push({ day: d, iso: isoDay(monthIso, d) });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ day: null, iso: null });
  }

  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}

/** Short weekday labels for a week row (length 7), starting at weekStartsOn. */
export function weekdayLabelsShort(locale = 'en', weekStartsOn = 1) {
  // 2024-01-01 was Monday — use a fixed week for stable labels.
  const monday = new Date(2024, 0, 1, 12, 0, 0, 0);
  const start = new Date(monday);
  if (weekStartsOn === 0) start.setDate(monday.getDate() - 1);
  const tag = String(locale || 'en').toLowerCase().startsWith('bg') ? 'bg-BG' : 'en-GB';
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d.toLocaleDateString(tag, { weekday: 'short' });
  });
}

export function isoDay(monthIso, day) {
  const [y, m] = String(monthIso).split('-');
  return `${y}-${m}-${String(day).padStart(2, '0')}`;
}

export function dayOverlapsSpan(dayIso, span) {
  const start = span?.start || span?.scheduled_date;
  const end = span?.end || span?.scheduled_end_date || start;
  if (!start) return false;
  return dayIso >= start && dayIso <= (end || start);
}

export function spanDurationDays(span) {
  const start = span?.start || span?.scheduled_date;
  const end = span?.end || span?.scheduled_end_date || start;
  if (!start) return 1;
  const a = new Date(`${start}T12:00:00`);
  const b = new Date(`${(end || start)}T12:00:00`);
  const diff = Math.round((b - a) / 86400000);
  return Math.max(1, diff + 1);
}

/** Shift YYYY-MM-DD by delta days (calendar). */
export function addDaysIso(iso, deltaDays) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + Number(deltaDays || 0));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function clampRange(startIso, endIso) {
  if (!startIso) return { start: endIso, end: endIso };
  if (!endIso) return { start: startIso, end: startIso };
  if (startIso <= endIso) return { start: startIso, end: endIso };
  return { start: endIso, end: startIso };
}

export function defaultStatusColor(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'done' || s === 'completed' || s === 'ready') return '#94A3B8';
  // Repair uses `ongoing`; WorkOrder / board spans may use `in_progress`.
  if (s === 'in_progress' || s === 'in-progress' || s === 'ongoing') return '#0EA5E9';
  if (s === 'assigned' || s === 'confirmed') return '#6366F1';
  return '#F59E0B';
}
