// PATH: src/components/shop/RepairsList.js

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useContext } from 'react';
import { View, FlatList, StyleSheet, Pressable, Modal } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation, useFocusEffect, useRoute } from '@react-navigation/native';
import {
  Text,
  ActivityIndicator,
  Searchbar,
  Checkbox,
  Button,
  TextInput,
} from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';

import { getRepairs, updateRepair, createRepairAssignment } from '../../api/repairs';
import { listShopEmployees } from '../../api/erp';
import { draftInvoiceFromRepairs } from '../../api/billing';
import { STORAGE_KEYS } from '../../constants/storageKeys';
import { shopCapabilityEnabled } from '../../utils/shopErpAccess';
import { messageFromApiError } from '../../utils/apiErrorMessage';
import {
  fetchShopProfileCompleteness,
  gateRepairNavigation,
} from '../../utils/shopProfileGate';
import { openPartnerCenter } from '../../utils/partnerSetupGate';
import { navigateToPartnerRepairDetail, navigateToPartnerRepairOffer } from '../../navigation/webNavigation';
import ShopProfileSetupBanner from './ShopProfileSetupBanner';
import {
  fetchShopRepairsTab,
  getCachedShopRepairs,
  setCachedShopRepairs,
} from '../../utils/shopRepairsPrefetch';
import ScreenBackground from '../ScreenBackground';
import PartnerAppHeader from '../partner/PartnerAppHeader';
import { useScrollShadow } from '../../hooks/useScrollShadow';
import { usePartnerDashboardBack } from '../../navigation/appNavBarBack';
import { navigateToShopDashboard } from '../../navigation/drawerNavigation';
import FloatingCard from '../ui/FloatingCard';
import StatusBadge from '../ui/StatusBadge';
import EmptyStateCard from '../ui/EmptyStateCard';
import RepairVehicleFilterBar from '../repair/RepairVehicleFilterBar';
import FloatingSaveBar from '../ui/FloatingSaveBar';
import {
  PRIMARY,
  TEXT_DARK,
  TEXT_MUTED,
} from '../../constants/colors';
import {
  formatRepairListDate,
  repairListDateLabel,
  repairListKmValue,
  formatRepairPaymentStatus,
  isRepairPaymentSettled,
  applyDoneTabClientFilters,
} from '../../utils/repairListUtils';
import { translateRepairTypeLabel } from '../../utils/translateShopTypeLabels';
import { localizePreferredVisitNote } from '../../utils/shopVisitSlots';
import {
  PARTNER_LIFECYCLE,
  getLifecyclePill,
  resolvePartnerLifecycle,
} from '../../utils/partnerRepairLifecycle';
import { DEFAULT_CURRENCY, formatMoneyAmount } from '../../constants/currency';
import { WebSocketContext } from '../../context/WebSocketManager';
import { showMessage } from '../../utils/crossPlatformAlert';
import { useTranslation } from '../../i18n';

const SHOP_TOP_BAR = 'rgba(11,18,32,0.92)';

const EMPTY_VEHICLE_FILTERS = {
  makeId: '',
  modelId: '',
  vehicleYear: '',
  serviceYear: '',
  repairTypeId: '',
};

export default function RepairsList() {
  const { t } = useTranslation();
  const tabOptions = useMemo(
    () => [
      { key: 'open', label: t('partnerDashboard.repairsList.tabs.open') },
      { key: 'ongoing', label: t('partnerDashboard.repairsList.tabs.ongoing') },
      { key: 'done', label: t('partnerDashboard.repairsList.tabs.done') },
    ],
    [t]
  );
  const paymentFilterOptions = useMemo(
    () => [
      { key: '', label: t('partnerDashboard.repairsList.paymentFilters.all') },
      { key: 'unpaid', label: t('partnerDashboard.repairsList.paymentFilters.unpaid') },
      { key: 'paid', label: t('partnerDashboard.repairsList.paymentFilters.paid') },
    ],
    [t]
  );
  const resolveStatusBadgeLabel = useCallback(
    (statusKey) => {
      const key = String(statusKey || '').toLowerCase();
      const labelKey = {
        open: 'partnerDashboard.repairsList.status.open',
        ongoing: 'partnerDashboard.repairsList.status.ongoing',
        done: 'partnerDashboard.repairsList.status.done',
        requested: 'partnerDashboard.repairsList.status.requested',
        booked: 'partnerDashboard.repairsList.status.booked',
      }[key];
      return labelKey ? t(labelKey) : undefined;
    },
    [t]
  );
  const { scrolled, onScroll, scrollEventThrottle } = useScrollShadow();
  const navigation = useNavigation();
  const route = useRoute();
  const [repairs, setRepairs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedTab, setSelectedTab] = useState(() => {
    const tab = route?.params?.initialTab || route?.params?.statusFilter || route?.params?.tab;
    if (tab === 'open' || tab === 'ongoing' || tab === 'done') return tab;
    return 'open';
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [vehicleFilters, setVehicleFilters] = useState(EMPTY_VEHICLE_FILTERS);
  const [vehicleFiltersOpen, setVehicleFiltersOpen] = useState(false);
  const [paymentFilter, setPaymentFilter] = useState('');
  const [clientFilterId, setClientFilterId] = useState('');
  const [clientFilterLabel, setClientFilterLabel] = useState('');
  const [profileComplete, setProfileComplete] = useState(true);
  const [missingProfileFields, setMissingProfileFields] = useState([]);
  const [invoiceSelectMode, setInvoiceSelectMode] = useState(false);
  const [selectedRepairIds, setSelectedRepairIds] = useState([]);
  const [creatingInvoice, setCreatingInvoice] = useState(false);
  const [invoicingRepairId, setInvoicingRepairId] = useState(null);
  const [assignTarget, setAssignTarget] = useState(null);
  const [assignEmployees, setAssignEmployees] = useState([]);
  const [assignQuery, setAssignQuery] = useState('');
  const [assignSaving, setAssignSaving] = useState(false);
  const [assignLoading, setAssignLoading] = useState(false);
  const [workforceEnabled, setWorkforceEnabled] = useState(false);
  const handlePartnerBack = usePartnerDashboardBack(navigation);
  const handleBack = useCallback(() => {
    const returnTo = route.params?.returnTo;
    if (returnTo === 'ShopDashboard') {
      navigateToShopDashboard(navigation);
      return;
    }
    if (returnTo) {
      navigation.navigate(returnTo);
      return;
    }
    handlePartnerBack();
  }, [navigation, route.params?.returnTo, handlePartnerBack]);
  const profileGateChecked = useRef(false);
  const lastRepairNotifIdRef = useRef(null);
  const invoiceIntentRef = useRef(null);
  const skipHydrateRef = useRef(false);
  const prevSelectedTabRef = useRef(selectedTab);
  const { notifications } = useContext(WebSocketContext);

  const applyInvoiceIntent = useCallback(
    (params) => {
      if (!params?.openInvoiceSelection) return false;

      skipHydrateRef.current = true;
      setSelectedTab('done');
      setPaymentFilter(params.paymentStatus || 'unpaid');
      if (params.clientId) {
        setClientFilterId(String(params.clientId));
        setClientFilterLabel(String(params.clientLabel || '').trim());
      } else {
        setClientFilterId('');
        setClientFilterLabel('');
      }
      setInvoiceSelectMode(true);
      invoiceIntentRef.current = {
        preselectIds: Array.isArray(params.preselectRepairIds) ? params.preselectRepairIds : [],
      };
      navigation.setParams({
        openInvoiceSelection: undefined,
        paymentStatus: undefined,
        clientId: undefined,
        preselectRepairIds: undefined,
        clientLabel: undefined,
      });
      return true;
    },
    [navigation]
  );

  useLayoutEffect(() => {
    applyInvoiceIntent(route.params || {});
  }, [route.params, applyInvoiceIntent]);

  useEffect(() => {
    const tab = route.params?.initialTab || route.params?.statusFilter || route.params?.tab;
    if (tab === 'open' || tab === 'ongoing' || tab === 'done') {
      setSelectedTab(tab);
    }
  }, [route.params?.initialTab, route.params?.statusFilter, route.params?.tab]);

  const hasServerFilters = Boolean(
    debouncedQuery.trim() ||
      vehicleFilters.makeId ||
      vehicleFilters.modelId ||
      String(vehicleFilters.vehicleYear || '').trim() ||
      vehicleFilters.repairTypeId ||
      vehicleFilters.serviceYear
  );
  const hasDoneClientFilters = Boolean(paymentFilter || clientFilterId);
  const useDoneClientFilters =
    selectedTab === 'done' && hasDoneClientFilters && !hasServerFilters;

  const presentDoneRepairs = useCallback(
    (rows) => {
      if (selectedTab !== 'done' || !useDoneClientFilters) return rows;
      return applyDoneTabClientFilters(rows, {
        paymentStatus: paymentFilter,
        clientId: clientFilterId,
      });
    },
    [selectedTab, useDoneClientFilters, paymentFilter, clientFilterId]
  );

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchQuery), 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadRepairs = useCallback(async ({ background = false } = {}) => {
    if (!background) setLoading(true);
    const token = await AsyncStorage.getItem('@access_token');
    try {
      const repairsData = await getRepairs(token, {
        status: selectedTab,
        q: debouncedQuery.trim() || undefined,
        makeId: vehicleFilters.makeId || undefined,
        modelId: vehicleFilters.modelId || undefined,
        vehicleYear: vehicleFilters.vehicleYear || undefined,
        repairTypeId: vehicleFilters.repairTypeId || undefined,
        serviceYear: vehicleFilters.serviceYear || undefined,
        paymentStatus:
          useDoneClientFilters || !paymentFilter ? undefined : paymentFilter,
        clientId:
          useDoneClientFilters || !clientFilterId ? undefined : clientFilterId,
      });
      const rows = Array.isArray(repairsData) ? repairsData : [];
      if (selectedTab === 'done' && !hasServerFilters) {
        setCachedShopRepairs('done', rows);
        setRepairs(presentDoneRepairs(rows));
      } else {
        setRepairs(rows);
        if (!hasServerFilters && !hasDoneClientFilters) {
          setCachedShopRepairs(selectedTab, rows);
        }
      }
    } catch (err) {
      console.error('Failed to load data', err);
      setRepairs([]);
    } finally {
      if (!background) setLoading(false);
    }
  }, [
    selectedTab,
    debouncedQuery,
    vehicleFilters,
    paymentFilter,
    clientFilterId,
    hasServerFilters,
    hasDoneClientFilters,
    useDoneClientFilters,
    presentDoneRepairs,
  ]);

  useFocusEffect(
    useCallback(() => {
      applyInvoiceIntent(route.params || {});
    }, [route.params, applyInvoiceIntent])
  );

  useEffect(() => {
    if (!invoiceIntentRef.current || loading) return;
    const ids = invoiceIntentRef.current.preselectIds || [];
    if (ids.length) {
      const valid = ids.filter((id) =>
        repairs.some((repair) => repair.id === id && !repair.has_issued_invoice)
      );
      setSelectedRepairIds(valid);
    }
    invoiceIntentRef.current = null;
  }, [repairs, loading]);

  useEffect(() => {
    if (!notifications.length) return;
    const latest = notifications[0];
    if (!latest?.id || latest.id === lastRepairNotifIdRef.current) return;
    const eventType = String(
      latest.data?.event_type || latest.event_type || latest.notification_type || ''
    ).toLowerCase();
    if (!eventType.includes('repair_request')) return;
    lastRepairNotifIdRef.current = latest.id;
    loadRepairs({ background: true });
  }, [notifications, loadRepairs]);

  const refreshProfileGate = useCallback(async () => {
    try {
      const { isComplete, missingFields } = await fetchShopProfileCompleteness();
      setProfileComplete(isComplete);
      setMissingProfileFields(missingFields);
    } catch (err) {
      console.warn('Shop profile gate check failed', err);
    }
    profileGateChecked.current = true;
  }, []);

  const hydrateCurrentTab = useCallback(async () => {
    const cached = getCachedShopRepairs(selectedTab);
    if (cached) {
      setRepairs(presentDoneRepairs(cached));
      setLoading(false);
      loadRepairs({ background: true });
      return;
    }

    setLoading(true);
    const token = await AsyncStorage.getItem('@access_token');
    try {
      const rows = await fetchShopRepairsTab(token, selectedTab);
      setRepairs(presentDoneRepairs(rows));
    } catch (err) {
      console.error('Failed to load repairs', err);
      setRepairs([]);
    } finally {
      setLoading(false);
    }
  }, [selectedTab, loadRepairs, presentDoneRepairs]);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      const boot = async () => {
        await refreshProfileGate();
        if (!active) return;

        if (
          skipHydrateRef.current ||
          route.params?.openInvoiceSelection ||
          invoiceIntentRef.current
        ) {
          skipHydrateRef.current = false;
          const cachedDone = getCachedShopRepairs('done');
          if (cachedDone) {
            setRepairs(
              applyDoneTabClientFilters(cachedDone, {
                paymentStatus: paymentFilter || 'unpaid',
                clientId: clientFilterId,
              })
            );
            setLoading(false);
            loadRepairs({ background: true });
            return;
          }
          await loadRepairs();
          return;
        }

        if (hasServerFilters) {
          await loadRepairs();
          return;
        }

        await hydrateCurrentTab();
      };

      boot();

      return () => {
        active = false;
      };
    }, [
      refreshProfileGate,
      hasServerFilters,
      loadRepairs,
      hydrateCurrentTab,
      route.params,
    ])
  );

  useEffect(() => {
    if (!profileGateChecked.current) return;

    if (hasServerFilters) {
      loadRepairs();
      return;
    }

    if (useDoneClientFilters) {
      const cachedDone = getCachedShopRepairs('done');
      if (cachedDone) {
        setRepairs(presentDoneRepairs(cachedDone));
        setLoading(false);
        loadRepairs({ background: true });
        return;
      }
      loadRepairs();
      return;
    }

    const cached = getCachedShopRepairs(selectedTab);
    if (cached) {
      setRepairs(presentDoneRepairs(cached));
      setLoading(false);
      loadRepairs({ background: true });
      return;
    }

    loadRepairs();
  }, [
    selectedTab,
    debouncedQuery,
    vehicleFilters,
    paymentFilter,
    clientFilterId,
    hasServerFilters,
    useDoneClientFilters,
    loadRepairs,
    presentDoneRepairs,
  ]);

  useEffect(() => {
    const previousTab = prevSelectedTabRef.current;
    prevSelectedTabRef.current = selectedTab;
    if (previousTab === 'done' && selectedTab !== 'done') {
      setInvoiceSelectMode(false);
      setSelectedRepairIds([]);
      setPaymentFilter('');
      setClientFilterId('');
      setClientFilterLabel('');
    }
  }, [selectedTab]);

  const toggleRepairSelection = useCallback((item) => {
    if (item.has_issued_invoice) {
      showMessage(
        t('common.notice'),
        t('partnerDashboard.repairsList.platformInvoiceAlreadyIssued'),
        { variant: 'info' }
      );
      return;
    }
    setSelectedRepairIds((prev) => {
      const id = item.id;
      if (prev.includes(id)) {
        return prev.filter((rowId) => rowId !== id);
      }
      if (prev.length > 0) {
        const anchor = repairs.find((r) => r.id === prev[0]);
        const anchorClient = anchor?.client ?? null;
        const nextClient = item.client ?? null;
        if (anchorClient != null && nextClient != null && Number(anchorClient) !== Number(nextClient)) {
          const selectedName = String(anchor?.client_display_name || '').trim();
          const nextName = String(item?.client_display_name || '').trim();
          showMessage(
            t('common.notice'),
            selectedName && nextName
              ? t('partnerDashboard.repairsList.invoiceDifferentClientsNamed', {
                  selected: selectedName,
                  next: nextName,
                })
              : t('partnerDashboard.repairsList.invoiceDifferentClients'),
            { variant: 'info' }
          );
          return prev;
        }
      }
      return [...prev, id];
    });
  }, [repairs, t]);

  const exitInvoiceSelectMode = useCallback(() => {
    setInvoiceSelectMode(false);
    setSelectedRepairIds([]);
  }, []);

  const handleCreateCombinedInvoice = useCallback(async () => {
    if (selectedRepairIds.length === 0) return;
    setCreatingInvoice(true);
    try {
      const token = await AsyncStorage.getItem('@access_token');
      const invoice = await draftInvoiceFromRepairs(token, selectedRepairIds);
      exitInvoiceSelectMode();
      navigation.navigate('ShopInvoiceDetail', { invoiceId: invoice.id });
    } catch (err) {
      showMessage(t('common.error'), err.message || t('partnerDashboard.repairsList.createInvoiceError'), {
        variant: 'error',
      });
    } finally {
      setCreatingInvoice(false);
    }
  }, [selectedRepairIds, exitInvoiceSelectMode, navigation, t]);

  const handleInvoiceSingleRepair = useCallback(
    async (item) => {
      if (!item?.id || item.has_issued_invoice || invoicingRepairId) return;
      setInvoicingRepairId(item.id);
      try {
        const token = await AsyncStorage.getItem('@access_token');
        const invoice = await draftInvoiceFromRepairs(token, [item.id]);
        navigation.navigate('ShopInvoiceDetail', { invoiceId: invoice.id });
      } catch (err) {
        showMessage(t('common.error'), err.message || t('partnerDashboard.repairsList.createInvoiceError'), {
          variant: 'error',
        });
      } finally {
        setInvoicingRepairId(null);
      }
    },
    [invoicingRepairId, navigation, t]
  );

  const openAssignWorker = useCallback(async (item) => {
    if (!item?.id) return;
    setAssignTarget(item);
    setAssignQuery('');
    setAssignLoading(true);
    try {
      const token = await AsyncStorage.getItem('@access_token');
      const shopIdRaw = await AsyncStorage.getItem('@current_shop_id');
      const shopId = parseInt(shopIdRaw, 10);
      const profilesRaw = await AsyncStorage.getItem(STORAGE_KEYS.SHOP_PROFILES);
      let profile = null;
      try {
        const profiles = profilesRaw ? JSON.parse(profilesRaw) : [];
        profile = (Array.isArray(profiles) ? profiles : []).find(
          (row) => Number(row.id) === shopId
        );
      } catch {
        profile = null;
      }
      const trackingOn = shopCapabilityEnabled(profile, 'uses_employee_time_tracking');
      setWorkforceEnabled(trackingOn);
      if (!Number.isFinite(shopId)) {
        setAssignEmployees([]);
        return;
      }
      const empPayload = await listShopEmployees(token, shopId);
      setAssignEmployees(Array.isArray(empPayload) ? empPayload : empPayload?.results || []);
    } catch {
      setAssignEmployees([]);
    } finally {
      setAssignLoading(false);
    }
  }, []);

  const closeAssignWorker = useCallback(() => {
    if (assignSaving) return;
    setAssignTarget(null);
    setAssignQuery('');
  }, [assignSaving]);

  const confirmAssignWorker = useCallback(
    async (employee) => {
      if (!assignTarget?.id || !employee?.id || assignSaving) return;
      const employeeId = parseInt(String(employee.id), 10);
      if (!Number.isFinite(employeeId)) return;
      setAssignSaving(true);
      try {
        const token = await AsyncStorage.getItem('@access_token');
        await updateRepair(token, assignTarget.id, { primary_technician_id: employeeId });
        const opId = assignTarget.first_operation_id;
        if (workforceEnabled && opId != null) {
          try {
            await createRepairAssignment(token, assignTarget.id, {
              employee_id: employeeId,
              service_order_operation_id: opId,
              role: 'primary',
            });
          } catch {
            /* primary already set; assignment may already exist */
          }
        }
        const name =
          employee.display_name ||
          t('partnerDashboard.repairsList.workerFallback', { id: employeeId }, `Worker #${employeeId}`);
        setRepairs((prev) =>
          prev.map((row) =>
            Number(row.id) === Number(assignTarget.id)
              ? { ...row, primary_technician_name: name }
              : row
          )
        );
        setAssignTarget(null);
        setAssignQuery('');
        showMessage(
          t('partnerDashboard.repairsList.workerMarked', null, 'Worker marked'),
          name,
          { variant: 'success' }
        );
      } catch (err) {
        showMessage(
          t('common.error'),
          messageFromApiError(
            err,
            t('partnerDashboard.repairsList.workerMarkError', null, 'Could not mark worker')
          ),
          { variant: 'error' }
        );
      } finally {
        setAssignSaving(false);
      }
    },
    [assignTarget, assignSaving, workforceEnabled, t]
  );

  const handleRepairPress = (repairId) => {
    if (repairId == null || repairId === '') return;
    if (
      !gateRepairNavigation(navigation, {
        isComplete: profileComplete,
        missingFields: missingProfileFields,
      })
    ) {
      return;
    }
    navigateToPartnerRepairDetail(navigation, repairId, {
      returnTo: 'RepairsList',
      backLabelKey: 'drawer.partner.repairs',
      initialTab: selectedTab,
    });
  };

  const handleOfferPress = useCallback(
    (repair) => {
      const repairId = repair?.id;
      if (!repairId) return;
      if (
        !gateRepairNavigation(navigation, {
          isComplete: profileComplete,
          missingFields: missingProfileFields,
        })
      ) {
        return;
      }
      const offerParams = {
        selectedOfferParts: [],
        includeRepairDetail: false,
        repair: {
          id: repairId,
          client_preferred_start: repair?.client_preferred_start || null,
          client_preferred_end: repair?.client_preferred_end || null,
          availability_notes: repair?.availability_notes || null,
        },
      };
      if (repair?.current_offer_id) {
        offerParams.offerId = repair.current_offer_id;
      }
      navigateToPartnerRepairOffer(navigation, repairId, offerParams);
    },
    [navigation, profileComplete, missingProfileFields]
  );

  const renderRepair = ({ item }) => {
    const title =
      `${item.vehicle_make ?? ''} ${item.vehicle_model ?? ''}`.trim() ||
      t('partnerDashboard.repairsList.vehicleFallback');
    const plate = String(item.vehicle_license_plate || '').trim();
    const showPlate = Boolean(plate);
    const clientName = String(item.client_display_name || '').trim();
    const serviceTypeName =
      item.final_repair_type_name || item.effective_repair_type_name || null;
    const serviceTypeLabel = serviceTypeName
      ? translateRepairTypeLabel(
          {
            name: serviceTypeName,
            repair_type_name: serviceTypeName,
            slug: item.repair_type_slug || item.effective_repair_type_slug,
          },
          t
        ) || serviceTypeName
      : null;
    const statusLower = String(item.status || '').toLowerCase();
    const lifecycle = resolvePartnerLifecycle(item);
    const lifecyclePill = getLifecyclePill(item, t);
    const isBookedAwaiting =
      statusLower === 'open' &&
      (Boolean(item.scheduled_start) ||
        lifecycle === PARTNER_LIFECYCLE.OFFER_ACCEPTED);
    const sortDate = formatRepairListDate(
      selectedTab === 'done'
        ? item.completed_at || item.created_at
        : isBookedAwaiting && item.scheduled_start
          ? item.scheduled_start
          : item.created_at || item.completed_at
    );
    const kmValue = repairListKmValue(item, selectedTab);
    const isDirectRequest =
      statusLower === 'open' &&
      item.request_targeting_mode === 'selected_centers' &&
      !isBookedAwaiting &&
      lifecycle === PARTNER_LIFECYCLE.WAITING_FOR_OFFER;
    const badgeStatus = isBookedAwaiting
      ? 'booked'
      : isDirectRequest
        ? 'requested'
        : item.status;
    const badgeLabel = resolveStatusBadgeLabel(badgeStatus);
    const useLifecycleBadge = selectedTab === 'open';
    const dateMetaLabel = isBookedAwaiting
      ? t('partnerDashboard.repairsList.status.booked')
      : repairListDateLabel(selectedTab, t);
    // Preferred-visit "Tomorrow / pending confirmation" is for open requests only.
    // Done/ongoing jobs should not keep a stale relative slot from the original request.
    // Prefer an absolute date from client_preferred_start over stored "Tomorrow" text.
    let preferredVisit = null;
    if (statusLower === 'open' && !item.scheduled_start) {
      if (item.client_preferred_start) {
        try {
          const when = new Date(item.client_preferred_start);
          preferredVisit = t(
            'repairs.detail.preferredVisitPendingSlot',
            {
              slot: when.toLocaleString(undefined, {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              }),
            },
            `Preferred visit: ${when.toLocaleString()} (pending service center confirmation)`
          );
        } catch {
          preferredVisit = localizePreferredVisitNote(item.availability_notes, t);
        }
      } else {
        preferredVisit = localizePreferredVisitNote(item.availability_notes, t);
      }
    }
    const isSelected = selectedRepairIds.includes(item.id);
    const alreadyInvoiced = Boolean(item.has_issued_invoice);
    const paymentStatusText = formatRepairPaymentStatus(item.payment_status, t);
    const paymentSettled = isRepairPaymentSettled(item.payment_status);
    const offerAmount =
      item.current_offer_amount != null && item.current_offer_amount !== ''
        ? formatMoneyAmount(
            item.current_offer_amount,
            item.current_offer_currency || DEFAULT_CURRENCY
          )
        : null;
    const showOfferSummary =
      selectedTab === 'open' &&
      offerAmount &&
      (lifecycle === PARTNER_LIFECYCLE.OFFER_SENT ||
        lifecycle === PARTNER_LIFECYCLE.OFFER_ACCEPTED);
    const showOfferAction =
      !invoiceSelectMode &&
      selectedTab === 'open' &&
      (lifecycle === PARTNER_LIFECYCLE.WAITING_FOR_OFFER ||
        lifecycle === PARTNER_LIFECYCLE.OFFER_SENT);
    const offerActionLabel =
      lifecycle === PARTNER_LIFECYCLE.OFFER_SENT
        ? t('partnerDashboard.actions.editOffer')
        : t('partnerDashboard.actions.sendOffer');
    const descriptionText = String(item.description || '').trim();
    const showDescription =
      Boolean(descriptionText) &&
      descriptionText.toLowerCase() !== String(serviceTypeLabel || '').toLowerCase() &&
      descriptionText.toLowerCase() !== String(serviceTypeName || '').toLowerCase();

    const onCardPress = () => {
      if (invoiceSelectMode) {
        toggleRepairSelection(item);
        return;
      }
      handleRepairPress(item.id);
    };

    return (
      <FloatingCard
        onPress={onCardPress}
        style={[
          invoiceSelectMode && isSelected && styles.cardSelected,
          invoiceSelectMode && alreadyInvoiced && styles.cardDisabled,
        ]}
      >
        <View style={styles.cardTopRow}>
          {invoiceSelectMode ? (
            <Checkbox
              status={isSelected ? 'checked' : alreadyInvoiced ? 'indeterminate' : 'unchecked'}
              disabled={alreadyInvoiced}
              onPress={() => toggleRepairSelection(item)}
              color={PRIMARY}
            />
          ) : null}
          <View style={styles.cardTitleWrap}>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {title}
            </Text>
            {showPlate ? (
              <Text style={styles.cardPlate} numberOfLines={1}>
                {plate}
              </Text>
            ) : (
              <Text style={styles.cardPlate} numberOfLines={1}>
                {t('partnerDashboard.repairsList.plateHiddenUntilBooking')}
              </Text>
            )}
            {clientName ? (
              <Text style={styles.cardClient} numberOfLines={1}>
                {clientName}
              </Text>
            ) : null}
          </View>
          {useLifecycleBadge ? (
            <View style={[styles.lifecyclePill, { backgroundColor: lifecyclePill.bg }]}>
              <Text style={[styles.lifecyclePillText, { color: lifecyclePill.fg }]} numberOfLines={2}>
                {lifecyclePill.label}
              </Text>
            </View>
          ) : (
            <StatusBadge status={badgeStatus} label={badgeLabel} />
          )}
        </View>

        {alreadyInvoiced && selectedTab === 'done' ? (
          <Text style={styles.invoicedHint}>
            {t('partnerDashboard.repairsList.platformInvoiceIssued')}
          </Text>
        ) : null}

        {selectedTab === 'done' ? (
          <View style={styles.doneMetaRow}>
            <View style={styles.doneMetaLeft}>
              {!alreadyInvoiced && paymentStatusText ? (
                <Text
                  style={[
                    styles.paymentHint,
                    paymentSettled ? styles.paymentHintPaid : styles.paymentHintUnpaid,
                  ]}
                >
                  {t('partnerDashboard.repairsList.paymentLabel', { status: paymentStatusText })}
                </Text>
              ) : null}
              <Text style={styles.performerHint} numberOfLines={1}>
                {item.primary_technician_name
                  ? t(
                      'partnerDashboard.repairsList.performedBy',
                      { name: item.primary_technician_name },
                      `Performed by: ${item.primary_technician_name}`
                    )
                  : t(
                      'partnerDashboard.repairsList.performerNotMarked',
                      null,
                      'Performed by: not marked'
                    )}
              </Text>
            </View>
            {!alreadyInvoiced && !invoiceSelectMode ? (
              <Pressable
                onPress={(e) => {
                  e?.stopPropagation?.();
                  handleInvoiceSingleRepair(item);
                }}
                disabled={invoicingRepairId === item.id}
                style={({ pressed }) => [
                  styles.invoiceCta,
                  pressed && { opacity: 0.85 },
                  invoicingRepairId === item.id && { opacity: 0.6 },
                ]}
                accessibilityRole="button"
                accessibilityLabel={t('partnerDashboard.repairsList.createInvoice')}
              >
                <MaterialCommunityIcons name="file-plus-outline" size={16} color={PRIMARY} />
                <Text style={styles.invoiceCtaText}>
                  {invoicingRepairId === item.id
                    ? t('partnerDashboard.repairsList.creatingInvoice')
                    : t('partnerDashboard.repairsList.invoice')}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {selectedTab === 'done' && !invoiceSelectMode && !item.primary_technician_name ? (
          <Pressable
            onPress={(e) => {
              e?.stopPropagation?.();
              openAssignWorker(item);
            }}
            style={({ pressed }) => [styles.markWorkerCta, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
            accessibilityLabel={t(
              'partnerDashboard.repairsList.markWorker',
              null,
              'Mark worker'
            )}
          >
            <MaterialCommunityIcons name="account-hard-hat" size={16} color={PRIMARY} />
            <Text style={styles.markWorkerCtaText}>
              {t('partnerDashboard.repairsList.markWorker', null, 'Mark worker')}
            </Text>
          </Pressable>
        ) : null}

        {serviceTypeLabel ? (
          <Text style={styles.cardServiceType} numberOfLines={1}>
            {serviceTypeLabel}
          </Text>
        ) : null}

        {preferredVisit ? (
          <Text style={styles.cardPreferredVisit} numberOfLines={2}>
            {preferredVisit}
          </Text>
        ) : null}

        {showOfferSummary ? (
          <Text style={styles.cardOfferSummary} numberOfLines={1}>
            {offerAmount}
          </Text>
        ) : null}

        {showDescription ? (
          <Text style={styles.cardDescription} numberOfLines={2}>
            {descriptionText}
          </Text>
        ) : null}

        <View style={styles.cardFooter}>
          {sortDate ? (
            <Text style={styles.cardMeta}>
              {dateMetaLabel} · {sortDate}
            </Text>
          ) : (
            <Text style={styles.cardMeta}>{t('partnerDashboard.repairsList.dateNotRecorded')}</Text>
          )}
          {kmValue != null ? (
            <Text style={styles.cardKm}>{Number(kmValue).toLocaleString()} km</Text>
          ) : null}
        </View>

        {showOfferAction ? (
          <View style={styles.cardActions}>
            <Button
              mode="contained"
              compact
              onPress={(e) => {
                e?.stopPropagation?.();
                handleOfferPress(item);
              }}
              style={styles.cardActionPrimary}
            >
              {offerActionLabel}
            </Button>
          </View>
        ) : null}
      </FloatingCard>
    );
  };

  const hasSearch = Boolean(debouncedQuery.trim());
  const hasVehicleFilters = Boolean(
    vehicleFilters.makeId ||
      vehicleFilters.modelId ||
      String(vehicleFilters.vehicleYear || '').trim() ||
      vehicleFilters.repairTypeId ||
      vehicleFilters.serviceYear
  );
  const vehicleFilterCount = [
    vehicleFilters.makeId,
    vehicleFilters.modelId,
    String(vehicleFilters.vehicleYear || '').trim(),
    vehicleFilters.repairTypeId,
    vehicleFilters.serviceYear,
  ].filter(Boolean).length;
  const vehicleFiltersLabel = useMemo(() => {
    if (vehicleFiltersOpen) return t('partnerDashboard.repairsList.hideFilters');
    if (vehicleFilterCount > 0) {
      return t('partnerDashboard.repairsList.filtersCount', { count: vehicleFilterCount });
    }
    return t('partnerDashboard.repairsList.filters');
  }, [t, vehicleFiltersOpen, vehicleFilterCount]);
  const hasPaymentOrClientFilters = hasDoneClientFilters;

  const emptySubtitle =
    hasSearch || hasVehicleFilters || hasPaymentOrClientFilters
      ? t('partnerDashboard.repairsList.emptyFiltered')
      : t('partnerDashboard.repairsList.emptyDefault');
  const emptyTitle = t('repairs.emptyTitle');

  return (
    <ScreenBackground safeArea={false}>
      <PartnerAppHeader
        title={t('drawer.partner.repairs')}
        backLabel={t('navigation.backToDashboard')}
        onBack={handleBack}
        iconOnlyBack
        compact
        scrolled={scrolled}
      />
      <View style={styles.container}>
        {!profileComplete ? (
          <ShopProfileSetupBanner
            missingFields={missingProfileFields}
            onCompletePress={() => openPartnerCenter(navigation, null)}
          />
        ) : null}

        {selectedTab === 'done' ? (
          <View style={styles.invoiceActionRow}>
            {invoiceSelectMode ? (
              <>
                <Pressable
                  onPress={exitInvoiceSelectMode}
                  style={({ pressed }) => [
                    styles.invoiceActionBtn,
                    styles.invoiceActionBtnCancel,
                    pressed && styles.invoiceActionBtnPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={t('partnerDashboard.repairsList.cancelSelection')}
                >
                  <MaterialCommunityIcons name="close" size={18} color="#ffffff" />
                  <Text style={styles.invoiceActionBtnLabel} numberOfLines={1}>
                    {t('partnerDashboard.repairsList.cancelSelection')}
                  </Text>
                </Pressable>
                <View style={styles.selectBannerInline}>
                  <MaterialCommunityIcons
                    name="file-document-multiple-outline"
                    size={18}
                    color="#fff"
                  />
                  <Text style={styles.selectBannerText}>
                    {t('partnerDashboard.repairsList.selectInvoiceHint')}
                    {selectedRepairIds.length > 0
                      ? ` (${t('partnerDashboard.repairsList.selectedCount', {
                          count: selectedRepairIds.length,
                        })})`
                      : ''}
                  </Text>
                </View>
              </>
            ) : (
              <Pressable
                onPress={() => setInvoiceSelectMode(true)}
                style={({ pressed }) => [
                  styles.invoiceActionBtn,
                  styles.invoiceActionBtnSelect,
                  pressed && styles.invoiceActionBtnPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={t('partnerDashboard.repairsList.selectToInvoice')}
              >
                <MaterialCommunityIcons
                  name="file-document-outline"
                  size={18}
                  color="#ffffff"
                />
                <Text style={styles.invoiceActionBtnLabel} numberOfLines={1}>
                  {t('partnerDashboard.repairsList.selectToInvoice')}
                </Text>
              </Pressable>
            )}
          </View>
        ) : null}

        <View style={styles.tabRow}>
          {tabOptions.map((tab) => {
            const active = tab.key === selectedTab;
            return (
              <Pressable
                key={tab.key}
                onPress={() => {
                  setSearchQuery('');
                  setDebouncedQuery('');
                  setVehicleFilters(EMPTY_VEHICLE_FILTERS);
                  setPaymentFilter('');
                  setClientFilterId('');
                  setClientFilterLabel('');
                  setSelectedTab(tab.key);
                }}
                style={({ pressed }) => [
                  styles.tab,
                  active ? styles.tabActive : styles.tabInactive,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text
                  style={[
                    styles.tabLabel,
                    active ? styles.tabLabelActive : styles.tabLabelInactive,
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {selectedTab === 'done' ? (
          <View style={styles.paymentFilterRow}>
            {paymentFilterOptions.map((option) => {
              const active = option.key === paymentFilter;
              return (
                <Pressable
                  key={option.key || 'all'}
                  onPress={() => setPaymentFilter(option.key)}
                  style={({ pressed }) => [
                    styles.paymentFilterChip,
                    active && styles.paymentFilterChipActive,
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <Text
                    style={[
                      styles.paymentFilterLabel,
                      active && styles.paymentFilterLabelActive,
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {clientFilterId ? (
          <View style={styles.clientFilterRow}>
            <Text style={styles.clientFilterText} numberOfLines={1}>
              {t('drawer.partner.clients')}: {clientFilterLabel || `ID ${clientFilterId}`}
            </Text>
            <Pressable
              onPress={() => {
                setClientFilterId('');
                setClientFilterLabel('');
              }}
              hitSlop={8}
            >
              <Text style={styles.clientFilterClear}>
                {t('partnerDashboard.repairsList.clear')}
              </Text>
            </Pressable>
          </View>
        ) : null}

        <Searchbar
          placeholder={t('partnerDashboard.repairsList.searchPlaceholder')}
          value={searchQuery}
          onChangeText={setSearchQuery}
          style={styles.searchBar}
          inputStyle={styles.searchInput}
          iconColor={TEXT_MUTED}
          placeholderTextColor={TEXT_MUTED}
        />

        <Pressable
          onPress={() => setVehicleFiltersOpen((open) => !open)}
          style={({ pressed }) => [
            styles.vehicleFiltersToggle,
            vehicleFiltersOpen && styles.vehicleFiltersToggleActive,
            pressed && { opacity: 0.88 },
          ]}
          accessibilityRole="button"
          accessibilityState={{ expanded: vehicleFiltersOpen }}
        >
          <MaterialCommunityIcons
            name="tune-variant"
            size={16}
            color={vehicleFiltersOpen ? '#fff' : 'rgba(255,255,255,0.92)'}
          />
          <Text
            style={[
              styles.vehicleFiltersToggleText,
              vehicleFiltersOpen && styles.vehicleFiltersToggleTextActive,
            ]}
          >
            {vehicleFiltersLabel}
          </Text>
        </Pressable>

        {vehicleFiltersOpen ? (
          <RepairVehicleFilterBar
            value={vehicleFilters}
            onChange={setVehicleFilters}
            statusTab={selectedTab}
          />
        ) : null}

        {loading ? (
          <ActivityIndicator
            size="large"
            color="#fff"
            style={styles.loading}
          />
        ) : (
          <FlatList
            data={repairs}
            keyExtractor={(item) => item.id.toString()}
            renderItem={renderRepair}
            contentContainerStyle={[
              styles.listContent,
              invoiceSelectMode && selectedRepairIds.length > 0 && styles.listContentWithBar,
            ]}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <EmptyStateCard
                icon="wrench-outline"
                title={emptyTitle}
                subtitle={emptySubtitle}
              />
            }
          />
        )}
      </View>
      {invoiceSelectMode && selectedRepairIds.length > 0 ? (
        <FloatingSaveBar
          label={t('partnerDashboard.repairsList.createInvoiceCount', {
            count: selectedRepairIds.length,
          })}
          icon="file-plus-outline"
          onPress={handleCreateCombinedInvoice}
          loading={creatingInvoice}
        />
      ) : null}
      <Modal
        visible={Boolean(assignTarget)}
        transparent
        animationType="fade"
        onRequestClose={closeAssignWorker}
      >
        <Pressable style={styles.assignOverlay} onPress={closeAssignWorker}>
          <Pressable style={styles.assignSheet} onPress={(e) => e?.stopPropagation?.()}>
            <Text style={styles.assignTitle}>
              {t('partnerDashboard.repairsList.markWorkerTitle', null, 'Who did this job?')}
            </Text>
            <TextInput
              mode="outlined"
              dense
              autoFocus
              placeholder={t(
                'partnerDashboard.repairsList.markWorkerSearch',
                null,
                'Type to find worker'
              )}
              value={assignQuery}
              onChangeText={setAssignQuery}
              disabled={assignSaving}
              style={{ marginBottom: 8 }}
            />
            {assignLoading ? <ActivityIndicator color={PRIMARY} /> : null}
            {!assignLoading
              ? (() => {
                  const q = assignQuery.trim().toLowerCase();
                  const active = assignEmployees.filter((emp) => emp?.is_active !== false);
                  const filtered = q
                    ? active.filter((emp) => {
                        const name = String(emp.display_name || '').toLowerCase();
                        const num = String(emp.employee_number || '').toLowerCase();
                        const phone = String(emp.phone || '').toLowerCase();
                        return name.includes(q) || num.includes(q) || phone.includes(q);
                      })
                    : active.slice(0, 8);
                  if (!active.length) {
                    return (
                      <Text style={styles.assignHint}>
                        {t(
                          'partnerDashboard.repairsList.markWorkerEmpty',
                          null,
                          'Add workers under Personnel first.'
                        )}
                      </Text>
                    );
                  }
                  if (q && !filtered.length) {
                    return (
                      <Text style={styles.assignHint}>
                        {t(
                          'partnerDashboard.repairsList.markWorkerNoMatch',
                          null,
                          'No worker matches that name.'
                        )}
                      </Text>
                    );
                  }
                  return filtered.map((emp) => {
                    const label =
                      emp.display_name ||
                      t(
                        'partnerDashboard.repairsList.workerFallback',
                        { id: emp.id },
                        `Worker #${emp.id}`
                      );
                    return (
                      <Pressable
                        key={emp.id}
                        disabled={assignSaving}
                        onPress={() => confirmAssignWorker(emp)}
                        style={styles.assignRow}
                      >
                        <Text style={styles.assignRowText}>{label}</Text>
                      </Pressable>
                    );
                  });
                })()
              : null}
            <Button mode="text" disabled={assignSaving} onPress={closeAssignWorker}>
              {t('common.cancel')}
            </Button>
          </Pressable>
        </Pressable>
      </Modal>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 12,
    paddingTop: 4,
    backgroundColor: 'transparent',
  },
  invoiceActionRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  invoiceActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
  },
  invoiceActionBtnSelect: {
    flexGrow: 1,
    backgroundColor: 'rgba(15,76,129, 0.92)',
  },
  invoiceActionBtnCancel: {
    flexShrink: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
  },
  invoiceActionBtnPressed: {
    opacity: 0.88,
  },
  invoiceActionBtnLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: 0.1,
  },
  selectBannerInline: {
    flex: 1,
    minWidth: 180,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: 'rgba(15,76,129,0.35)',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  tabRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    marginBottom: 8,
  },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    margin: 3,
    minWidth: 72,
    alignItems: 'center',
  },
  tabActive: {
    backgroundColor: PRIMARY,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
  },
  tabInactive: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  tabLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  tabLabelActive: {
    color: '#fff',
  },
  tabLabelInactive: {
    color: 'rgba(255,255,255,0.92)',
  },
  searchBar: {
    marginBottom: 8,
    borderRadius: 12,
    backgroundColor: '#fff',
    elevation: 0,
  },
  searchInput: {
    fontSize: 14,
    minHeight: 0,
  },
  vehicleFiltersToggle: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  vehicleFiltersToggleActive: {
    backgroundColor: PRIMARY,
    borderColor: PRIMARY,
  },
  vehicleFiltersToggleText: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  vehicleFiltersToggleTextActive: {
    color: '#fff',
  },
  loading: {
    marginTop: 24,
  },
  listContent: {
    paddingBottom: 20,
  },
  listContentWithBar: {
    paddingBottom: 96,
  },
  selectBannerText: {
    flex: 1,
    color: '#fff',
    fontSize: 13,
    lineHeight: 18,
  },
  cardSelected: {
    borderWidth: 2,
    borderColor: PRIMARY,
  },
  cardDisabled: {
    opacity: 0.55,
  },
  invoicedHint: {
    fontSize: 12,
    fontWeight: '600',
    color: '#15803D',
    marginBottom: 4,
  },
  doneMetaRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 4,
  },
  doneMetaLeft: {
    flex: 1,
    minWidth: 0,
  },
  paymentHint: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 2,
  },
  paymentHintPaid: {
    color: '#15803D',
  },
  paymentHintUnpaid: {
    color: '#b45309',
  },
  performerHint: {
    fontSize: 12,
    color: TEXT_MUTED,
    marginBottom: 2,
  },
  invoiceCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 2,
    flexShrink: 0,
  },
  invoiceCtaText: {
    fontSize: 13,
    fontWeight: '700',
    color: PRIMARY,
  },
  markWorkerCta: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
    paddingVertical: 4,
  },
  markWorkerCtaText: {
    fontSize: 13,
    fontWeight: '700',
    color: PRIMARY,
  },
  assignOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  assignSheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 24,
    maxHeight: '70%',
  },
  assignTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: TEXT_DARK,
    marginBottom: 10,
  },
  assignHint: {
    fontSize: 13,
    color: TEXT_MUTED,
    marginBottom: 8,
  },
  assignRow: {
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#ddd',
  },
  assignRowText: {
    fontSize: 15,
    fontWeight: '600',
    color: PRIMARY,
  },
  paymentFilterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  paymentFilterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  paymentFilterChipActive: {
    backgroundColor: PRIMARY,
    borderColor: PRIMARY,
  },
  paymentFilterLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.92)',
  },
  paymentFilterLabelActive: {
    color: '#fff',
  },
  clientFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 8,
    gap: 8,
  },
  clientFilterText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: TEXT_DARK,
  },
  clientFilterClear: {
    fontSize: 13,
    fontWeight: '700',
    color: PRIMARY,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 4,
  },
  cardTitleWrap: {
    flex: 1,
    marginRight: 10,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: TEXT_DARK,
  },
  cardPlate: {
    fontSize: 12,
    color: TEXT_MUTED,
    marginTop: 2,
    letterSpacing: 0.4,
  },
  cardClient: {
    fontSize: 12,
    color: TEXT_DARK,
    marginTop: 4,
    fontWeight: '600',
  },
  cardServiceType: {
    fontSize: 13,
    color: PRIMARY,
    fontWeight: '600',
    marginTop: 2,
    marginBottom: 2,
  },
  cardPreferredVisit: {
    fontSize: 12,
    color: '#6D28D9',
    fontWeight: '600',
    marginTop: 2,
    marginBottom: 2,
    lineHeight: 17,
  },
  cardOfferSummary: {
    fontSize: 13,
    color: TEXT_DARK,
    marginTop: 4,
    fontWeight: '700',
  },
  cardDescription: {
    fontSize: 13,
    color: TEXT_MUTED,
    marginTop: 2,
    lineHeight: 18,
  },
  lifecyclePill: {
    maxWidth: 140,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  lifecyclePillText: {
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'center',
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  cardActionPrimary: {
    borderRadius: 8,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    gap: 8,
  },
  cardMeta: {
    flex: 1,
    fontSize: 12,
    color: TEXT_MUTED,
  },
  cardKm: {
    fontSize: 12,
    fontWeight: '700',
    color: TEXT_DARK,
  },
});
