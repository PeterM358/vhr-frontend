/**
 * Surface overdue / due-soon vehicle reminders for the client home dashboard.
 */

const PRIORITY = {
  overdue: 0,
  due_soon: 1,
};

const LEGAL_TYPES = new Set(['insurance', 'technical_inspection', 'road_tax', 'vignette']);

/**
 * @param {Array<object>} vehicles
 * @returns {Array<{ vehicleId: number, plate: string, title: string, reminderType: string, uiStatus: string, label: string }>}
 */
export function collectReminderAttention(vehicles = []) {
  const rows = [];
  for (const vehicle of vehicles) {
    const vehicleId = Number(vehicle?.id);
    if (!Number.isFinite(vehicleId)) continue;
    const plate =
      String(vehicle.license_plate || vehicle.plate || '').trim() ||
      [vehicle.make_name || vehicle.make, vehicle.model_name || vehicle.model]
        .filter(Boolean)
        .join(' ')
        .trim() ||
      `#${vehicleId}`;
    const reminders = Array.isArray(vehicle.reminders) ? vehicle.reminders : [];
    for (const reminder of reminders) {
      const uiStatus = String(reminder?.ui_status || '').toLowerCase();
      if (uiStatus !== 'overdue' && uiStatus !== 'due_soon') continue;
      const reminderType = String(reminder?.reminder_type || '').toLowerCase();
      rows.push({
        vehicleId,
        plate,
        title:
          String(reminder?.title || reminder?.reminder_type_label || reminderType || '').trim() ||
          reminderType,
        reminderType,
        uiStatus,
        label: String(reminder?.ui_status_label || uiStatus).trim(),
        isLegal: LEGAL_TYPES.has(reminderType),
      });
    }
  }

  rows.sort((a, b) => {
    const pa = PRIORITY[a.uiStatus] ?? 9;
    const pb = PRIORITY[b.uiStatus] ?? 9;
    if (pa !== pb) return pa - pb;
    if (a.isLegal !== b.isLegal) return a.isLegal ? -1 : 1;
    return String(a.plate).localeCompare(String(b.plate));
  });

  return rows;
}
