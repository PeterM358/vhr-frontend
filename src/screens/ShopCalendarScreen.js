/**
 * Shop week calendar — plates on scheduled jobs; move proposes reschedule to owner.
 */

import React, { useCallback, useMemo, useState, useEffect, useRef, useContext } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Badge, Button, Modal, Portal, Text, TextInput } from 'react-native-paper';
import PartnerAppHeader from '../components/partner/PartnerAppHeader';
import {
  declineDirectRepairRequest,
  dismissRepairFromScheduleQueue,
  proposeRepairSchedule,
  shopConfirmVehicleArrival,
} from '../api/repairs';
import ScreenBackground, {
  WEB_CONTENT_MAX_WIDTH_WIDE,
} from '../components/ScreenBackground';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { COLORS } from '../constants/colors';
import {
  SCHEDULE_DAY_OFFSETS,
  SCHEDULE_TIME_SLOTS,
  addCalendarDays,
  applyDayOffset,
  applyTimeSlotToDate,
  dayOffsetFromAnchor,
  dayOffsetFromToday,
  dayStart,
  ensurePickupAfterBring,
  formatCustomDateInput,
  formatSchedulePreview,
  isWeb,
  mergeDateWithTime,
  parseDdMmYyyy,
} from '../utils/scheduleSlotPicker';
import { cacheUnscheduledCount } from '../utils/shopCalendarBadge';
import { fetchShopCalendarCached, invalidateShopCalendarCache } from '../utils/shopCalendarCache';
import { navigateToShopDashboard } from '../navigation/drawerNavigation';
import { navigateToRepairDetail } from '../navigation/webNavigation';
import { normalizeReturnToRoute } from '../utils/partnerNavChrome';
import {
  buildDailyLoadMap,
  dayLoadUsesLaborCapacity,
  getDayLoadRow,
  getLaborLoadLevel,
} from '../utils/shopDayLoad';
import { formatDurationMinutes } from '../utils/laborDuration';
import {
  assignShopBayNumbers,
  getBayAccent,
  getCalendarJobKind,
  getJobDayBounds,
  getOccupancyRoleForDay,
  isPendingAppointmentRequest,
  isPendingReschedule,
} from '../utils/shopCalendarJob';
import {
  applyDateKeepingTime,
  buildShopBayOccupancyRows,
} from '../utils/shopOccupancyBoard';
import OccupancyMonthBoard from '../components/calendar/OccupancyMonthBoard';
import {
  currentMonthIso,
  shiftMonth,
} from '../utils/occupancyCalendar';
import { WebSocketContext } from '../context/WebSocketManager';
import { STORAGE_KEYS } from '../constants/storageKeys';
import { useTranslation } from '../i18n';
import {
  translateRepairTypeLabel,
  translateVehicleTypeLabel,
} from '../utils/translateShopTypeLabels';
import { isCalendarNotification } from '../utils/shopNotificationRouting';
import { normalizeNotification } from '../utils/normalizeNotification';
import {
  canAutoOpenFocusedRepair,
  findCalendarJobById,
  sameCalendarDay,
  scheduleModalStatusKey,
} from '../utils/shopCalendarScheduleModal';

const CALENDAR_DAY_COUNT = 14;
/** Backup poll; realtime accepts refresh via WS calendar notifications. */
const CALENDAR_POLL_MS = 30_000;

function localeTag(locale) {
  const key = String(locale || '').trim().toLowerCase();
  if (!key) return undefined;
  if (key === 'bg') return 'bg-BG';
  if (key === 'en') return 'en-GB';
  return key;
}

function formatDayLabel(date, locale) {
  return date.toLocaleDateString(localeTag(locale), { weekday: 'short', day: 'numeric', month: 'short' });
}

function formatTimeRange(startIso, endIso, locale, t) {
  if (!startIso) return t('partnerDashboard.calendar.noTimeSet');
  const start = new Date(startIso);
  if (Number.isNaN(start.getTime())) return t('partnerDashboard.calendar.noTimeSet');
  const end = endIso ? new Date(endIso) : null;
  const timeLocale = localeTag(locale);
  const t1 = start.toLocaleTimeString(timeLocale, { hour: '2-digit', minute: '2-digit' });
  if (!end || Number.isNaN(end.getTime())) return t1;
  const t2 = end.toLocaleTimeString(timeLocale, { hour: '2-digit', minute: '2-digit' });
  return `${t1} – ${t2}`;
}

function localizedLaborLoadChipHint(row, t) {
  if (!dayLoadUsesLaborCapacity(row)) return null;
  const booked = row.bookedLaborMinutes || 0;
  const remaining = row.remainingLaborMinutes;
  if (booked <= 0 && remaining != null) {
    return t('partnerDashboard.calendar.load.free', {
      duration: formatDurationMinutes(remaining),
    });
  }
  if (remaining != null) {
    return t('partnerDashboard.calendar.load.left', {
      booked: formatDurationMinutes(booked),
      remaining: formatDurationMinutes(remaining),
    });
  }
  if (booked > 0) return formatDurationMinutes(booked);
  return null;
}

function jobKindLabel(kind, t) {
  return t(`partnerDashboard.calendar.jobKinds.${kind}`, null, kind);
}

function startOfWeek(date) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function monthStartFromIso(monthIso) {
  const [y, m] = String(monthIso).split('-').map(Number);
  return new Date(y, m - 1, 1, 0, 0, 0, 0);
}

function monthEndExclusiveFromIso(monthIso) {
  const [y, m] = String(monthIso).split('-').map(Number);
  return new Date(y, m, 1, 0, 0, 0, 0);
}

function toApiIso(date) {
  return date.toISOString();
}

function timeSlotFromDate(d) {
  if (!d || Number.isNaN(d.getTime())) return '09:00';
  return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
}

function defaultPickupFromBring(bring, durationMs = 2 * 60 * 60 * 1000) {
  if (!bring || Number.isNaN(bring.getTime())) {
    return applyDayOffset(new Date(), 1, new Date());
  }
  return ensurePickupAfterBring(bring, new Date(bring.getTime() + durationMs));
}

function dayStartLocal(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function isVisitDayOrLater(startIso) {
  if (!startIso) return false;
  const start = new Date(startIso);
  if (Number.isNaN(start.getTime())) return false;
  return dayStartLocal(start).getTime() <= dayStartLocal(new Date()).getTime();
}

function DayLaborSummary({ loadRow, t }) {
  if (!dayLoadUsesLaborCapacity(loadRow)) return null;
  const booked = loadRow.bookedLaborMinutes || 0;
  const available = loadRow.availableLaborMinutes || 0;
  if (available <= 0) {
    return <Text style={styles.closedDay}>{t('partnerDashboard.calendar.closed')}</Text>;
  }
  const pct = Math.min(100, Math.round((booked / available) * 100));
  const level = getLaborLoadLevel(booked, available);
  const hint =
    localizedLaborLoadChipHint(loadRow, t) ||
    `${formatDurationMinutes(booked)} / ${formatDurationMinutes(available)}`;
  return (
    <View style={styles.laborBarWrap}>
      <View style={styles.laborBarTrack}>
        <View
          style={[
            styles.laborBarFill,
            { width: `${pct}%` },
            level === 'busy' && styles.laborBarBusy,
            level === 'full' && styles.laborBarFull,
          ]}
        />
      </View>
      <Text
        style={[
          styles.laborBarLabel,
          level === 'busy' && styles.laborBarLabelBusy,
          level === 'full' && styles.laborBarLabelFull,
        ]}
      >
        {hint}
      </Text>
    </View>
  );
}

function groupByDay(items, rangeStart, dayCount = CALENDAR_DAY_COUNT) {
  const buckets = Array.from({ length: dayCount }, (_, i) => ({
    date: addCalendarDays(rangeStart, i),
    items: [],
  }));
  const rangeStartDay = dayStart(rangeStart);
  const rangeEndDay = dayStart(addCalendarDays(rangeStart, dayCount - 1));
  (items || []).forEach((item) => {
    const bounds = getJobDayBounds(item);
    if (!bounds) return;
    const { startDay, endDay } = bounds;
    // Skip jobs that cannot intersect the visible range.
    if (endDay < rangeStartDay || startDay > rangeEndDay) return;
    buckets.forEach((bucket) => {
      const bucketDay = dayStart(bucket.date);
      if (bucketDay >= startDay && bucketDay <= endDay) {
        bucket.items.push(item);
      }
    });
  });
    buckets.forEach((bucket) => {
      bucket.items.sort((a, b) => {
        const aBounds = getJobDayBounds(a);
        const bBounds = getJobDayBounds(b);
        const aStart = aBounds ? new Date(aBounds.startIso).getTime() : 0;
        const bStart = bBounds ? new Date(bBounds.startIso).getTime() : 0;
        return aStart - bStart;
      });
    });
    return buckets;
}

function BayChip({ bayNumber, t }) {
  if (!bayNumber) return null;
  const accent = getBayAccent(bayNumber);
  return (
    <View style={[styles.bayChip, { backgroundColor: accent.bg, borderColor: accent.border }]}>
      <Text style={[styles.bayChipText, { color: accent.text }]}>
        {t('partnerDashboard.calendar.occupancy.bay', { n: bayNumber })}
      </Text>
    </View>
  );
}

function CompactJobCard({
  item,
  onOpen,
  primaryLabel,
  onPrimary,
  secondaryLabel,
  onSecondary,
  loadingPrimary,
  loadingSecondary,
  secondaryDestructive,
  statusHint,
  occupancyRole = null,
  bayNumber = null,
  dense = false,
  highlighted = false,
  t,
  locale,
}) {
  const kind = getCalendarJobKind(item);
  const pending = isPendingReschedule(item);
  const vehicle = [item.vehicle_make, item.vehicle_model].filter(Boolean).join(' ') || t('partnerDashboard.calendar.vehicleFallback');
  const plate = item.vehicle_license_plate;
  const timeStart = item.display_start || item.scheduled_start || item.client_preferred_start;
  const timeEnd = item.display_end || item.scheduled_end || item.client_preferred_end;
  const isRequest = kind === 'client_request';
  const isStay = occupancyRole === 'stay';
  const isReadyDay = occupancyRole === 'ready';
  const isBringDay = occupancyRole === 'bring';
  const isMultiDay = isStay || isReadyDay || isBringDay;
  const showBay = Boolean(bayNumber) && isMultiDay;
  const bayAccent = showBay ? getBayAccent(bayNumber) : null;

  const repairTypeLabel =
    translateRepairTypeLabel(
      {
        repair_type_name: item.repair_type_name,
        slug: item.repair_type_slug,
        name_bg: item.repair_type_name_bg,
        name_en: item.repair_type_name_en,
      },
      t,
      { locale }
    ) || item.repair_type_name;
  const vehicleTypeLabel = item.vehicle_type_name
    ? translateVehicleTypeLabel(
        { name: item.vehicle_type_name, vehicle_type_name: item.vehicle_type_name },
        t
      ) || item.vehicle_type_name
    : '';

  // Middle days: compact identity row (bay + plate), not a full duplicate card.
  if (isStay) {
    const plateLabel = plate || vehicle;
    const serviceShort = repairTypeLabel;
    return (
      <Pressable
        onPress={() => onOpen?.(item)}
        style={({ pressed }) => [
          styles.stayRow,
          bayAccent && {
            borderLeftColor: bayAccent.border,
            backgroundColor: bayAccent.bg,
          },
          pressed && { opacity: 0.92 },
        ]}
      >
        <BayChip bayNumber={bayNumber} t={t} />
        <Text style={styles.stayRowText} numberOfLines={1}>
          {plateLabel}
          {serviceShort ? ` · ${serviceShort}` : ''}
        </Text>
      </Pressable>
    );
  }

  let timeLabel;
  if (kind === 'needs_date') {
    timeLabel = t('partnerDashboard.calendar.pickTime');
  } else if (isReadyDay) {
    timeLabel = formatTimeRange(timeEnd || timeStart, null, locale, t);
  } else if (isBringDay) {
    timeLabel = formatTimeRange(timeStart, null, locale, t);
  } else {
    timeLabel = formatTimeRange(timeStart, timeEnd, locale, t);
  }

  let badgeKind = kind;
  let badgeLabel = jobKindLabel(kind, t);
  if (isRequest) {
    badgeKind = 'client_request';
    badgeLabel = jobKindLabel('client_request', t);
  } else if (isReadyDay) {
    badgeKind = 'ready';
    badgeLabel = t('partnerDashboard.calendar.occupancy.pickup');
  } else if (pending) {
    badgeKind = 'pending_confirm';
    badgeLabel = jobKindLabel('pending_confirm', t);
  } else if (isBringDay) {
    badgeKind = 'booked';
    badgeLabel = t('partnerDashboard.calendar.occupancy.comeIn');
  }

  // Bay chip is the shared multi-day identity; drop the old prose hint when present.
  const occupancyHint =
    isMultiDay && !showBay
      ? t('partnerDashboard.calendar.occupancy.multiDayHint')
      : null;

  const badge = (
    <View
      style={[
        styles.kindPill,
        badgeKind === 'client_request' && styles.kindPillRequest,
        badgeKind === 'ready' && styles.kindPillReady,
        badgeKind === 'pending_confirm' && styles.kindPillPending,
        badgeKind === 'booked' && styles.kindPillBooked,
      ]}
    >
      <Text
        style={[
          styles.kindPillText,
          badgeKind === 'client_request' && styles.kindPillTextRequest,
          badgeKind === 'ready' && styles.kindPillTextReady,
          badgeKind === 'pending_confirm' && styles.kindPillTextPending,
        ]}
      >
        {badgeLabel}
      </Text>
    </View>
  );

  const metaLine = !isReadyDay
    ? [
        repairTypeLabel || t('partnerDashboard.calendar.repairTypeMissing'),
        vehicleTypeLabel || t('partnerDashboard.calendar.vehicleTypeMissing'),
      ]
        .filter(Boolean)
        .join(' · ')
    : null;

  const actionChip = (label, onPress, { loading, destructive, primary } = {}) => (
    <Pressable
      key={label}
      onPress={() => onPress?.(item)}
      disabled={loading}
      style={({ pressed }) => [
        styles.actionChip,
        primary && styles.actionChipPrimary,
        destructive && styles.actionChipDestructive,
        pressed && { opacity: 0.85 },
        loading && { opacity: 0.55 },
      ]}
      hitSlop={6}
    >
      {loading ? (
        <ActivityIndicator size="small" color={primary ? '#fff' : COLORS.PRIMARY} />
      ) : (
        <Text
          style={[
            styles.actionChipText,
            primary && styles.actionChipTextPrimary,
            destructive && styles.actionChipTextDestructive,
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );

  const actions =
    primaryLabel || secondaryLabel ? (
      <View style={[styles.compactActions, dense && styles.compactActionsInline]}>
        {primaryLabel
          ? actionChip(primaryLabel, onPrimary, { loading: loadingPrimary, primary: true })
          : null}
        {secondaryLabel
          ? actionChip(secondaryLabel, onSecondary, {
              loading: loadingSecondary,
              destructive: secondaryDestructive,
            })
          : null}
      </View>
    ) : null;

  // Wide web: one dense row — identity left, badge + actions right.
  if (dense) {
    return (
      <View
        style={[
          styles.compactCard,
          styles.compactCardDense,
          styles.compactCardRow,
          isRequest && styles.compactCardRequest,
          highlighted && styles.compactCardHighlighted,
          bayAccent && {
            borderLeftWidth: 3,
            borderLeftColor: bayAccent.border,
          },
          !bayAccent && pending && styles.compactCardPending,
        ]}
      >
        <Pressable
          onPress={() => onOpen?.(item)}
          style={({ pressed }) => [styles.compactIdentity, pressed && { opacity: 0.92 }]}
        >
          <View style={styles.compactHeaderLeft}>
            {showBay ? <BayChip bayNumber={bayNumber} t={t} /> : null}
            <Text
              style={[
                styles.compactTime,
                isRequest && styles.compactTimeRequest,
                pending && !showBay && styles.compactTimePending,
              ]}
            >
              {timeLabel}
            </Text>
            {badge}
          </View>
          <Text style={styles.compactVehicle} numberOfLines={1}>
            {plate ? `${plate} · ${vehicle}` : vehicle}
            {metaLine ? ` · ${metaLine}` : ''}
          </Text>
          {occupancyHint || statusHint ? (
            <Text style={styles.compactHint} numberOfLines={1}>
              {statusHint || occupancyHint}
            </Text>
          ) : null}
        </Pressable>
        {actions}
      </View>
    );
  }

  // Mobile / narrow: stacked identity, compact chip actions (not full-width Paper buttons).
  return (
    <View
      style={[
        styles.compactCard,
        isRequest && styles.compactCardRequest,
        highlighted && styles.compactCardHighlighted,
        bayAccent && {
          borderLeftWidth: 3,
          borderLeftColor: bayAccent.border,
        },
        !bayAccent && pending && styles.compactCardPending,
      ]}
    >
      <Pressable onPress={() => onOpen?.(item)} style={({ pressed }) => [pressed && { opacity: 0.92 }]}>
        <View style={styles.compactHeader}>
          <View style={styles.compactHeaderLeft}>
            {showBay ? <BayChip bayNumber={bayNumber} t={t} /> : null}
            <Text
              style={[
                styles.compactTime,
                isRequest && styles.compactTimeRequest,
                pending && !showBay && styles.compactTimePending,
              ]}
            >
              {timeLabel}
            </Text>
          </View>
          {badge}
        </View>
        <Text style={styles.compactVehicle} numberOfLines={1}>
          {plate ? `${plate} · ${vehicle}` : vehicle}
        </Text>
        {metaLine ? (
          <Text style={styles.compactService} numberOfLines={1}>
            {metaLine}
          </Text>
        ) : null}
        {occupancyHint ? <Text style={styles.compactHint}>{occupancyHint}</Text> : null}
        {statusHint ? <Text style={styles.compactHint}>{statusHint}</Text> : null}
      </Pressable>
      {actions}
    </View>
  );
}

function QueueJobRow({ item, onSchedule, onDismiss, dismissing, highlighted, t, locale }) {
  return (
    <CompactJobCard
      item={item}
      primaryLabel={t('partnerDashboard.calendar.schedule')}
      onPrimary={onSchedule}
      secondaryLabel={t('partnerDashboard.calendar.notNow')}
      onSecondary={onDismiss}
      loadingSecondary={dismissing}
      secondaryDestructive={false}
      highlighted={highlighted}
      t={t}
      locale={locale}
    />
  );
}

function DayJobCard({
  item,
  dayDate,
  onOpen,
  onReschedule,
  onConfirmArrival,
  onDecline,
  confirming,
  declining,
  bayNumber = null,
  dense = false,
  highlighted = false,
  t,
  locale,
}) {
  const kind = getCalendarJobKind(item);
  const pending = isPendingReschedule(item);
  const occupancyRole = getOccupancyRoleForDay(item, dayDate) || 'single';
  const atShop = Boolean(item.vehicle_arrived_at);
  const startIso = item.display_start || item.scheduled_start || item.client_preferred_start;
  const visitDayOrLater = isVisitDayOrLater(startIso);
  const cardDayIsToday =
    Boolean(dayDate) && dayStartLocal(dayDate).getTime() === dayStartLocal(new Date()).getTime();
  // Arrived only on bring/single visit-day card for today (same API as RepairDetail).
  const canConfirmArrival =
    (occupancyRole === 'single' || occupancyRole === 'bring')
    && kind === 'booked'
    && !pending
    && !atShop
    && item.schedule_confirmed !== false
    && Boolean(item.scheduled_start || item.display_start)
    && visitDayOrLater
    && cardDayIsToday;
  const statusHint = atShop
    ? t('partnerDashboard.calendar.vehicleAtCenter')
    : (occupancyRole === 'single' || occupancyRole === 'bring')
      && kind === 'booked'
      && !pending
      && !visitDayOrLater
      ? t('partnerDashboard.calendar.arrivalOnVisitDay')
      : null;

  if (kind === 'client_request') {
    return (
      <CompactJobCard
        item={item}
        occupancyRole={occupancyRole}
        bayNumber={bayNumber}
        dense={dense}
        highlighted={highlighted}
        onOpen={onOpen}
        primaryLabel={t('partnerDashboard.calendar.scheduleVisit')}
        onPrimary={onReschedule}
        secondaryLabel={t('partnerDashboard.calendar.decline')}
        onSecondary={onDecline}
        loadingSecondary={declining === item.id}
        secondaryDestructive
        statusHint={statusHint}
        t={t}
        locale={locale}
      />
    );
  }

  const showActions = occupancyRole !== 'stay';

  return (
    <CompactJobCard
      item={item}
      occupancyRole={occupancyRole}
      bayNumber={bayNumber}
      dense={dense}
      highlighted={highlighted}
      onOpen={onOpen}
      primaryLabel={showActions && canConfirmArrival ? t('partnerDashboard.calendar.arrived') : null}
      onPrimary={showActions && canConfirmArrival ? onConfirmArrival : null}
      loadingPrimary={confirming === item.id}
      secondaryLabel={
        showActions
          ? (pending ? t('partnerDashboard.calendar.reschedule') : t('partnerDashboard.calendar.changeTime'))
          : null
      }
      onSecondary={showActions ? onReschedule : null}
      statusHint={statusHint}
      t={t}
      locale={locale}
    />
  );
}

export default function ShopCalendarScreen() {
  const { t, locale } = useTranslation();
  const navigation = useNavigation();
  const route = useRoute();
  const { width: windowWidth } = useWindowDimensions();
  const { refreshNotifications, setNotifications, notifications } = useContext(WebSocketContext);
  const backLabel = route.params?.backLabel || t('common.home');
  const returnTo = normalizeReturnToRoute(route.params?.returnTo) || 'ShopDashboard';

  const handleBackHome = () => {
    if (returnTo === 'ShopDashboard') {
      navigateToShopDashboard(navigation);
      return;
    }
    navigation.navigate(returnTo);
  };
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  /** Same Expo screen (web + apps): Month occupancy board default; Days/timeline is alternate. */
  const [layoutMode, setLayoutMode] = useState('month');
  const [monthIso, setMonthIso] = useState(() => currentMonthIso());
  const [loading, setLoading] = useState(true);
  const [calendar, setCalendar] = useState({
    scheduled: [],
    unscheduled: [],
    unscheduled_count: 0,
    daily_load: [],
  });
  const [selectedJob, setSelectedJob] = useState(null);
  const [bringDate, setBringDate] = useState(() => applyDayOffset(new Date(), 1, new Date()));
  const [pickupDate, setPickupDate] = useState(() => defaultPickupFromBring(applyDayOffset(new Date(), 1, new Date())));
  const [moveNote, setMoveNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [dismissingId, setDismissingId] = useState(null);
  const [confirmingArrivalId, setConfirmingArrivalId] = useState(null);
  const [bringDayOffset, setBringDayOffset] = useState(1);
  const [bringTimeSlot, setBringTimeSlot] = useState('09:00');
  const [bringCustomDateActive, setBringCustomDateActive] = useState(false);
  const [webBringCustomDateStr, setWebBringCustomDateStr] = useState('');
  const [pickupDayOffset, setPickupDayOffset] = useState(0);
  const [pickupTimeSlot, setPickupTimeSlot] = useState('11:00');
  const [pickupCustomDateActive, setPickupCustomDateActive] = useState(false);
  const [webPickupCustomDateStr, setWebPickupCustomDateStr] = useState('');
  const [androidPickerTarget, setAndroidPickerTarget] = useState(null); // 'bring' | 'pickup'
  const [androidPickerPhase, setAndroidPickerPhase] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [toast, setToast] = useState(null);
  const loadGenerationRef = useRef(0);
  const lastCalendarNotifRef = useRef(null);
  const mountedRef = useRef(true);
  const loadCalendarRef = useRef(null);
  /** repairId → statusKey dismissed for this screen session (Cancel). */
  const sessionDismissedFocusRef = useRef(new Map());
  const consumedDeepLinkRef = useRef(null);
  /** Deep-link repair to open/highlight after calendar rows load. */
  const pendingFocusRepairIdRef = useRef(null);
  const deepLinkOpenedKeyRef = useRef(null);
  const [highlightedRepairId, setHighlightedRepairId] = useState(null);
  const [highlightedDay, setHighlightedDay] = useState(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const pickupDayOffsets = useMemo(
    () => [
      { label: t('partnerDashboard.createOffer.pickupSameDay'), days: 0 },
      { label: t('partnerDashboard.createOffer.pickupPlus1Day'), days: 1 },
      { label: t('partnerDashboard.createOffer.pickupPlus2Days'), days: 2 },
      { label: t('partnerDashboard.createOffer.pickupPlus3Days'), days: 3 },
      { label: t('partnerDashboard.createOffer.pickupPlus1Week'), days: 7 },
    ],
    [t]
  );

  const rangeStart = useMemo(
    () => (layoutMode === 'month' ? monthStartFromIso(monthIso) : weekStart),
    [layoutMode, monthIso, weekStart],
  );
  const rangeEnd = useMemo(
    () =>
      layoutMode === 'month'
        ? monthEndExclusiveFromIso(monthIso)
        : addCalendarDays(weekStart, CALENDAR_DAY_COUNT),
    [layoutMode, monthIso, weekStart],
  );
  const dayBuckets = useMemo(
    () => groupByDay(calendar.scheduled, weekStart, CALENDAR_DAY_COUNT),
    [calendar.scheduled, weekStart]
  );
  const bayByJobId = useMemo(
    () => assignShopBayNumbers(calendar.scheduled),
    [calendar.scheduled]
  );
  const occupancyBoard = useMemo(
    () =>
      buildShopBayOccupancyRows(calendar.scheduled, {
        bayLabel: (n) => t('partnerDashboard.calendar.occupancy.bay', { n }, `Bay ${n}`),
        unassignedLabel: t(
          'partnerDashboard.calendar.occupancy.unassigned',
          null,
          'Unassigned',
        ),
      }),
    [calendar.scheduled, t],
  );
  /** Week grid uses flex columns; dayWidth is unused (kept for OccupancyMonthBoard API). */
  const occupancyDayWidth = 40;
  const occupancyLabelWidth = Platform.OS === 'web' ? 88 : 64;
  const isWideWeb = Platform.OS === 'web' && windowWidth >= 720;
  const dailyLoadMap = useMemo(
    () => buildDailyLoadMap(calendar.daily_load),
    [calendar.daily_load]
  );
  const unscheduledCount = calendar.unscheduled_count ?? calendar.unscheduled?.length ?? 0;

  const loadCalendar = useCallback(async ({ force = false, quiet = false } = {}) => {
    const generation = ++loadGenerationRef.current;
    if (!quiet && mountedRef.current) setLoading(true);
    try {
      const token = await AsyncStorage.getItem('@access_token');
      const data = await fetchShopCalendarCached(token, {
        from: toApiIso(rangeStart),
        to: toApiIso(rangeEnd),
        force,
      });
      if (generation !== loadGenerationRef.current || !mountedRef.current) return;
      const count = data.unscheduled_count ?? (data.unscheduled || []).length;
      setCalendar({
        scheduled: data.scheduled || [],
        unscheduled: data.unscheduled || [],
        unscheduled_count: count,
        daily_load: data.daily_load || [],
      });
      await cacheUnscheduledCount(count);
    } catch (err) {
      if (generation !== loadGenerationRef.current || !mountedRef.current) return;
      console.error('Shop calendar load failed', err);
      // Quiet polls must not block or alert — initial paint already has a spinner path.
      if (!quiet) {
        Alert.alert(t('common.error'), err.message || t('partnerDashboard.calendar.loadError'));
      }
    } finally {
      // Always clear loading for the latest generation. Quiet polls never set loading
      // true, but they can supersede an in-flight initial fetch — skipping clear here
      // left the spinner up until week arrows remounted a non-quiet load.
      if (generation === loadGenerationRef.current && mountedRef.current) {
        setLoading(false);
      }
    }
  }, [rangeStart, rangeEnd, t]);

  loadCalendarRef.current = loadCalendar;

  // Range changes (Days ‹› / Month ‹› / layout toggle) must refetch. Focus effect
  // intentionally uses [] + ref to avoid reload storms; without this effect the UI
  // kept a stale empty payload when navigating toward past ongoing jobs.
  useEffect(() => {
    loadCalendarRef.current?.({ force: true });
  }, [rangeStart, rangeEnd]);

  useFocusEffect(
    useCallback(() => {
      // Stable focus subscription — avoid re-subscribing when loadCalendar identity changes
      // (weekStart/t), which previously stacked force fetches into a request storm.
      loadCalendarRef.current?.({ force: true });
      const pollId = setInterval(() => {
        // Quiet backup poll uses cache TTL (no invalidate) so in-flight requests dedupe.
        loadCalendarRef.current?.({ force: false, quiet: true });
      }, CALENDAR_POLL_MS);
      return () => clearInterval(pollId);
    }, [])
  );

  useEffect(() => {
    if (!Array.isArray(notifications) || notifications.length === 0) return;
    const newest = normalizeNotification(notifications[0]);
    if (!newest?.id || !isCalendarNotification(newest)) return;
    if (lastCalendarNotifRef.current === newest.id) return;
    const prevId = lastCalendarNotifRef.current;
    lastCalendarNotifRef.current = newest.id;
    // Seed on first observation so an existing calendar notif does not race the
    // focus load with a quiet refetch (which previously stuck loading forever).
    if (prevId == null) return;
    // Client accept / schedule updates: refresh immediately (WS path).
    invalidateShopCalendarCache();
    loadCalendarRef.current?.({ force: true, quiet: true });
  }, [notifications]);

  // Deep-link from notifications: land on Days (timeline), jump to the day,
  // then after rows load highlight + open schedule modal for that repair.
  useEffect(() => {
    const focusRepairId = route.params?.focusRepairId;
    const focusDate = route.params?.focusDate;
    const focusLayout = route.params?.focusLayout;
    if (focusRepairId == null && !focusDate && !focusLayout) return;

    const token = `${focusRepairId ?? ''}|${focusDate ?? ''}|${focusLayout ?? ''}`;
    if (consumedDeepLinkRef.current === token) return;
    consumedDeepLinkRef.current = token;

    // Notification / push: always show day list (not month occupancy board).
    if (focusLayout === 'timeline' || focusRepairId != null || focusDate) {
      setLayoutMode('timeline');
    }

    if (focusDate) {
      const parsed = new Date(focusDate);
      if (!Number.isNaN(parsed.getTime())) {
        const next = startOfWeek(parsed);
        setWeekStart((prev) => (sameCalendarDay(prev, next) ? prev : next));
        const y = parsed.getFullYear();
        const m = String(parsed.getMonth() + 1).padStart(2, '0');
        setMonthIso(`${y}-${m}`);
        setHighlightedDay(parsed);
      }
    }

    if (focusRepairId != null) {
      pendingFocusRepairIdRef.current = Number(focusRepairId);
      setHighlightedRepairId(Number(focusRepairId));
    }

    navigation.setParams({
      focusRepairId: undefined,
      focusDate: undefined,
      focusLayout: undefined,
    });
  }, [
    route.params?.focusRepairId,
    route.params?.focusDate,
    route.params?.focusLayout,
    navigation,
  ]);

  const syncBringPickerMeta = (nextBring) => {
    const offset = dayOffsetFromToday(nextBring);
    const matchesQuick = SCHEDULE_DAY_OFFSETS.some((opt) => opt.days === offset);
    setBringDayOffset(matchesQuick ? offset : null);
    setBringCustomDateActive(!matchesQuick);
    setBringTimeSlot(timeSlotFromDate(nextBring));
    setWebBringCustomDateStr(matchesQuick ? '' : formatCustomDateInput(nextBring));
  };

  const syncPickupPickerMeta = (nextPickup, bring) => {
    const offset = dayOffsetFromAnchor(bring, nextPickup);
    const matchesQuick = pickupDayOffsets.some((opt) => opt.days === offset);
    setPickupDayOffset(matchesQuick ? offset : null);
    setPickupCustomDateActive(Boolean(nextPickup) && !matchesQuick);
    setPickupTimeSlot(timeSlotFromDate(nextPickup));
    setWebPickupCustomDateStr(matchesQuick ? '' : formatCustomDateInput(nextPickup));
  };

  const applyBringChange = (nextBring, { preservePickup = true } = {}) => {
    const candidate =
      preservePickup && pickupDate && !Number.isNaN(pickupDate.getTime())
        ? pickupDate
        : defaultPickupFromBring(nextBring);
    const safePickup = ensurePickupAfterBring(nextBring, candidate);
    setBringDate(nextBring);
    syncBringPickerMeta(nextBring);
    setPickupDate(safePickup);
    syncPickupPickerMeta(safePickup, nextBring);
  };

  const applyPickupChange = (nextPickup) => {
    const safePickup = ensurePickupAfterBring(bringDate, nextPickup);
    if (safePickup.getTime() <= bringDate.getTime()) {
      Alert.alert(
        t('partnerDashboard.calendar.invalidDateTitle'),
        t('partnerDashboard.createOffer.pickupAfterBringBody')
      );
      return;
    }
    setPickupDate(safePickup);
    syncPickupPickerMeta(safePickup, bringDate);
  };

  const openMoveModal = (job) => {
    const preferred = job.client_preferred_start || job.display_start;
    const preferredEnd = job.client_preferred_end || job.display_end;
    const baseBring = job.scheduled_start
      ? new Date(job.scheduled_start)
      : preferred
        ? new Date(preferred)
        : applyDayOffset(new Date(), 1, new Date());
    let durationMs = 2 * 60 * 60 * 1000;
    const endSource = job.scheduled_end || preferredEnd;
    if (endSource) {
      const end = new Date(endSource);
      if (!Number.isNaN(end.getTime()) && end.getTime() > baseBring.getTime()) {
        durationMs = end.getTime() - baseBring.getTime();
      }
    }
    const basePickup = endSource
      ? ensurePickupAfterBring(baseBring, new Date(endSource))
      : defaultPickupFromBring(baseBring, durationMs);

    setSelectedJob(job);
    setMoveNote('');
    setAndroidPickerTarget(null);
    setAndroidPickerPhase(null);
    setBringDate(baseBring);
    syncBringPickerMeta(baseBring);
    setPickupDate(basePickup);
    syncPickupPickerMeta(basePickup, baseBring);
  };
  const openMoveModalRef = useRef(openMoveModal);
  openMoveModalRef.current = openMoveModal;

  // Apply pending focusRepairId once calendar rows for the focused range are loaded.
  useEffect(() => {
    const focusId = pendingFocusRepairIdRef.current;
    if (focusId == null || loading) return;

    const job = findCalendarJobById(calendar, focusId);
    if (!job) return;

    pendingFocusRepairIdRef.current = null;
    setHighlightedRepairId(Number(focusId));

    const preferred =
      job.client_preferred_start || job.display_start || job.scheduled_start;
    if (preferred) {
      const parsed = new Date(preferred);
      if (!Number.isNaN(parsed.getTime())) {
        setHighlightedDay(parsed);
      }
    }

    if (
      canAutoOpenFocusedRepair({
        focusRepairId: focusId,
        job,
        sessionDismissedMap: sessionDismissedFocusRef.current,
        alreadyOpenedKey: deepLinkOpenedKeyRef.current,
        allowAutoOpen: true,
      })
    ) {
      deepLinkOpenedKeyRef.current = scheduleModalStatusKey(job);
      openMoveModalRef.current?.(job);
    }

    const clearHighlight = setTimeout(() => {
      setHighlightedRepairId((prev) => (prev === Number(focusId) ? null : prev));
    }, 12000);
    return () => clearTimeout(clearHighlight);
  }, [calendar, loading]);

  const openMoveModalForDay = useCallback(
    (job, startDayIso, endDayIso) => {
      if (!job) return;
      openMoveModal(job);
      const startSrc = job.display_start || job.scheduled_start || job.client_preferred_start;
      const endSrc = job.display_end || job.scheduled_end || job.client_preferred_end || startSrc;
      const nextBring = new Date(applyDateKeepingTime(startSrc, startDayIso));
      const nextPickup = new Date(
        applyDateKeepingTime(endSrc || startSrc, endDayIso || startDayIso),
      );
      applyBringChange(nextBring, { preservePickup: false });
      applyPickupChange(ensurePickupAfterBring(nextBring, nextPickup));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- openMoveModal/apply* are stable enough for this screen
    [],
  );

  const onOccupancyCreateRange = useCallback(
    ({ start, end }) => {
      const queue = calendar.unscheduled || [];
      if (!queue.length) {
        Alert.alert(
          t('partnerDashboard.calendar.occupancy.noQueueTitle', null, 'Nothing to schedule'),
          t(
            'partnerDashboard.calendar.occupancy.noQueueBody',
            null,
            'Add or receive a repair first, then place it on the board from the unscheduled queue.',
          ),
        );
        return;
      }
      if (queue.length === 1) {
        openMoveModalForDay(queue[0], start, end || start);
        return;
      }
      Alert.alert(
        t('partnerDashboard.calendar.occupancy.pickJobTitle', null, 'Schedule a job'),
        t(
          'partnerDashboard.calendar.occupancy.pickJobBody',
          null,
          'Choose a job from the unscheduled list below, then set the visit window.',
        ),
      );
    },
    [calendar.unscheduled, openMoveModalForDay, t],
  );

  const onOccupancyReschedule = useCallback(
    async ({ span, start, end }) => {
      const job = span?.job || (calendar.scheduled || []).find((row) => row.id === span?.id);
      if (!job) return;
      const startSrc = job.display_start || job.scheduled_start || job.client_preferred_start;
      const endSrc = job.display_end || job.scheduled_end || job.client_preferred_end || startSrc;
      const scheduledStart = applyDateKeepingTime(startSrc, start);
      const scheduledEnd = applyDateKeepingTime(endSrc || startSrc, end || start);
      setSaving(true);
      try {
        const token = await AsyncStorage.getItem('@access_token');
        const result = await proposeRepairSchedule(token, job.id, {
          scheduledStart,
          scheduledEnd,
          note: '',
        });
        invalidateShopCalendarCache();
        await loadCalendar({ force: true });
        if (result.mode === 'proposal') {
          Alert.alert(
            t('partnerDashboard.calendar.sentToClientTitle'),
            t('partnerDashboard.calendar.sentToClientBody'),
          );
        } else {
          Alert.alert(
            t('partnerDashboard.calendar.scheduledTitle'),
            t('partnerDashboard.calendar.scheduledBody'),
          );
        }
      } catch (err) {
        Alert.alert(t('common.error'), err.message || t('partnerDashboard.calendar.scheduleError'));
      } finally {
        setSaving(false);
      }
    },
    [calendar.scheduled, loadCalendar, t],
  );

  const closeMoveModal = () => {
    // Session dismiss: Cancel must not re-force the modal for this job status.
    if (selectedJob?.id != null) {
      const statusKey = scheduleModalStatusKey(selectedJob);
      if (statusKey) {
        sessionDismissedFocusRef.current.set(Number(selectedJob.id), statusKey);
      }
    }
    if (route.params?.focusRepairId != null) {
      navigation.setParams({ focusRepairId: undefined });
    }
    setSelectedJob(null);
    setSaving(false);
    setAndroidPickerTarget(null);
    setAndroidPickerPhase(null);
  };

  const pickBringDayOffset = (days) => {
    const next = applyDayOffset(new Date(), days, bringDate);
    applyBringChange(next);
  };

  const pickBringTimeSlot = (slot) => {
    applyBringChange(applyTimeSlotToDate(bringDate, slot));
  };

  const openBringCustomDate = () => {
    setBringCustomDateActive(true);
    setBringDayOffset(null);
    if (isWeb) {
      setWebBringCustomDateStr(formatCustomDateInput(bringDate));
      return;
    }
    if (Platform.OS === 'android') {
      setAndroidPickerTarget('bring');
      setAndroidPickerPhase('date');
    }
  };

  const applyWebBringCustomDate = () => {
    const parsed = parseDdMmYyyy(webBringCustomDateStr);
    if (!parsed) {
      Alert.alert(t('partnerDashboard.calendar.invalidDateTitle'), t('partnerDashboard.calendar.invalidDate'));
      return;
    }
    applyBringChange(mergeDateWithTime(parsed, bringDate));
  };

  const pickPickupDayOffset = (days) => {
    const base = addCalendarDays(dayStart(bringDate), days);
    const next = ensurePickupAfterBring(bringDate, mergeDateWithTime(base, pickupDate));
    applyPickupChange(next);
  };

  const pickPickupTimeSlot = (slot) => {
    applyPickupChange(applyTimeSlotToDate(pickupDate, slot));
  };

  const openPickupCustomDate = () => {
    setPickupCustomDateActive(true);
    setPickupDayOffset(null);
    if (isWeb) {
      setWebPickupCustomDateStr(formatCustomDateInput(pickupDate));
      return;
    }
    if (Platform.OS === 'android') {
      setAndroidPickerTarget('pickup');
      setAndroidPickerPhase('date');
    }
  };

  const applyWebPickupCustomDate = () => {
    const raw = String(webPickupCustomDateStr || '').trim();
    if (!raw) {
      // Re-open existing custom pickup without retyping.
      applyPickupChange(pickupDate);
      return;
    }
    const parsed = parseDdMmYyyy(raw);
    if (!parsed) {
      Alert.alert(t('partnerDashboard.calendar.invalidDateTitle'), t('partnerDashboard.calendar.invalidDate'));
      return;
    }
    applyPickupChange(mergeDateWithTime(parsed, pickupDate));
  };

  const onAndroidPickerChange = (event, picked) => {
    if (event?.type === 'dismissed') {
      setAndroidPickerPhase(null);
      setAndroidPickerTarget(null);
      return;
    }
    if (!picked) {
      setAndroidPickerPhase(null);
      setAndroidPickerTarget(null);
      return;
    }
    const target = androidPickerTarget || 'bring';
    if (androidPickerPhase === 'date') {
      if (target === 'pickup') {
        setPickupDate(mergeDateWithTime(picked, pickupDate));
      } else {
        setBringDate(mergeDateWithTime(picked, bringDate));
      }
      setAndroidPickerPhase('time');
      return;
    }
    if (target === 'pickup') {
      applyPickupChange(mergeDateWithTime(pickupDate, picked));
    } else {
      applyBringChange(mergeDateWithTime(bringDate, picked));
    }
    setAndroidPickerPhase(null);
    setAndroidPickerTarget(null);
  };

  const submitMove = async () => {
    if (!selectedJob) return;
    if (!bringDate || Number.isNaN(bringDate.getTime()) || !pickupDate || Number.isNaN(pickupDate.getTime())) {
      return;
    }
    const safePickup = ensurePickupAfterBring(bringDate, pickupDate);
    if (safePickup.getTime() <= bringDate.getTime()) {
      Alert.alert(
        t('partnerDashboard.calendar.invalidDateTitle'),
        t('partnerDashboard.createOffer.pickupAfterBringBody')
      );
      return;
    }
    setSaving(true);
    try {
      const token = await AsyncStorage.getItem('@access_token');
      const result = await proposeRepairSchedule(token, selectedJob.id, {
        scheduledStart: toApiIso(bringDate),
        scheduledEnd: toApiIso(safePickup),
        note: moveNote,
      });
      closeMoveModal();
      invalidateShopCalendarCache();
      await loadCalendar({ force: true });
      if (result.mode === 'proposal') {
        Alert.alert(
          t('partnerDashboard.calendar.sentToClientTitle'),
          t('partnerDashboard.calendar.sentToClientBody')
        );
      } else {
        Alert.alert(t('partnerDashboard.calendar.scheduledTitle'), t('partnerDashboard.calendar.scheduledBody'));
      }
    } catch (err) {
      Alert.alert(t('common.error'), err.message || t('partnerDashboard.calendar.scheduleError'));
    } finally {
      setSaving(false);
    }
  };

  const confirmArrival = async (job) => {
    setConfirmingArrivalId(job.id);
    try {
      const token = await AsyncStorage.getItem('@access_token');
      await shopConfirmVehicleArrival(token, job.id);
      invalidateShopCalendarCache();
      await loadCalendar({ force: true });
      Alert.alert(
        t('partnerDashboard.calendar.vehicleArrivedTitle'),
        t('partnerDashboard.calendar.vehicleArrivedBody')
      );
    } catch (err) {
      Alert.alert(t('common.error'), err.message || t('partnerDashboard.calendar.arrivalError'));
    } finally {
      setConfirmingArrivalId(null);
    }
  };

  const openRepairDetail = (job) => {
    navigateToRepairDetail(navigation, job.id, {
      returnTo: 'ShopCalendar',
      backLabelKey: 'drawer.partner.calendar',
    });
  };

  const removeRepairFromNotifications = (repairId) => {
    if (typeof setNotifications !== 'function') return;
    setNotifications((prev) => prev.filter((row) => Number(row.repair) !== Number(repairId)));
  };

  const removeJobFromCalendarState = (repairId) => {
    setCalendar((prev) => {
      const scheduled = (prev.scheduled || []).filter((row) => Number(row.id) !== Number(repairId));
      const unscheduled = (prev.unscheduled || []).filter((row) => Number(row.id) !== Number(repairId));
      const removedFromUnscheduled = (prev.unscheduled || []).length !== unscheduled.length;
      return {
        scheduled,
        unscheduled,
        unscheduled_count: removedFromUnscheduled
          ? Math.max(0, (prev.unscheduled_count ?? unscheduled.length) - 1)
          : prev.unscheduled_count ?? unscheduled.length,
      };
    });
  };

  const showToast = (message) => {
    setToast(message);
    setTimeout(() => setToast(null), 3200);
  };

  const closeConfirmDialog = () => setConfirmDialog(null);

  const executeDecline = async (job) => {
    setDismissingId(job.id);
    setConfirmDialog((prev) => (prev ? { ...prev, loading: true } : prev));
    try {
      const token = await AsyncStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
      if (!token) {
        throw new Error(t('partnerDashboard.calendar.notSignedIn'));
      }
      await declineDirectRepairRequest(token, job.id);
      removeJobFromCalendarState(job.id);
      removeRepairFromNotifications(job.id);
      refreshNotifications?.();
      invalidateShopCalendarCache();
      await loadCalendar({ force: true });
      closeConfirmDialog();
      showToast(t('partnerDashboard.calendar.declineToast'));
    } catch (err) {
      closeConfirmDialog();
      showToast(err.message || t('partnerDashboard.calendar.declineError'));
    } finally {
      setDismissingId(null);
    }
  };

  const promptDecline = (job) => {
    setConfirmDialog({
      title: t('partnerDashboard.calendar.declineTitle'),
      message: t('partnerDashboard.calendar.declineMessage'),
      confirmLabel: t('partnerDashboard.calendar.decline'),
      destructive: true,
      loading: false,
      onConfirm: () => executeDecline(job),
    });
  };

  const executeDismiss = async (job) => {
    setDismissingId(job.id);
    setConfirmDialog((prev) => (prev ? { ...prev, loading: true } : prev));
    try {
      const token = await AsyncStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
      if (!token) {
        throw new Error(t('partnerDashboard.calendar.notSignedIn'));
      }
      await dismissRepairFromScheduleQueue(token, job.id);
      removeJobFromCalendarState(job.id);
      invalidateShopCalendarCache();
      await loadCalendar({ force: true });
      closeConfirmDialog();
    } catch (err) {
      closeConfirmDialog();
      showToast(err.message || t('partnerDashboard.calendar.removeError'));
    } finally {
      setDismissingId(null);
    }
  };

  const promptDismiss = (job) => {
    setConfirmDialog({
      title: t('partnerDashboard.calendar.removeTitle'),
      message: t('partnerDashboard.calendar.removeMessage'),
      confirmLabel: t('partnerDashboard.calendar.remove'),
      destructive: false,
      loading: false,
      onConfirm: () => executeDismiss(job),
    });
  };

  const dismissUnscheduled = (job) => {
    if (isPendingAppointmentRequest(job)) {
      promptDecline(job);
      return;
    }
    promptDismiss(job);
  };

  const isReschedule = Boolean(selectedJob?.scheduled_start);
  const modalTitle = isReschedule
    ? t('partnerDashboard.calendar.moveTitle')
    : t('partnerDashboard.calendar.scheduleTitle');

  return (
    <ScreenBackground
      safeArea={false}
      contentMaxWidth={Platform.OS === 'web' ? WEB_CONTENT_MAX_WIDTH_WIDE : undefined}
    >
      <PartnerAppHeader
        title={t('drawer.partner.calendar')}
        backLabel={backLabel}
        onBack={handleBackHome}
        iconOnlyBack
        showCalendar={false}
        loadCalendarBadge={false}
      />

      <View style={styles.weekLabelWrap}>
        <View style={styles.layoutToggle}>
          <Button
            compact
            mode={layoutMode === 'month' ? 'contained' : 'text'}
            textColor={layoutMode === 'month' ? undefined : '#fff'}
            onPress={() => setLayoutMode('month')}
          >
            {t('partnerDashboard.calendar.occupancy.month', null, 'Month')}
          </Button>
          <Button
            compact
            mode={layoutMode === 'timeline' ? 'contained' : 'text'}
            textColor={layoutMode === 'timeline' ? undefined : '#fff'}
            onPress={() => setLayoutMode('timeline')}
          >
            {t('partnerDashboard.calendar.occupancy.timeline', null, 'Days')}
          </Button>
        </View>
        {layoutMode === 'month' ? (
          <>
            <Button
              compact
              mode="text"
              textColor="#fff"
              onPress={() => setMonthIso((m) => shiftMonth(m, -1))}
              accessibilityLabel="Previous month"
            >
              ‹
            </Button>
            <Text style={styles.weekLabel}>{monthIso}</Text>
            <Button
              compact
              mode="text"
              textColor="#fff"
              onPress={() => setMonthIso((m) => shiftMonth(m, 1))}
              accessibilityLabel="Next month"
            >
              ›
            </Button>
            <Button compact mode="text" textColor="#fff" onPress={() => setMonthIso(currentMonthIso())}>
              {t('partnerDashboard.calendar.today')}
            </Button>
          </>
        ) : (
          <>
            <Button
              compact
              mode="text"
              textColor="#fff"
              onPress={() => setWeekStart((w) => addCalendarDays(w, -CALENDAR_DAY_COUNT))}
              accessibilityLabel="Previous period"
            >
              ‹
            </Button>
            <Text style={styles.weekLabel}>
              {formatDayLabel(weekStart, locale)} –{' '}
              {formatDayLabel(addCalendarDays(weekStart, CALENDAR_DAY_COUNT - 1), locale)}
            </Text>
            <Button
              compact
              mode="text"
              textColor="#fff"
              onPress={() => setWeekStart((w) => addCalendarDays(w, CALENDAR_DAY_COUNT))}
              accessibilityLabel="Next period"
            >
              ›
            </Button>
            <Button compact mode="text" textColor="#fff" onPress={() => setWeekStart(startOfWeek(new Date()))}>
              {t('partnerDashboard.calendar.today')}
            </Button>
          </>
        )}
      </View>

      {unscheduledCount > 0 ? (
        <View style={styles.unscheduledBanner} accessibilityRole="text">
          <Text style={styles.unscheduledBannerText}>
            {t('partnerDashboard.calendar.unscheduledBanner', { count: unscheduledCount })}
          </Text>
        </View>
      ) : null}

      {loading ? (
        <ActivityIndicator style={styles.loader} color="#fff" />
      ) : layoutMode === 'month' ? (
        <ScrollView contentContainerStyle={styles.scroll}>
          {unscheduledCount > 0 ? (
            <View style={styles.section}>
              <View style={styles.sectionTitleRow}>
                <Text style={styles.sectionTitle}>{t('partnerDashboard.calendar.noDateYet')}</Text>
                <Badge style={styles.countBadge}>{unscheduledCount}</Badge>
              </View>
              <Text style={styles.sectionHint}>
                {t(
                  'partnerDashboard.calendar.occupancy.monthHint',
                  null,
                  'Tap an empty day to place an unscheduled job; long-press a bar to move it (client confirm if already booked).',
                )}
              </Text>
              {calendar.unscheduled.map((job) => (
                <QueueJobRow
                  key={`u-${job.id}`}
                  item={job}
                  onSchedule={openMoveModal}
                  onDismiss={dismissUnscheduled}
                  dismissing={dismissingId === job.id}
                  highlighted={highlightedRepairId === Number(job.id)}
                  t={t}
                  locale={locale}
                />
              ))}
            </View>
          ) : null}
          <View style={[styles.section, styles.occupancySection]}>
            <OccupancyMonthBoard
              month={monthIso}
              rows={occupancyBoard.rows}
              dayWidth={occupancyDayWidth}
              labelWidth={occupancyLabelWidth}
              rowHeight={Platform.OS === 'web' ? 28 : 40}
              canEdit
              weekStartsOn={1}
              locale={locale}
              rowColLabel={t('partnerDashboard.calendar.occupancy.bayCol', null, 'Bay')}
              createHint={t('partnerDashboard.calendar.occupancy.selected', null, 'Selected')}
              moveHint={t(
                'partnerDashboard.calendar.occupancy.moveHint',
                null,
                'Move mode: tap an empty day on the same bay to drop. Tap this banner to cancel.',
              )}
              emptyHint={t(
                'partnerDashboard.calendar.occupancy.empty',
                null,
                'No repairs in this month yet.',
              )}
              onOpenSpan={(span) => openRepairDetail(span.job || { id: span.id })}
              onRescheduleSpan={onOccupancyReschedule}
              onCreateRange={onOccupancyCreateRange}
            />
            {saving ? <ActivityIndicator style={{ marginTop: 12 }} color="#fff" /> : null}
          </View>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          {unscheduledCount > 0 ? (
            <View style={styles.section}>
              <View style={styles.sectionTitleRow}>
                <Text style={styles.sectionTitle}>{t('partnerDashboard.calendar.noDateYet')}</Text>
                <Badge style={styles.countBadge}>{unscheduledCount}</Badge>
              </View>
              <Text style={styles.sectionHint}>
                {t('partnerDashboard.calendar.noDateYetHint')}
              </Text>
              {calendar.unscheduled.map((job) => (
                <QueueJobRow
                  key={`u-${job.id}`}
                  item={job}
                  onSchedule={openMoveModal}
                  onDismiss={dismissUnscheduled}
                  dismissing={dismissingId === job.id}
                  highlighted={highlightedRepairId === Number(job.id)}
                  t={t}
                  locale={locale}
                />
              ))}
            </View>
          ) : null}

          {dayBuckets.map((bucket) => {
            const loadRow = getDayLoadRow(dailyLoadMap, bucket.date);
            const dayFocused = highlightedDay && sameCalendarDay(bucket.date, highlightedDay);
            return (
            <View
              key={bucket.date.toISOString()}
              style={[styles.section, dayFocused && styles.sectionFocused]}
            >
              <Text style={[styles.sectionTitle, dayFocused && styles.sectionTitleFocused]}>
                {formatDayLabel(bucket.date, locale)}
                {dayFocused ? ` · ${t('partnerDashboard.calendar.focusDayHint')}` : ''}
              </Text>
              <DayLaborSummary loadRow={loadRow} t={t} />
              {bucket.items.length === 0 ? (
                <Text style={styles.emptyDay}>—</Text>
              ) : (
                bucket.items.map((job) => (
                  <DayJobCard
                    key={`${job.id}-${bucket.date.toISOString()}`}
                    item={job}
                    dayDate={bucket.date}
                    bayNumber={bayByJobId.get(job.id) || null}
                    dense={isWideWeb}
                    highlighted={highlightedRepairId === Number(job.id)}
                    onOpen={openRepairDetail}
                    onReschedule={openMoveModal}
                    onConfirmArrival={confirmArrival}
                    onDecline={promptDecline}
                    confirming={confirmingArrivalId}
                    declining={dismissingId}
                    t={t}
                    locale={locale}
                  />
                ))
              )}
            </View>
            );
          })}
        </ScrollView>
      )}

      <Portal>
        <Modal visible={!!selectedJob} onDismiss={closeMoveModal} contentContainerStyle={styles.modal}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={styles.modalTitle}>{modalTitle}</Text>
            {selectedJob ? (
              <Text style={styles.modalSub}>
                {(selectedJob.vehicle_license_plate || t('partnerDashboard.calendar.vehicleFallback')) +
                  ' · ' +
                  (translateRepairTypeLabel(
                    {
                      repair_type_name: selectedJob.repair_type_name,
                      slug: selectedJob.repair_type_slug,
                      name_bg: selectedJob.repair_type_name_bg,
                      name_en: selectedJob.repair_type_name_en,
                    },
                    t,
                    { locale }
                  ) ||
                    selectedJob.repair_type_name ||
                    t('partnerDashboard.calendar.serviceFallback'))}
              </Text>
            ) : null}

            <Text style={styles.modalSectionTitle}>
              {t('partnerDashboard.calendar.comeInSection')}
            </Text>
            <Text style={styles.modalLabel}>{t('partnerDashboard.calendar.dateLabel')}</Text>
            <View style={styles.chipRow}>
              {SCHEDULE_DAY_OFFSETS.map((opt) => (
                <Pressable
                  key={opt.label}
                  onPress={() => pickBringDayOffset(opt.days)}
                  style={[
                    styles.chip,
                    !bringCustomDateActive && bringDayOffset === opt.days && styles.chipSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      !bringCustomDateActive && bringDayOffset === opt.days && styles.chipTextSelected,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
              <Pressable
                onPress={openBringCustomDate}
                style={[styles.chip, bringCustomDateActive && styles.chipSelected]}
              >
                <Text style={[styles.chipText, bringCustomDateActive && styles.chipTextSelected]}>
                  {t('partnerDashboard.calendar.customDate')}
                </Text>
              </Pressable>
            </View>

            {Platform.OS === 'ios' && bringCustomDateActive ? (
              <DateTimePicker
                value={bringDate}
                mode="date"
                display="spinner"
                onChange={(_, d) => {
                  if (d) applyBringChange(mergeDateWithTime(d, bringDate));
                }}
              />
            ) : null}

            {isWeb && bringCustomDateActive ? (
              <View style={styles.webCustomBlock}>
                <TextInput
                  mode="outlined"
                  label={t('partnerDashboard.calendar.customDateLabel')}
                  value={webBringCustomDateStr}
                  onChangeText={setWebBringCustomDateStr}
                  placeholder="12.06.2026"
                  dense
                />
                <Button mode="outlined" compact onPress={applyWebBringCustomDate} style={styles.webApplyBtn}>
                  {t('partnerDashboard.calendar.applyDate')}
                </Button>
              </View>
            ) : null}

            <Text style={styles.modalLabel}>{t('partnerDashboard.calendar.timeLabel')}</Text>
            <View style={styles.chipRow}>
              {SCHEDULE_TIME_SLOTS.map((slot) => (
                <Pressable
                  key={`bring-${slot}`}
                  onPress={() => pickBringTimeSlot(slot)}
                  style={[styles.chip, bringTimeSlot === slot && styles.chipSelected]}
                >
                  <Text style={[styles.chipText, bringTimeSlot === slot && styles.chipTextSelected]}>
                    {slot}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.modalSectionTitle}>
              {t('partnerDashboard.calendar.pickupSection')}
            </Text>
            <Text style={styles.modalLabel}>{t('partnerDashboard.calendar.dateLabel')}</Text>
            <View style={styles.chipRow}>
              {pickupDayOffsets.map((opt) => (
                <Pressable
                  key={opt.label}
                  onPress={() => pickPickupDayOffset(opt.days)}
                  style={[
                    styles.chip,
                    !pickupCustomDateActive && pickupDayOffset === opt.days && styles.chipSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      !pickupCustomDateActive && pickupDayOffset === opt.days && styles.chipTextSelected,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
              <Pressable
                onPress={openPickupCustomDate}
                style={[styles.chip, pickupCustomDateActive && styles.chipSelected]}
              >
                <Text style={[styles.chipText, pickupCustomDateActive && styles.chipTextSelected]}>
                  {t('partnerDashboard.calendar.customDate')}
                </Text>
              </Pressable>
            </View>

            {Platform.OS === 'ios' && pickupCustomDateActive ? (
              <DateTimePicker
                value={pickupDate}
                mode="date"
                display="spinner"
                onChange={(_, d) => {
                  if (d) applyPickupChange(mergeDateWithTime(d, pickupDate));
                }}
              />
            ) : null}

            {isWeb && pickupCustomDateActive ? (
              <View style={styles.webCustomBlock}>
                <TextInput
                  mode="outlined"
                  label={t('partnerDashboard.calendar.customDateLabel')}
                  value={webPickupCustomDateStr}
                  onChangeText={setWebPickupCustomDateStr}
                  placeholder="12.06.2026"
                  dense
                />
                <Button mode="outlined" compact onPress={applyWebPickupCustomDate} style={styles.webApplyBtn}>
                  {t('partnerDashboard.calendar.applyDate')}
                </Button>
              </View>
            ) : null}

            {Platform.OS === 'android' && androidPickerPhase ? (
              <DateTimePicker
                value={androidPickerTarget === 'pickup' ? pickupDate : bringDate}
                mode={androidPickerPhase}
                onChange={onAndroidPickerChange}
              />
            ) : null}

            <Text style={styles.modalLabel}>{t('partnerDashboard.calendar.timeLabel')}</Text>
            <View style={styles.chipRow}>
              {SCHEDULE_TIME_SLOTS.map((slot) => (
                <Pressable
                  key={`pickup-${slot}`}
                  onPress={() => pickPickupTimeSlot(slot)}
                  style={[styles.chip, pickupTimeSlot === slot && styles.chipSelected]}
                >
                  <Text style={[styles.chipText, pickupTimeSlot === slot && styles.chipTextSelected]}>
                    {slot}
                  </Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              mode="outlined"
              label={t('partnerDashboard.calendar.noteLabel')}
              value={moveNote}
              onChangeText={setMoveNote}
              style={styles.noteInput}
            />

            <Text style={styles.modalPreview}>
              {t('partnerDashboard.calendar.comeInPreview', {
                datetime: formatSchedulePreview(bringDate),
              })}
            </Text>
            <Text style={styles.modalPreviewSecondary}>
              {t('partnerDashboard.calendar.pickupPreview', {
                datetime: formatSchedulePreview(pickupDate),
              })}
            </Text>

            <View style={styles.modalActions}>
              <Button mode="text" onPress={closeMoveModal} disabled={saving}>
                {t('common.cancel')}
              </Button>
              <Button mode="contained" onPress={submitMove} loading={saving} disabled={saving}>
                {isReschedule ? t('partnerDashboard.calendar.sendToClient') : t('partnerDashboard.calendar.schedule')}
              </Button>
            </View>
          </ScrollView>
        </Modal>
      </Portal>

      <ConfirmDialog
        visible={Boolean(confirmDialog)}
        title={confirmDialog?.title}
        message={confirmDialog?.message}
        confirmLabel={confirmDialog?.confirmLabel}
        destructive={confirmDialog?.destructive}
        loading={confirmDialog?.loading}
        onConfirm={confirmDialog?.onConfirm}
        onCancel={closeConfirmDialog}
      />

      {toast ? (
        <View style={styles.toastWrap} pointerEvents="none">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  weekLabelWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  layoutToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginRight: 8,
  },
  weekLabel: { color: '#fff', fontSize: 15, fontWeight: '600', flex: 1, textAlign: 'center', minWidth: 96 },
  occupancySection: {
    paddingBottom: 24,
  },
  unscheduledBanner: {
    marginHorizontal: 12,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(220, 38, 38, 0.18)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(252, 165, 165, 0.45)',
  },
  unscheduledBannerText: {
    color: '#FEE2E2',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  loader: { marginTop: 24 },
  scroll: { paddingHorizontal: 12, paddingBottom: 24 },
  section: { marginBottom: 16 },
  sectionFocused: {
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingTop: 8,
    marginHorizontal: 4,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(125, 211, 252, 0.55)',
  },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  sectionTitle: { color: '#fff', fontSize: 16, fontWeight: '700' },
  sectionTitleFocused: { color: '#7dd3fc' },
  countBadge: { backgroundColor: '#DC2626' },
  sectionHint: { color: 'rgba(255,255,255,0.75)', fontSize: 12, marginBottom: 8 },
  emptyDay: { color: 'rgba(255,255,255,0.35)', fontSize: 12, marginBottom: 4, marginLeft: 4 },
  closedDay: { color: 'rgba(255,255,255,0.45)', fontSize: 11, marginBottom: 6, marginLeft: 4 },
  laborBarWrap: { marginBottom: 8, marginLeft: 4, marginRight: 8 },
  laborBarTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.2)',
    overflow: 'hidden',
    marginBottom: 4,
  },
  laborBarFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: 'rgba(63,169,245,0.9)',
  },
  laborBarBusy: { backgroundColor: '#f59e0b' },
  laborBarFull: { backgroundColor: '#ef4444' },
  laborBarLabel: { color: 'rgba(255,255,255,0.8)', fontSize: 11 },
  laborBarLabelBusy: { color: '#fcd34d' },
  laborBarLabelFull: { color: '#fca5a5', fontWeight: '600' },
  compactCard: {
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 5,
  },
  compactCardDense: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 4,
    borderRadius: 8,
  },
  compactCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  compactIdentity: {
    flex: 1,
    minWidth: 0,
  },
  compactCardHighlighted: {
    borderColor: '#38bdf8',
    borderWidth: 2,
    backgroundColor: 'rgba(56, 189, 248, 0.16)',
  },
  compactCardRequest: {
    borderLeftWidth: 3,
    borderLeftColor: '#DC2626',
    backgroundColor: '#FFFBFB',
  },
  compactCardPending: {
    borderLeftWidth: 3,
    borderLeftColor: '#D97706',
    backgroundColor: '#FFFBEB',
  },
  stayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    borderLeftWidth: 3,
    borderLeftColor: '#64748B',
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: 4,
  },
  stayRowText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  bayChip: {
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  bayChipText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  compactHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 2,
  },
  compactHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    flexWrap: 'wrap',
  },
  compactTime: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  compactTimeRequest: {
    color: '#DC2626',
  },
  compactTimePending: {
    color: '#B45309',
  },
  kindPill: {
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
    backgroundColor: 'rgba(15,76,129,0.12)',
  },
  kindPillBooked: {
    backgroundColor: 'rgba(15,76,129,0.12)',
  },
  kindPillRequest: {
    backgroundColor: 'rgba(220,38,38,0.12)',
  },
  kindPillReady: {
    backgroundColor: 'rgba(15,118,110,0.12)',
  },
  kindPillPending: {
    backgroundColor: 'rgba(217,119,6,0.14)',
  },
  kindPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.PRIMARY,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  kindPillTextRequest: {
    color: '#B91C1C',
  },
  kindPillTextReady: {
    color: '#0F766E',
  },
  kindPillTextPending: {
    color: '#B45309',
  },
  compactVehicle: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.TEXT_DARK,
  },
  compactService: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  compactHint: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
    fontStyle: 'italic',
  },
  compactActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  compactActionsInline: {
    marginTop: 0,
    flexShrink: 0,
    alignItems: 'center',
  },
  actionChip: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(15,76,129,0.35)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: '#fff',
    minHeight: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionChipPrimary: {
    backgroundColor: COLORS.PRIMARY,
    borderColor: COLORS.PRIMARY,
  },
  actionChipDestructive: {
    borderColor: 'rgba(185,28,28,0.45)',
  },
  actionChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.PRIMARY,
  },
  actionChipTextPrimary: {
    color: '#fff',
  },
  actionChipTextDestructive: {
    color: '#B91C1C',
  },
  compactBtn: {
    flex: 1,
  },
  toastWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 24,
    backgroundColor: 'rgba(15,23,42,0.92)',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  toastText: {
    color: '#fff',
    fontSize: 14,
    textAlign: 'center',
    fontWeight: '500',
  },
  modal: {
    backgroundColor: '#fff',
    marginHorizontal: 16,
    borderRadius: 16,
    padding: 16,
    maxHeight: '90%',
  },
  modalTitle: { fontSize: 18, fontWeight: '700', marginBottom: 4 },
  modalSub: { fontSize: 14, color: '#64748B', marginBottom: 12 },
  modalSectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 8,
    marginBottom: 4,
  },
  modalLabel: { fontSize: 13, fontWeight: '600', color: '#475569', marginBottom: 8, marginTop: 4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#fff',
  },
  chipSelected: {
    borderColor: COLORS.PRIMARY,
    backgroundColor: 'rgba(15,76,129,0.08)',
  },
  chipText: { fontSize: 13, color: '#334155' },
  chipTextSelected: { color: COLORS.PRIMARY, fontWeight: '600' },
  webCustomBlock: { marginBottom: 8, gap: 8 },
  webApplyBtn: { alignSelf: 'flex-start' },
  noteInput: { marginTop: 4, backgroundColor: '#fff' },
  modalPreview: { fontSize: 14, color: '#334155', marginTop: 10, fontWeight: '600' },
  modalPreviewSecondary: { fontSize: 14, color: '#334155', marginTop: 4, fontWeight: '600' },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 16, marginBottom: 8 },
});
