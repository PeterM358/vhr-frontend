import React, { useEffect, useState, useMemo, useLayoutEffect, useRef, useCallback, useContext } from 'react';
import {
  View,
  Alert,
  ActivityIndicator,
  StyleSheet,
  Linking,
  Modal,
  Pressable,
  Image,
  Platform,
  ScrollView,
  Keyboard,
  InputAccessoryView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Card,
  Text,
  TextInput,
  Button,
  Switch,
  useTheme,
} from 'react-native-paper';
import { API_BASE_URL } from '../api/config';
import {
  getRepairById,
  getRepairParts,
  createRepairOperation,
  updateRepairOperation,
  deleteRepairOperation,
  startRepairOperation,
  completeRepairOperation,
  createRepairAssignment,
  deleteRepairAssignment,
  operationStatusLabel,
  addRepairPart,
  deleteRepairPart,
  updateRepairPart,
  issueRepairPartFromStock,
  issueAllRepairPartsFromStock,
  reverseRepairPartStockIssue,
  repairPartSourceLabel,
  updateRepair,
  getRelatedServiceHistory,
  requestOwnerLoggedRepairConfirmation,
  respondOwnerLoggedRepairConfirmation,
  respondRepairReschedule,
  counterRepairReschedule,
  shopRespondRepairReschedule,
  shopConfirmVehicleArrival,
  clientReportVehicleArrival,
  shopConfirmVehiclePickup,
  clientReportVehiclePickup,
  cancelScheduledAppointment,
  cancelOpenRepairRequest,
  uploadRepairMedia,
  deleteRepairMedia,
} from '../api/repairs';
import { getShopParts, prepareRepairPartsData } from '../api/parts';
import { listShopEmployees } from '../api/erp';
import { getMyShopProfiles } from '../api/profiles';
import { getOffersForRepair, bookOffer, unbookOffer, deleteOffer } from '../api/offers';
import { RepairsList } from '../components/shop/RepairsList';
import RepairOutcomePanel from '../components/client/RepairOutcomePanel';
import ClientAppHeader from '../components/client/ClientAppHeader';
import PartnerAppHeader from '../components/partner/PartnerAppHeader';
import ScreenBackground from '../components/ScreenBackground';
import { useScrollShadow } from '../hooks/useScrollShadow';
import { useReturnToBack, useGoBackOr, useRouteBackLabel, useHardwareBackHandler } from '../navigation/appNavBarBack';
import RepairMediaThumbnail from '../components/repair/RepairMediaThumbnail';
import { navigateToPartnerRepairOffer } from '../navigation/webNavigation';
import ShopWarehouseReceiveScreen from './ShopWarehouseReceiveScreen';
import { markRepairNotificationsRead } from '../api/notifications';
import { WebSocketContext } from '../context/WebSocketManager';
import {
  SCHEDULE_DAY_OFFSETS,
  SCHEDULE_TIME_SLOTS,
  applyDayOffset,
  applyTimeSlotToDate,
  formatSchedulePreview,
} from '../utils/scheduleSlotPicker';
import {
  isVehicleAtShop,
  isUpcomingAppointment,
  isStaleMissedAppointment,
  clientReportedArrival,
  getVisitDisplayText,
  canCancelAppointment,
} from '../utils/repairArrival';
import AppCard from '../components/ui/AppCard';
import FloatingCard from '../components/ui/FloatingCard';
import RelatedServiceHistoryCard from '../components/repair/RelatedServiceHistoryCard';
import {
  createVehicleAccessRequest,
  getVehicleAccessRequest,
} from '../api/vehicleAccess';
import StatusBadge from '../components/ui/StatusBadge';
import { COLORS } from '../constants/colors';
import { useTranslation, translateRepairStatus, t as translate } from '../i18n';
import { translateRepairTypeLabel } from '../utils/translateShopTypeLabels';
import { formatDurationMinutes } from '../utils/laborDuration';
import { getOperationIcon } from '../icons/operationIconRegistry';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import * as ImagePicker from 'expo-image-picker';
import {
  formatOwnerLoggedTrustLabel,
  formatServiceRecordProvider,
  ownerLoggedConfirmationStatus,
} from '../utils/serviceRecordProvider';
import { DEFAULT_CURRENCY, formatMoneyAmount } from '../constants/currency';
import { formatOfferPrimaryPrice, formatOfferPricingLines } from '../utils/offerPricing';
import { getPartnerRequestGuide } from '../utils/partnerRepairLifecycle';
import {
  analyzeFinalizeKilometers,
  hasOdometerPhotoAttachment,
  repairHasOdometerEvidence,
  parseOdometerKm,
  resolveEffectiveFinalizeKm,
  suggestFinalizeKm,
  initialFinalKilometersInput,
} from '../utils/finalizeMileageValidation';
import { pickOdometerPhotoAttachment } from '../utils/pickDocumentFile';
import { uploadRepairDocument } from '../api/documents';
import { confirmMessage, showMessage } from '../utils/crossPlatformAlert';
import { messageFromApiError } from '../utils/apiErrorMessage';
import { safeError } from '../utils/logger';
import { createServiceMenuItem, getPartsExport, getServiceMenu, updateServiceMenuItem } from '../api/serviceMenu';
import OperationTypePickerSheet from '../components/repair/OperationTypePickerSheet';
import { buildOperationTypePickerOptions } from '../utils/operationTypePickerOptions';
import { presentPartsExportShareSheet } from '../utils/partsExportShare';
import { computePartsTotals } from '../utils/repairPartsTotals';
import { resolveRepairDisplayTotal } from '../utils/repairDisplayTotal';
import {
  readShopMemberships,
  shopCapabilityEnabled,
  shopHasPermission,
  shopMembershipFor,
} from '../utils/shopErpAccess';
import { STORAGE_KEYS } from '../constants/storageKeys';
import FinalizeOdometerEvidenceSheet from '../components/repair/FinalizeOdometerEvidenceSheet';
import { WizardEngine } from '../wizard';
import { createShopRepairWizardAdapter } from '../wizard/adapters/shopRepairWizardAdapter';
import { SHOP_REPAIR_WIZARD_STEPS } from './repair/ShopRepairWizardSteps';
import RepairInvoicingCard from '../components/shop/RepairInvoicingCard';

function resolveEffectiveServiceTypeId(finalRepairTypeId, repair) {
  const fromForm = String(finalRepairTypeId || '').trim();
  if (fromForm) return fromForm;
  if (repair?.final_repair_type != null && repair.final_repair_type !== '') {
    return String(repair.final_repair_type);
  }
  if (repair?.repair_type != null && repair.repair_type !== '') {
    return String(repair.repair_type);
  }
  return '';
}

function isClosedOperationStatus(status) {
  const normalized = String(status || '').toLowerCase();
  return normalized === 'cancelled' || normalized === 'declined';
}

function operationCanHardDelete(operation, repairParts = []) {
  const status = String(operation?.status || '').toLowerCase();
  if (status === 'completed') return false;
  if (status === 'in_progress' || status === 'waiting_parts') return false;
  if (isClosedOperationStatus(status)) return true;
  const partsCount = Number(operation?.parts_count);
  const laborCount = Number(operation?.labor_count);
  const assignmentCount = Array.isArray(operation?.assigned_mechanics)
    ? operation.assigned_mechanics.length
    : 0;
  const linkedParts = Number.isFinite(partsCount)
    ? partsCount
    : repairParts.filter((part) => Number(part.service_order_operation_id) === Number(operation?.id)).length;
  return linkedParts === 0 && (Number.isFinite(laborCount) ? laborCount : 0) === 0 && assignmentCount === 0;
}

function formatEvidenceLevel(level) {
  if (!level) return null;
  const k = String(level).toLowerCase();
  const map = {
    owner_entered: 'Owner entered',
    owner_with_photos: 'Owner with photos',
    receipt_attached: 'Receipt attached',
    service_center_confirmed: 'Service center confirmed',
    platform_invoice_linked: 'Platform invoice linked',
    inventory_stock_linked: 'Inventory stock linked',
    later_inspection_confirmed: 'Later inspection confirmed',
    disputed: 'Disputed',
    admin_verified: 'Admin verified',
    imported_document: 'Imported document',
    external_import: 'External import',
  };
  return map[k] || String(level).replace(/_/g, ' ');
}

function hasOdometerEvidenceAvailable(repair, pendingPhoto) {
  return Boolean(
    pendingPhoto ||
      hasOdometerPhotoAttachment(repair?.documents) ||
      repairHasOdometerEvidence(repair)
  );
}

function formatPaymentStatus(status, translateFn = translate) {
  if (!status) return '—';
  const key = String(status);
  const map = {
    unpaid: translateFn(
      'repairs.detail.paymentDueOnPickup',
      null,
      'Will pay on pickup'
    ),
    partially_paid: translateFn('repairs.detail.paymentPartiallyPaid', null, 'Partially paid'),
    paid: translateFn('repairs.detail.paymentPaid', null, 'Paid'),
    included_in_invoice: translateFn(
      'repairs.detail.paymentIncludedInInvoice',
      null,
      'Included in invoice'
    ),
  };
  return map[key] || key.replace(/_/g, ' ');
}

/**
 * Finalize / ongoing chips = settlement *plan*, not “money already cleared”
 * (except deposit = partial cash already in the shop).
 * True `paid` is set on pickup confirm or when staff mark settled later.
 */
function getPaymentStatusOptions(translateFn = translate) {
  return [
    {
      value: 'unpaid',
      label: translateFn(
        'repairs.detail.paymentDueOnPickup',
        null,
        'Will pay on pickup'
      ),
      hint: translateFn(
        'repairs.detail.paymentDueOnPickupHint',
        null,
        'Retail default — collect the balance when the vehicle is handed over'
      ),
    },
    {
      value: 'included_in_invoice',
      label: translateFn('repairs.detail.paymentMonthlyInvoice', null, 'Monthly invoice'),
      hint: translateFn(
        'repairs.detail.paymentMonthlyInvoiceHint',
        null,
        'Fleet / company — stack jobs and invoice at period end (replaces a bare Unpaid)'
      ),
    },
    {
      value: 'partially_paid',
      label: translateFn('repairs.detail.paymentPartialDeposit', null, 'Deposit received'),
      hint: translateFn(
        'repairs.detail.paymentPartialDepositHint',
        null,
        'Customer already paid a deposit to the shop; balance still due'
      ),
    },
  ];
}

function formatHistoryDate(raw) {
  if (raw == null || raw === '') return null;
  try {
    return new Date(raw).toLocaleString();
  } catch {
    return null;
  }
}

function normalizeRepairMedia(repair) {
  const raw =
    repair?.repair_media ||
    repair?.media ||
    repair?.files ||
    repair?.repair_files ||
    [];
  if (!Array.isArray(raw)) return [];
  return raw;
}

function mediaUrl(item) {
  return item?.file || item?.url || item?.uri || item?.image || item?.thumbnail || null;
}

function normalizeMediaType(item) {
  const explicit = String(item?.media_type || item?.type || '').toLowerCase();
  if (explicit) return explicit;
  const url = String(mediaUrl(item) || '').toLowerCase();
  if (/\.(mp4|mov|webm)(\?|$)/.test(url)) return 'video';
  if (/\.(jpg|jpeg|png|webp|gif)(\?|$)/.test(url)) return 'image';
  return '';
}

function parseApiErrorMessage(error, fallback = 'Request failed.') {
  return messageFromApiError(error, fallback);
}

export default function RepairDetailScreen({ route, navigation }) {
  const { t, locale } = useTranslation();
  const insets = useSafeAreaInsets();
  const { returnTo } = route.params || {};
  const repairId = useMemo(() => {
    const id = Number(route.params?.repairId);
    return Number.isFinite(id) ? id : null;
  }, [route.params?.repairId]);
  const { scrolled, onScroll, scrollEventThrottle } = useScrollShadow();
  const backLabel = useRouteBackLabel(route);
  const returnParams = useMemo(() => {
    if (returnTo !== 'RepairsList' && returnTo !== 'ClientRepairs') return undefined;
    const tab = route.params?.initialTab || route.params?.statusFilter || route.params?.tab;
    return tab ? { initialTab: tab } : undefined;
  }, [returnTo, route.params?.initialTab, route.params?.statusFilter, route.params?.tab]);
  const handleBack = useReturnToBack(navigation, returnTo, backLabel, returnParams);
  const fallbackBack = useGoBackOr(navigation);
  const onBack = returnTo || route.params?.backLabel || route.params?.backLabelKey ? handleBack : fallbackBack;
  useHardwareBackHandler(onBack);
  const { setNotifications, refreshUnreadFromRest } = useContext(WebSocketContext);
  const theme = useTheme();
  const shopRepairWizardAdapter = useMemo(
    () => createShopRepairWizardAdapter(repairId),
    [repairId]
  );

  const [repair, setRepair] = useState(null);
  const [repairParts, setRepairParts] = useState([]);
  const [operations, setOperations] = useState([]);
  const [operationsExpanded, setOperationsExpanded] = useState({});
  const [operationActionId, setOperationActionId] = useState(null);
  const [opLaborDrafts, setOpLaborDrafts] = useState({});
  const [opLaborSavingId, setOpLaborSavingId] = useState(null);
  const [opLaborFocusedId, setOpLaborFocusedId] = useState(null);
  const OP_LABOR_ACCESSORY_ID = 'veversalOpLaborDone';
  /** Default on: writing labor also updates ShopServiceMenuItem price list. */
  const [opLaborSyncPriceList, setOpLaborSyncPriceList] = useState(true);
  /** Inline from–to drafts when a type has no price-list labor yet. */
  const [opMenuPriceDrafts, setOpMenuPriceDrafts] = useState({});
  const [opMenuPriceSavingId, setOpMenuPriceSavingId] = useState(null);
  const autoDefaultOpAttemptedRef = useRef(false);
  /** Inline warehouse receive (invoice → stock) without leaving the repair wizard. */
  const [warehouseReceiveOpen, setWarehouseReceiveOpen] = useState(false);
  const warehouseReceiveRef = useRef(null);
  const [shopEmployees, setShopEmployees] = useState([]);
  const [shopUsesWorkforce, setShopUsesWorkforce] = useState(false);
  const [assignPickerOpId, setAssignPickerOpId] = useState(null);
  const [assignPickerEmployeeId, setAssignPickerEmployeeId] = useState('');
  const [assignPickerQuery, setAssignPickerQuery] = useState('');
  const [assignSaving, setAssignSaving] = useState(false);
  const [selectedParts, setSelectedParts] = useState([]);
  const [availableShopParts, setAvailableShopParts] = useState([]);
  const [newPart, setNewPart] = useState({
    shopPartId: '',
    quantity: '1',
    price: '',
    note: '',
  });
  const [shopDescription, setShopDescription] = useState('');

  const [loading, setLoading] = useState(true);
  const [isShop, setIsShop] = useState(false);
  const [currentUserId, setCurrentUserId] = useState(null);
  const [shopProfileId, setShopProfileId] = useState(null);
  const [shopUsesInventory, setShopUsesInventory] = useState(false);
  const [canIssueStock, setCanIssueStock] = useState(false);
  const [issuingPartId, setIssuingPartId] = useState(null);
  const [reversingPartId, setReversingPartId] = useState(null);
  const [editDescription, setEditDescription] = useState('');
  const [finalKilometers, setFinalKilometers] = useState('');
  const [laborPrice, setLaborPrice] = useState('');
  const [partsPrice, setPartsPrice] = useState('');
  const [totalPrice, setTotalPrice] = useState('');
  const [currency, setCurrency] = useState(DEFAULT_CURRENCY);
  const [pendingOdometerPhoto, setPendingOdometerPhoto] = useState(null);
  const [finalizeKmError, setFinalizeKmError] = useState('');
  const [finalizeTypeError, setFinalizeTypeError] = useState('');
  const [odometerEvidenceSheet, setOdometerEvidenceSheet] = useState(null);
  const [odometerDiscrepancyNote, setOdometerDiscrepancyNote] = useState('');
  const [odometerSheetFinalizing, setOdometerSheetFinalizing] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState('unpaid');
  const [paymentStatusSaving, setPaymentStatusSaving] = useState(false);
  const [warrantyMonths, setWarrantyMonths] = useState('');
  const totalManuallyEditedRef = useRef(false);
  const laborManuallyEditedRef = useRef(false);
  const partsManuallyEditedRef = useRef(false);
  const [offers, setOffers] = useState([]);
  const [repairTypes, setRepairTypes] = useState([]);
  const [shopProfile, setShopProfile] = useState(null);
  const [shopServiceMenu, setShopServiceMenu] = useState([]);
  const [operationTypePickerVisible, setOperationTypePickerVisible] = useState(false);
  const [operationTypePickerMode, setOperationTypePickerMode] = useState('create');
  const [operationTypePickerTargetId, setOperationTypePickerTargetId] = useState(null);
  const [operationTypePickerSelectedId, setOperationTypePickerSelectedId] = useState('');
  const [finalRepairTypeId, setFinalRepairTypeId] = useState('');
  const [selectedImageUri, setSelectedImageUri] = useState(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [requestingConfirmation, setRequestingConfirmation] = useState(false);
  const [respondingConfirmation, setRespondingConfirmation] = useState(false);
  const [respondingReschedule, setRespondingReschedule] = useState(false);
  const [partsExportExtra, setPartsExportExtra] = useState('');
  const [partsSupplierExpanded, setPartsSupplierExpanded] = useState(false);
  /** Done shop record: bulky sections start collapsed to reduce scroll. */
  const [doneOperationsSectionExpanded, setDoneOperationsSectionExpanded] = useState(false);
  const [doneCompletionInfoExpanded, setDoneCompletionInfoExpanded] = useState(false);
  const [doneInvoicingExpanded, setDoneInvoicingExpanded] = useState(false);
  const [doneServiceRecordExpanded, setDoneServiceRecordExpanded] = useState(false);
  const [exportingParts, setExportingParts] = useState(false);
  const [counterModalVisible, setCounterModalVisible] = useState(false);
  const [counterDate, setCounterDate] = useState(() => applyDayOffset(new Date(), 1, new Date()));
  const [counterTimeSlot, setCounterTimeSlot] = useState('09:00');
  const [counterDayOffset, setCounterDayOffset] = useState(1);
  const [counterNote, setCounterNote] = useState('');
  const [submittingCounter, setSubmittingCounter] = useState(false);
  const [respondingArrival, setRespondingArrival] = useState(false);
  const [respondingPickup, setRespondingPickup] = useState(false);
  const [cancelingAppointment, setCancelingAppointment] = useState(false);
  const [cancelingRequest, setCancelingRequest] = useState(false);
  const [relatedServiceHistory, setRelatedServiceHistory] = useState(null);
  const [relatedHistoryLoading, setRelatedHistoryLoading] = useState(false);
  const [historyAccessRequest, setHistoryAccessRequest] = useState(null);
  const [requestingHistoryAccess, setRequestingHistoryAccess] = useState(false);

  const navTitle = useMemo(() => {
    if (!repair) return t('repairs.detail.navRepairDetails');
    const st = String(repair.status || '').toLowerCase();
    if (st === 'open') {
      if (repair.scheduled_start) return t('repairs.detail.navBooking');
      return t('repairs.detail.navRequest');
    }
    if (st === 'done') return t('repairs.detail.serviceRecordTitle');
    if (st === 'ongoing') return t('repairs.detail.navRepair');
    return t('repairs.detail.navRepairDetails');
  }, [repair, t]);

  const formatSumTotal = (labor, parts) => {
    const sum = (labor ?? 0) + (parts ?? 0);
    return Number.isInteger(sum) ? String(sum) : sum.toFixed(2);
  };

  const syncTotalFromLaborParts = useCallback((nextLabor, nextParts) => {
    if (totalManuallyEditedRef.current) return;
    const lStr = String(nextLabor ?? '').trim();
    const pStr = String(nextParts ?? '').trim();
    if (!lStr && !pStr) {
      setTotalPrice('');
      return;
    }
    const labor = lStr ? parseFloat(lStr) : 0;
    const parts = pStr ? parseFloat(pStr) : 0;
    if (!Number.isFinite(labor) || !Number.isFinite(parts)) return;
    setTotalPrice(formatSumTotal(labor, parts));
  }, []);

  const handleLaborChange = useCallback(
    (text) => {
      laborManuallyEditedRef.current = true;
      setLaborPrice(text);
      syncTotalFromLaborParts(text, partsPrice);
    },
    [partsPrice, syncTotalFromLaborParts]
  );

  const handlePartsChange = useCallback(
    (text) => {
      partsManuallyEditedRef.current = true;
      setPartsPrice(text);
      syncTotalFromLaborParts(laborPrice, text);
    },
    [laborPrice, syncTotalFromLaborParts]
  );

  const handleTotalChange = useCallback((text) => {
    totalManuallyEditedRef.current = true;
    setTotalPrice(text);
  }, []);

  const applyFinancialFieldsFromRepair = useCallback((repairData) => {
    if (!repairData) return;
    laborManuallyEditedRef.current = repairData.labor_price != null;
    partsManuallyEditedRef.current = repairData.parts_price != null;
    totalManuallyEditedRef.current = repairData.total_price != null;

    const derivedLabor =
      repairData.total_labor_customer != null ? parseFloat(repairData.total_labor_customer) : null;
    const derivedParts =
      repairData.total_parts_customer != null ? parseFloat(repairData.total_parts_customer) : null;
    const derivedGrand =
      repairData.total_repair_customer != null ? parseFloat(repairData.total_repair_customer) : null;

    if (repairData.labor_price != null) {
      setLaborPrice(String(repairData.labor_price));
    } else if (derivedLabor != null && derivedLabor > 0) {
      setLaborPrice(String(derivedLabor));
    } else {
      setLaborPrice('');
    }

    if (repairData.parts_price != null) {
      setPartsPrice(String(repairData.parts_price));
    } else if (derivedParts != null && derivedParts > 0) {
      setPartsPrice(String(derivedParts));
    } else {
      setPartsPrice('');
    }

    if (repairData.total_price != null) {
      setTotalPrice(String(repairData.total_price));
    } else if (derivedGrand != null && derivedGrand > 0) {
      setTotalPrice(String(derivedGrand));
    } else if (derivedLabor != null || derivedParts != null) {
      const labor = Number.isFinite(derivedLabor) ? derivedLabor : 0;
      const parts = Number.isFinite(derivedParts) ? derivedParts : 0;
      if (labor > 0 || parts > 0) {
        setTotalPrice(formatSumTotal(labor, parts));
      } else {
        setTotalPrice('');
      }
    } else {
      setTotalPrice('');
    }
  }, []);

  const runFinalizeMileageGate = useCallback(
    async (parsedFinalKilometers) => {
      const priorMax = repair?.prior_max_odometer_km;
      const analysis = analyzeFinalizeKilometers(parsedFinalKilometers, priorMax);
      if (analysis.ok) {
        setFinalizeKmError('');
        return { proceed: true, jumpAcknowledged: false };
      }
      if (hasOdometerEvidenceAvailable(repair, pendingOdometerPhoto)) {
        setFinalizeKmError('');
        return { proceed: true, jumpAcknowledged: true };
      }
      setFinalizeKmError(analysis.message);
      return {
        proceed: false,
        needsEvidenceSheet: true,
        analysis,
        km: parsedFinalKilometers,
      };
    },
    [repair, pendingOdometerPhoto]
  );

  const handlePickDashboardPhoto = useCallback(async () => {
    try {
      const attachment = await pickOdometerPhotoAttachment();
      if (attachment) {
        setPendingOdometerPhoto(attachment);
        setFinalizeKmError('');
      }
    } catch (err) {
      showMessage(
        t('common.error', null, 'Something went wrong'),
        err.message || t('repairs.detail.couldNotPickDashboardPhoto', null, 'Could not pick dashboard photo.')
      );
    }
  }, [t]);

  const handleUpdateRepair = async ({
    finalize = false,
    showSuccessAlert = true,
    mileageLargeJumpAcknowledged = false,
    skipMileageGate = false,
    odometerNote = '',
    partsOverride = null,
    laborPriceOverride = undefined,
    partsPriceOverride = undefined,
    totalPriceOverride = undefined,
  } = {}) => {
    if (repair.status === 'done') {
      Alert.alert(t('repairs.detail.completedCannotEdit', null, 'This repair is completed and can no longer be edited.'));
      return false;
    }
    const partsToSend = partsOverride ?? (selectedParts.length > 0 ? selectedParts : repairParts);
    const partsTotals = computePartsTotals(partsToSend);
    const laborPriceForSave =
      laborPriceOverride !== undefined ? laborPriceOverride : laborPrice;
    const partsPriceForSave =
      partsPriceOverride !== undefined ? partsPriceOverride : partsPrice;
    const totalPriceForSave =
      totalPriceOverride !== undefined ? totalPriceOverride : totalPrice;
    try {
      if (finalize) {
        const effectiveTypeId = resolveEffectiveServiceTypeId(finalRepairTypeId, repair);
        if (!effectiveTypeId) {
          const msg = t('repairs.detail.selectFinalServiceType', null, 'Select the final service type before completing this repair.');
          setFinalizeTypeError(msg);
          showMessage(t('repairs.detail.serviceTypeRequiredTitle', null, 'Service type required'), msg);
          return false;
        }
        setFinalizeTypeError('');
      }

      if (finalize && !skipMileageGate) {
        const effectiveKm = resolveEffectiveFinalizeKm(finalKilometers, repair);
        if (effectiveKm == null) {
          const msg = t('repairs.detail.enterFinalKilometers', null, 'Enter the final vehicle kilometers before completing this repair.');
          setFinalizeKmError(msg);
          setOdometerEvidenceSheet({
            visible: true,
            analysis: { blocked: false, message: msg, requiresOdometerEvidence: false },
            km: null,
          });
          return false;
        }
        const gate = await runFinalizeMileageGate(effectiveKm);
        if (!gate.proceed) {
          if (gate.needsEvidenceSheet) {
            setOdometerEvidenceSheet({
              visible: true,
              analysis: gate.analysis,
              km: gate.km,
            });
          }
          return false;
        }
        if (gate.jumpAcknowledged) {
          mileageLargeJumpAcknowledged = true;
        }
      }

      const token = await AsyncStorage.getItem('@access_token');
      const shopProfileId = await AsyncStorage.getItem('@current_shop_id');
      const { repairPartsData, newShopParts } = await prepareRepairPartsData(
        token,
        shopProfileId,
        partsToSend,
        availableShopParts
      );
      setAvailableShopParts(newShopParts);

      const body = {
        description: editDescription,
        shop_description: shopDescription,
      };
      // On finalize, never send an empty parts array — that deletes JobMaterialLine
      // rows when the FE list failed to remap (parts_price sum can remain orphaned).
      // Omit the field so the backend leaves existing lines untouched.
      if (!(finalize && (!repairPartsData || repairPartsData.length === 0))) {
        body.repair_parts_data = repairPartsData;
      }
      const noteText = String(odometerNote || odometerDiscrepancyNote || '').trim();
      if (noteText) {
        const noteLine = `Odometer note: ${noteText}`;
        body.shop_description = [String(shopDescription || '').trim(), noteLine].filter(Boolean).join('\n');
      }
      const parsedFinalRepairTypeId = String(finalRepairTypeId || '').trim()
        ? parseInt(finalRepairTypeId, 10)
        : null;
      const effectiveTypeIdForSave = resolveEffectiveServiceTypeId(finalRepairTypeId, repair);
      if (parsedFinalRepairTypeId != null && !Number.isNaN(parsedFinalRepairTypeId)) {
        body.final_repair_type = parsedFinalRepairTypeId;
      } else if (effectiveTypeIdForSave) {
        const parsedEffective = parseInt(effectiveTypeIdForSave, 10);
        if (!Number.isNaN(parsedEffective)) {
          body.final_repair_type = parsedEffective;
        }
      } else if (parsedFinalRepairTypeId === null) {
        body.final_repair_type = null;
      }
      const parsedLaborPrice = String(laborPriceForSave || '').trim()
        ? parseFloat(laborPriceForSave)
        : null;
      const parsedPartsPrice = partsToSend.length
        ? partsTotals.partsSum
        : String(partsPriceForSave || '').trim()
          ? parseFloat(partsPriceForSave)
          : null;
      let parsedTotalPrice = String(totalPriceForSave || '').trim()
        ? parseFloat(totalPriceForSave)
        : null;
      const laborNum = Number.isFinite(parsedLaborPrice) ? parsedLaborPrice : 0;
      const partsNum = Number.isFinite(parsedPartsPrice) ? parsedPartsPrice : 0;
      if (!totalManuallyEditedRef.current) {
        if (partsToSend.length > 0 || parsedLaborPrice != null || parsedPartsPrice != null) {
          parsedTotalPrice = Math.round((laborNum + partsNum) * 100) / 100;
        }
      } else if (
        (parsedTotalPrice === null || Number.isNaN(parsedTotalPrice)) &&
        (parsedLaborPrice != null || parsedPartsPrice != null)
      ) {
        parsedTotalPrice = Math.round((laborNum + partsNum) * 100) / 100;
      }
      const parsedFinalKilometers =
        parseOdometerKm(finalKilometers) ?? suggestFinalizeKm(repair);
      if (parsedFinalKilometers != null) {
        body.final_kilometers = parsedFinalKilometers;
      }
      if (parsedLaborPrice === null || !Number.isNaN(parsedLaborPrice)) {
        body.labor_price = parsedLaborPrice;
      }
      if (parsedPartsPrice === null || !Number.isNaN(parsedPartsPrice)) {
        body.parts_price = parsedPartsPrice;
      }
      if (parsedTotalPrice === null || !Number.isNaN(parsedTotalPrice)) {
        body.total_price = parsedTotalPrice;
      }
      body.currency = DEFAULT_CURRENCY;
      body.payment_status = paymentStatus || 'unpaid';
      const parsedWarrantyMonths = String(warrantyMonths || '').trim()
        ? parseInt(warrantyMonths, 10)
        : null;
      if (!Number.isNaN(parsedWarrantyMonths)) {
        body.warranty_months = parsedWarrantyMonths;
      }
      if (finalize) {
        body.status = 'done';
        if (mileageLargeJumpAcknowledged) {
          body.mileage_large_jump_acknowledged = true;
        }
      }

      if (pendingOdometerPhoto && repair?.vehicle) {
        await uploadRepairDocument(token, repair.vehicle, repairId, pendingOdometerPhoto, {
          document_type: pendingOdometerPhoto.documentType,
          title: pendingOdometerPhoto.title || t('repairs.detail.odometerPhoto', null, 'Odometer photo'),
          notes: noteText || undefined,
          currency: DEFAULT_CURRENCY,
        });
        setPendingOdometerPhoto(null);
      }

      // Add ≠ stock deduct. Issue warehouse BEFORE status=done (issue is blocked on done).
      if (finalize) {
        const { status: _doneStatus, ...preFinalizeBody } = body;
        await updateRepair(token, repairId, preFinalizeBody);
        const stockResult = await autoIssueUnissuedStockParts(token);
        if (stockResult.failed > 0) {
          await refreshRepair();
          await refreshParts();
          showMessage(
            t('repairs.detail.stockIssueFailedTitle', null, 'Stock issue failed'),
            t(
              'repairs.detail.finalizeBlockedStockIssue',
              {
                detail: stockResult.errors[0] || '',
              },
              `Parts are on the repair but warehouse stock could not be deducted (${stockResult.errors[0] || 'error'}). Fix Issue from stock, then finalize again.`
            )
          );
          return false;
        }
        await updateRepair(token, repairId, body);
      } else {
        await updateRepair(token, repairId, body);
        await autoIssueUnissuedStockParts(token);
      }
      await refreshRepair();
      await refreshParts();
      if (showSuccessAlert) {
        if (finalize) {
          showMessage(
            t('repairs.detail.repairCompletedNotifyTitle', null, 'Repair completed'),
            t('repairs.detail.repairCompletedNotifyBody', null, 'The client was notified that the vehicle is ready for pickup.'),
            { variant: 'success' }
          );
        } else {
          showMessage(t('repairs.detail.savedTitle', null, 'Saved'), t('repairs.detail.repairProgressSaved', null, 'Repair progress saved successfully.'));
        }
      }
      setFinalizeKmError('');
      setFinalizeTypeError('');
      setOdometerEvidenceSheet(null);
      setOdometerDiscrepancyNote('');
      return true;
    } catch (err) {
      console.error('❌ Update Error:', err);
      const message = parseApiErrorMessage(err, t('repairs.detail.failedUpdateRepair', null, 'Failed to update repair'));
      if (/odometer|kilometer|\bkm\b/i.test(message)) {
        setFinalizeKmError(message);
        const effectiveKm = resolveEffectiveFinalizeKm(finalKilometers, repair);
        const analysis = analyzeFinalizeKilometers(effectiveKm, repair?.prior_max_odometer_km);
        setOdometerEvidenceSheet({
          visible: true,
          analysis: analysis.ok
            ? { blocked: true, message, requiresOdometerEvidence: true }
            : analysis,
          km: effectiveKm,
        });
        setOdometerSheetFinalizing(false);
        return false;
      }
      if (/service type|final_repair_type|repair_type/i.test(message)) {
        setFinalizeTypeError(message);
      }
      showMessage(t('common.error', null, 'Something went wrong'), message);
      setOdometerSheetFinalizing(false);
      return false;
    }
  };

  useEffect(() => {
    if (repairId == null) {
      setLoading(false);
      return undefined;
    }

    const loadData = async () => {
      const token = await AsyncStorage.getItem('@access_token');
      const shopFlag = await AsyncStorage.getItem('@is_shop');
      const storedUserId = await AsyncStorage.getItem('@user_id');
      setIsShop(shopFlag === 'true');
      setCurrentUserId(storedUserId ? Number(storedUserId) : null);

      // Fetch shop profile id if isShop
      let parsedShopId = null;
      if (shopFlag === 'true') {
        const currentShopId = await AsyncStorage.getItem('@current_shop_id');
        parsedShopId = parseInt(currentShopId, 10);
        setShopProfileId(parsedShopId);
        const memberships = await readShopMemberships();
        let profile = null;
        // Live shop row first — AsyncStorage often lags the “Закачане по ремонти” toggle,
        // which hid Assign worker on done repairs even after a hard refresh.
        try {
          if (token && Number.isFinite(parsedShopId)) {
            const oneRes = await fetch(
              `${API_BASE_URL}/api/profiles/shop-profiles/${parsedShopId}/`,
              { headers: { Authorization: `Bearer ${token}` } }
            );
            if (oneRes.ok) {
              profile = await oneRes.json();
            }
          }
          if (!profile) {
            const fresh = await getMyShopProfiles();
            const list = Array.isArray(fresh)
              ? fresh
              : Array.isArray(fresh?.results)
                ? fresh.results
                : [];
            await AsyncStorage.setItem(STORAGE_KEYS.SHOP_PROFILES, JSON.stringify(list));
            profile = list.find((row) => Number(row.id) === parsedShopId) || null;
          } else {
            // Single-shop GET already succeeded — refresh list cache without a second list round-trip.
            try {
              const profilesRaw = await AsyncStorage.getItem(STORAGE_KEYS.SHOP_PROFILES);
              const list = profilesRaw ? JSON.parse(profilesRaw) : [];
              const rows = Array.isArray(list) ? list : [];
              const merged = rows.map((row) =>
                Number(row.id) === Number(profile.id) ? { ...row, ...profile } : row
              );
              if (!merged.some((row) => Number(row.id) === Number(profile.id))) {
                merged.push(profile);
              }
              await AsyncStorage.setItem(STORAGE_KEYS.SHOP_PROFILES, JSON.stringify(merged));
            } catch {
              /* cache warm is best-effort */
            }
          }
        } catch {
          const profilesRaw = await AsyncStorage.getItem(STORAGE_KEYS.SHOP_PROFILES);
          if (profilesRaw) {
            try {
              const profiles = JSON.parse(profilesRaw);
              profile = profiles.find((row) => Number(row.id) === parsedShopId) || null;
            } catch {
              profile = null;
            }
          }
        }
        setShopProfile(profile);
        const membership = shopMembershipFor(memberships, parsedShopId);
        const workforceOn = shopCapabilityEnabled(profile, 'uses_employee_time_tracking');
        setShopUsesInventory(shopCapabilityEnabled(profile, 'uses_inventory'));
        setShopUsesWorkforce(workforceOn);
        setCanIssueStock(shopHasPermission(membership, 'move_stock'));
        if (workforceOn && token) {
          try {
            const empPayload = await listShopEmployees(token, parsedShopId);
            setShopEmployees(Array.isArray(empPayload) ? empPayload : empPayload?.results || []);
          } catch {
            setShopEmployees([]);
          }
        } else {
          setShopEmployees([]);
        }
      } else {
        setShopProfileId(null);
        setShopProfile(null);
        setShopServiceMenu([]);
        setShopUsesInventory(false);
        setShopUsesWorkforce(false);
        setShopEmployees([]);
        setCanIssueStock(false);
      }

      try {
        let repairData;
        let repairTypesData = [];
        let serviceMenuData = [];
        let loadedRepairParts = [];
        if (shopFlag === 'true') {
          // Repair first — done jobs skip catalog/shop-parts/offers fan-out.
          repairData = await getRepairById(token, repairId);
          const isDoneRepair = String(repairData?.status || '').toLowerCase() === 'done';
          const embeddedParts = Array.isArray(repairData?.repair_parts)
            ? repairData.repair_parts
            : null;
          const [partsData, shopPartsData, repairTypesRes, serviceMenuRes] = await Promise.all([
            // Detail already embeds repair_parts — avoid a second parts/ round-trip (+ CORS).
            embeddedParts
              ? Promise.resolve(embeddedParts)
              : getRepairParts(token, repairId).catch(() => []),
            isDoneRepair ? Promise.resolve([]) : getShopParts(token),
            isDoneRepair
              ? Promise.resolve({ ok: false })
              : fetch(`${API_BASE_URL}/api/repairs/types/`, {
                  headers: { Authorization: `Bearer ${token}` },
                }),
            isDoneRepair || !Number.isFinite(parsedShopId)
              ? Promise.resolve([])
              : getServiceMenu(token, parsedShopId).catch(() => []),
          ]);
          loadedRepairParts = Array.isArray(partsData) ? partsData : [];
          if (repairTypesRes?.ok) {
            repairTypesData = await repairTypesRes.json();
          }
          serviceMenuData = Array.isArray(serviceMenuRes) ? serviceMenuRes : [];
          setRepairParts(loadedRepairParts);
          setAvailableShopParts(Array.isArray(shopPartsData) ? shopPartsData : []);
        } else {
          repairData = await getRepairById(token, repairId);
          loadedRepairParts = Array.isArray(repairData.repair_parts) ? repairData.repair_parts : [];
          setRepairParts(loadedRepairParts);
        }

        setRepair(repairData);
        const loadedOperations = Array.isArray(repairData.operations) ? repairData.operations : [];
        setOperations(loadedOperations);
        if (shopFlag === 'true' && String(repairData?.status || '').toLowerCase() !== 'done') {
          const emptyClosed = loadedOperations.filter(
            (op) => isClosedOperationStatus(op.status) && operationCanHardDelete(op, loadedRepairParts)
          );
          if (emptyClosed.length > 0) {
            await Promise.all(
              emptyClosed.map((op) => deleteRepairOperation(token, repairId, op.id).catch(() => null))
            );
            const refreshed = await getRepairById(token, repairId);
            setRepair(refreshed);
            setOperations(Array.isArray(refreshed.operations) ? refreshed.operations : []);
            repairData = refreshed;
          }
        }
        setEditDescription(repairData.description || '');
        setShopDescription(repairData.shop_description || '');
        setFinalKilometers(initialFinalKilometersInput(repairData));
        applyFinancialFieldsFromRepair(repairData);
        setCurrency(repairData.currency || DEFAULT_CURRENCY);
        setPaymentStatus(repairData.payment_status || 'unpaid');
        setWarrantyMonths(repairData.warranty_months != null ? String(repairData.warranty_months) : '');
        setFinalRepairTypeId(
          repairData.final_repair_type != null
            ? String(repairData.final_repair_type)
            : repairData.repair_type != null
              ? String(repairData.repair_type)
              : ''
        );
        setRepairTypes(Array.isArray(repairTypesData) ? repairTypesData : []);
        setShopServiceMenu(serviceMenuData);
        // Offers matter for open/ongoing; skip on done to cut another round-trip.
        if (String(repairData?.status || '').toLowerCase() !== 'done') {
          const offersData = await getOffersForRepair(token, repairId);
          setOffers(offersData);
        } else {
          setOffers([]);
        }

      } catch (error) {
        console.error(error);
        Alert.alert(t('repairs.detail.errorTitle', null, 'Error'), t('repairs.detail.failedLoadRepair', null, 'Failed to load repair data.'));
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [repairId]);

  useEffect(() => {
    let cancelled = false;

    const loadRelatedHistory = async () => {
      if (!isShop || !repair?.id) {
        setRelatedServiceHistory(null);
        return;
      }
      const hasAccess =
        repair.shop_data_access_scope ||
        Boolean(String(repair.vehicle_license_plate || '').trim());
      if (!hasAccess) {
        setRelatedServiceHistory(null);
        return;
      }

      setRelatedHistoryLoading(true);
      try {
        const token = await AsyncStorage.getItem('@access_token');
        const data = await getRelatedServiceHistory(token, repair.id);
        if (!cancelled) setRelatedServiceHistory(data);
      } catch (error) {
        console.warn('Related service history unavailable', error);
        if (!cancelled) setRelatedServiceHistory(null);
      } finally {
        if (!cancelled) setRelatedHistoryLoading(false);
      }
    };

    loadRelatedHistory();
    return () => {
      cancelled = true;
    };
  }, [isShop, repair?.id, repair?.shop_data_access_scope, repair?.vehicle_license_plate]);

  // Handle route.params updates (e.g., after selecting parts) — save immediately once.
  useEffect(() => {
    const added = route.params?.addedParts;
    if (!added?.length || !repair || repair.status === 'done' || loading) return;

    let cancelled = false;
    (async () => {
      setSelectedParts(added);
      const totals = computePartsTotals(added);
      const keptLabor = String(laborPrice || '').trim();
      const nextLabor = keptLabor
        ? keptLabor
        : totals.laborSum > 0
          ? String(totals.laborSum)
          : '';
      const laborNum = parseFloat(nextLabor) || 0;
      const nextTotal = String(Math.round((totals.partsSum + laborNum) * 100) / 100);
      setPartsPrice(String(totals.partsSum));
      setLaborPrice(nextLabor);
      setTotalPrice(nextTotal);
      partsManuallyEditedRef.current = false;
      totalManuallyEditedRef.current = false;

      const ok = await handleUpdateRepair({
        partsOverride: added,
        laborPriceOverride: nextLabor,
        partsPriceOverride: String(totals.partsSum),
        totalPriceOverride: nextTotal,
        showSuccessAlert: true,
      });
      if (!cancelled && ok) {
        navigation.setParams({ addedParts: undefined });
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.params?.addedParts, repair?.id, loading]);

  // If using useLayoutEffect to set navigation options, ensure selectedParts is in the dependency array.
  // (Not present in this file, but if you add one, include selectedParts as a dependency.)

  // Refresh when returning to this screen — skip the first focus (mount already loads once).
  // Without this guard, focus + mount double/triple every repair/parts/offers request.
  const skipNextFocusRefreshRef = useRef(true);
  const repairStatusRef = useRef('');
  useEffect(() => {
    repairStatusRef.current = String(repair?.status || '').toLowerCase();
  }, [repair?.status]);
  useEffect(() => {
    skipNextFocusRefreshRef.current = true;
    const unsubscribe = navigation.addListener('focus', () => {
      if (skipNextFocusRefreshRef.current) {
        skipNextFocusRefreshRef.current = false;
        return;
      }
      refreshRepair();
      if (repairStatusRef.current !== 'done') {
        refreshOffers();
      }
    });
    return unsubscribe;
  }, [navigation, repairId]);

  const refreshOffers = async () => {
    const token = await AsyncStorage.getItem('@access_token');
    const offersData = await getOffersForRepair(token, repairId);
    setOffers(offersData);
  };

  const refreshRepair = async () => {
    const token = await AsyncStorage.getItem('@access_token');
    let repairData = await getRepairById(token, repairId);
    let loadedOperations = Array.isArray(repairData.operations) ? repairData.operations : [];
    const isShopFlag = (await AsyncStorage.getItem('@is_shop')) === 'true';
    if (isShopFlag) {
      const partsData = await getRepairParts(token, repairId).catch(() => []);
      const emptyClosed = loadedOperations.filter(
        (op) => isClosedOperationStatus(op.status) && operationCanHardDelete(op, partsData)
      );
      if (emptyClosed.length > 0) {
        await Promise.all(
          emptyClosed.map((op) => deleteRepairOperation(token, repairId, op.id).catch(() => null))
        );
        repairData = await getRepairById(token, repairId);
        loadedOperations = Array.isArray(repairData.operations) ? repairData.operations : [];
      }
    }
    setRepair(repairData);
    setOperations(loadedOperations);
    setEditDescription(repairData.description || '');
    setShopDescription(repairData.shop_description || '');
    setFinalKilometers(initialFinalKilometersInput(repairData));
    applyFinancialFieldsFromRepair(repairData);
    setCurrency(repairData.currency || DEFAULT_CURRENCY);
    setPaymentStatus(repairData.payment_status || 'unpaid');
    setWarrantyMonths(repairData.warranty_months != null ? String(repairData.warranty_months) : '');
    setFinalRepairTypeId(
      repairData.final_repair_type != null
        ? String(repairData.final_repair_type)
        : repairData.repair_type != null
          ? String(repairData.repair_type)
          : ''
    );
  };

  const handleFinalizeRepair = async () => {
    if (String(repair?.status || '').toLowerCase() !== 'ongoing') {
      showMessage(t('repairs.detail.cannotFinalizeTitle', null, 'Cannot finalize'), t('repairs.detail.cannotFinalizeBody', null, 'Only ongoing repairs can be finalized.'));
      return;
    }
    await handleUpdateRepair({ finalize: true, showSuccessAlert: true });
  };

  const handleOdometerSheetFinalize = async () => {
    if (!pendingOdometerPhoto) return;
    setOdometerSheetFinalizing(true);
    await handleUpdateRepair({
      finalize: true,
      showSuccessAlert: true,
      skipMileageGate: true,
      odometerNote: odometerDiscrepancyNote,
    });
    setOdometerSheetFinalizing(false);
  };

  const handleOdometerSheetConfirmWithoutPhoto = async () => {
    setOdometerSheetFinalizing(true);
    await handleUpdateRepair({
      finalize: true,
      showSuccessAlert: true,
      skipMileageGate: true,
      mileageLargeJumpAcknowledged: true,
      odometerNote: odometerDiscrepancyNote,
    });
    setOdometerSheetFinalizing(false);
  };

  const refreshParts = async () => {
    const token = await AsyncStorage.getItem('@access_token');
    const [parts, repairData] = await Promise.all([
      getRepairParts(token, repairId),
      getRepairById(token, repairId),
    ]);
    setRepairParts(parts);
    setRepair(repairData);
    setOperations(Array.isArray(repairData.operations) ? repairData.operations : []);
    applyFinancialFieldsFromRepair(repairData);
  };

  const handleAddOperation = () => {
    if (!isMyShopRepair) return;
    const defaultTypeId = resolveEffectiveServiceTypeId(finalRepairTypeId, repair);
    setOperationTypePickerMode('create');
    setOperationTypePickerTargetId(null);
    setOperationTypePickerSelectedId(defaultTypeId || '');
    setOperationTypePickerVisible(true);
  };

  const handleQuickAddDefaultOperation = async () => {
    if (!isMyShopRepair) return;
    const defaultTypeId = resolveEffectiveServiceTypeId(finalRepairTypeId, repair);
    if (!defaultTypeId) {
      handleAddOperation();
      return;
    }
    await handleConfirmOperationType(defaultTypeId);
  };

  const handleEditOperationType = (operation) => {
    if (!isMyShopRepair || !operation?.id) return;
    const currentTypeId =
      operation.repair_type_id ??
      operation.operation_type_id ??
      '';
    setOperationTypePickerMode('edit');
    setOperationTypePickerTargetId(operation.id);
    setOperationTypePickerSelectedId(currentTypeId ? String(currentTypeId) : '');
    setOperationTypePickerVisible(true);
  };

  const handleOpenFinalizeServiceTypePicker = () => {
    if (!shopCanFinalizeOngoing) return;
    const currentId = resolveEffectiveServiceTypeId(finalRepairTypeId, repair);
    setOperationTypePickerMode('finalize');
    setOperationTypePickerTargetId(null);
    setOperationTypePickerSelectedId(currentId || '');
    setOperationTypePickerVisible(true);
  };

  const closeOperationTypePicker = () => {
    if (operationActionId != null) return;
    setOperationTypePickerVisible(false);
    setOperationTypePickerTargetId(null);
  };

  const handleConfirmOperationType = async (selectedTypeId) => {
    if (!selectedTypeId) {
      showMessage(
        operationTypePickerMode === 'finalize'
          ? t('repairs.detail.finalServiceTypePickerTitle')
          : t('repairs.detail.operationsPicker.title'),
        t('repairs.detail.operationsPicker.serviceTypeRequired')
      );
      return;
    }
    if (operationTypePickerMode === 'finalize') {
      setFinalRepairTypeId(String(selectedTypeId));
      if (finalizeTypeError) setFinalizeTypeError('');
      setOperationTypePickerVisible(false);
      setOperationTypePickerTargetId(null);
      return;
    }
    if (!isMyShopRepair) {
      showMessage(
        t('repairs.detail.operationsPicker.title'),
        t('repairs.detail.operationsPicker.serviceTypeRequired')
      );
      return;
    }
    const parsedTypeId = parseInt(selectedTypeId, 10);
    if (Number.isNaN(parsedTypeId)) return;

    try {
      const token = await AsyncStorage.getItem('@access_token');
      if (operationTypePickerMode === 'edit' && operationTypePickerTargetId != null) {
        setOperationActionId(operationTypePickerTargetId);
        await updateRepairOperation(token, repairId, operationTypePickerTargetId, {
          repair_type_id: parsedTypeId,
        });
      } else {
        setOperationActionId('create');
        const nextSequence =
          (operations.reduce((max, row) => Math.max(max, Number(row.sequence) || 0), 0) || 0) + 10;
        const created = await createRepairOperation(token, repairId, {
          repair_type_id: parsedTypeId,
          sequence: nextSequence,
        });
        if (created?.id != null) {
          setOperationsExpanded((prev) => ({ ...prev, [created.id]: true }));
        }
      }
      setOperationTypePickerVisible(false);
      setOperationTypePickerTargetId(null);
      await refreshRepair();
    } catch (err) {
      showMessage(
        operationTypePickerMode === 'edit'
          ? t('repairs.detail.operationsPicker.couldNotUpdate')
          : t('repairs.detail.operationsPicker.couldNotAdd'),
        messageFromApiError(err, t('repairs.detail.pleaseTryAgain', null, 'Please try again.'))
      );
    } finally {
      setOperationActionId(null);
    }
  };

  const handleOperationLifecycle = async (operationId, action) => {
    if (!isMyShopRepair) return;
    try {
      setOperationActionId(operationId);
      const token = await AsyncStorage.getItem('@access_token');
      if (action === 'start') {
        await startRepairOperation(token, repairId, operationId);
      } else if (action === 'complete') {
        await completeRepairOperation(token, repairId, operationId);
      }
      await refreshRepair();
      await refreshParts();
    } catch (err) {
      showMessage('Operation update failed', messageFromApiError(err, t('repairs.detail.pleaseTryAgain', null, 'Please try again.')));
    } finally {
      setOperationActionId(null);
    }
  };

  const moneyMinorToDraft = (minor) => {
    if (minor == null || !Number.isFinite(Number(minor))) return '';
    return String(Math.round((Number(minor) / 100) * 100) / 100);
  };

  useEffect(() => {
    setOpLaborDrafts((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const op of operations) {
        const key = String(op.id);
        // Never overwrite while the tech is typing / keyboard is open.
        if (opLaborSavingId === op.id || opLaborFocusedId === op.id) continue;
        const fromServer = moneyMinorToDraft(op.sales_snapshot_minor ?? op.fixed_price_minor);
        if (next[key] !== fromServer) {
          next[key] = fromServer;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [operations, opLaborSavingId, opLaborFocusedId]);

  const handleSaveOperationLabor = async (operation) => {
    if (!isMyShopRepair || !operation?.id) return;
    const raw = String(opLaborDrafts[operation.id] ?? '').trim().replace(',', '.');
    const amount = raw === '' ? null : parseFloat(raw);
    if (amount != null && (!Number.isFinite(amount) || amount < 0)) {
      showMessage(
        t('repairs.detail.operationsPicker.laborInvalid', null, 'Invalid labor price'),
        t('repairs.detail.operationsPicker.laborInvalidHint', null, 'Enter a non-negative amount.')
      );
      return;
    }
    const minor = amount == null ? null : Math.round(amount * 100);
    const currentMinor = operation.sales_snapshot_minor ?? operation.fixed_price_minor;
    if (minor === (currentMinor == null ? null : Number(currentMinor))) {
      return;
    }
    try {
      setOpLaborSavingId(operation.id);
      const token = await AsyncStorage.getItem('@access_token');
      await updateRepairOperation(token, repairId, operation.id, {
        pricing_mode: 'fixed',
        fixed_price_minor: minor,
        sync_menu_labor: opLaborSyncPriceList,
      });
      // Soft refresh — avoid fighting the keyboard remount mid-dismiss.
      await refreshRepair();
      await refreshParts();
    } catch (err) {
      showMessage(
        t('repairs.detail.operationsPicker.couldNotSaveLabor', null, 'Could not save labor price'),
        messageFromApiError(err, t('repairs.detail.pleaseTryAgain', null, 'Please try again.'))
      );
    } finally {
      setOpLaborSavingId(null);
    }
  };

  const dismissOpLaborKeyboardAndSave = (operation) => {
    Keyboard.dismiss();
    setOpLaborFocusedId(null);
    setTimeout(() => {
      handleSaveOperationLabor(operation);
    }, 80);
  };

  const handleSaveMenuLaborRange = async (operation) => {
    if (!isMyShopRepair || !operation?.id || shopProfileId == null) return;
    const typeId = Number(operation.repair_type_id ?? operation.operation_type_id);
    if (!Number.isFinite(typeId)) return;
    const draft = opMenuPriceDrafts[operation.id] || {};
    const fromRaw = String(draft.laborFrom ?? '').trim().replace(',', '.');
    const toRaw = String(draft.laborTo ?? '').trim().replace(',', '.');
    const fromAmount = fromRaw === '' ? null : parseFloat(fromRaw);
    const toAmount = toRaw === '' ? null : parseFloat(toRaw);
    if (fromAmount == null || !Number.isFinite(fromAmount) || fromAmount < 0) {
      showMessage(
        t('repairs.detail.operationsPicker.laborInvalid', null, 'Invalid labor price'),
        t('repairs.detail.operationsPicker.menuRangeInvalidHint', null, 'Enter a from price (and optional to).')
      );
      return;
    }
    if (toAmount != null && (!Number.isFinite(toAmount) || toAmount < fromAmount)) {
      showMessage(
        t('repairs.detail.operationsPicker.laborInvalid', null, 'Invalid labor price'),
        t('repairs.detail.operationsPicker.menuRangeOrderHint', null, '“To” must be greater than or equal to “From”.')
      );
      return;
    }
    try {
      setOpMenuPriceSavingId(operation.id);
      const token = await AsyncStorage.getItem('@access_token');
      const existing = menuItemForOperation(operation);
      const payload = {
        repair_type_id: typeId,
        labor_from: fromAmount,
        labor_to: toAmount != null ? toAmount : fromAmount,
        is_published: existing?.is_published !== false,
      };
      if (existing?.id) {
        await updateServiceMenuItem(token, shopProfileId, existing.id, payload);
      } else {
        await createServiceMenuItem(token, shopProfileId, payload);
      }
      // Also set this job’s labor to the from price when empty.
      const currentDraft = String(opLaborDrafts[operation.id] ?? '').trim();
      if (!currentDraft) {
        setOpLaborDrafts((prev) => ({ ...prev, [operation.id]: String(fromAmount) }));
        await updateRepairOperation(token, repairId, operation.id, {
          pricing_mode: 'fixed',
          fixed_price_minor: Math.round(fromAmount * 100),
          sync_menu_labor: false,
        });
      }
      const menu = await getServiceMenu(token, shopProfileId).catch(() => []);
      setShopServiceMenu(Array.isArray(menu) ? menu : []);
      await refreshRepair();
      setOpMenuPriceDrafts((prev) => {
        const next = { ...prev };
        delete next[operation.id];
        return next;
      });
    } catch (err) {
      showMessage(
        t('repairs.detail.operationsPicker.couldNotSaveMenuPrices', null, 'Could not save price list'),
        messageFromApiError(err, t('repairs.detail.pleaseTryAgain', null, 'Please try again.'))
      );
    } finally {
      setOpMenuPriceSavingId(null);
    }
  };

  const operationAssignmentsFor = (operationId) => {
    const rows = Array.isArray(repair?.workforce_assignments) ? repair.workforce_assignments : [];
    return rows.filter((row) => Number(row.service_order_operation_id) === Number(operationId));
  };

  const canExecuteOperationLifecycle = (op) => {
    const userIds = Array.isArray(op?.assignee_user_ids) ? op.assignee_user_ids : [];
    if (!userIds.length || currentUserId == null) return false;
    return userIds.some((id) => Number(id) === Number(currentUserId));
  };

  const handleAssignWorker = async (operation) => {
    if (!isMyShopRepair || !operation?.id || !assignPickerEmployeeId) return;
    const employeeId = parseInt(assignPickerEmployeeId, 10);
    if (!Number.isFinite(employeeId)) return;
    const existing = operationAssignmentsFor(operation.id);
    if (existing.some((row) => Number(row.employee_id) === employeeId)) {
      setAssignPickerOpId(null);
      setAssignPickerEmployeeId('');
      setAssignPickerQuery('');
      return;
    }
    try {
      setAssignSaving(true);
      const token = await AsyncStorage.getItem('@access_token');
      await createRepairAssignment(token, repairId, {
        employee_id: employeeId,
        service_order_operation_id: operation.id,
        role: existing.length ? 'assistant' : 'primary',
      });
      setAssignPickerOpId(null);
      setAssignPickerEmployeeId('');
      setAssignPickerQuery('');
      await refreshRepair();
    } catch (err) {
      showMessage(
        t('repairs.detail.operationsPicker.couldNotAssign', null, 'Could not assign worker'),
        messageFromApiError(err, t('repairs.detail.pleaseTryAgain', null, 'Please try again.'))
      );
    } finally {
      setAssignSaving(false);
    }
  };

  const handleUnassignWorker = async (assignmentId) => {
    if (!isMyShopRepair || !assignmentId) return;
    try {
      setAssignSaving(true);
      const token = await AsyncStorage.getItem('@access_token');
      await deleteRepairAssignment(token, repairId, assignmentId);
      await refreshRepair();
    } catch (err) {
      showMessage(
        t('repairs.detail.operationsPicker.couldNotUnassign', null, 'Could not remove worker'),
        messageFromApiError(err, t('repairs.detail.pleaseTryAgain', null, 'Please try again.'))
      );
    } finally {
      setAssignSaving(false);
    }
  };

  const resolveOperationLaborAmount = (operation) => {
    if (!operation) return 0;
    const draftRaw = opLaborDrafts[operation.id];
    if (draftRaw != null && String(draftRaw).trim() !== '') {
      const n = parseFloat(String(draftRaw).replace(',', '.'));
      if (Number.isFinite(n) && n >= 0) return n;
    }
    const snapshotMinor = operation.sales_snapshot_minor ?? operation.fixed_price_minor;
    if (snapshotMinor != null && Number.isFinite(Number(snapshotMinor))) {
      return Number(snapshotMinor) / 100;
    }
    return 0;
  };

  const menuItemForOperation = (operation) => {
    const typeId = Number(operation?.repair_type_id ?? operation?.operation_type_id);
    if (!Number.isFinite(typeId)) return null;
    return (shopServiceMenu || []).find(
      (item) => Number(item?.repair_type_id ?? item?.repair_type) === typeId
    ) || null;
  };

  const menuLaborRangeLabel = (menuItem) => {
    if (!menuItem) return null;
    const from = parseFloat(menuItem.labor_from);
    const to = parseFloat(menuItem.labor_to);
    const hasFrom = Number.isFinite(from);
    const hasTo = Number.isFinite(to);
    if (hasFrom && hasTo && Math.abs(from - to) >= 0.005) {
      return t(
        'repairs.detail.operationsPicker.laborPriceListRange',
        { from: formatMoneyAmount(from, DEFAULT_CURRENCY), to: formatMoneyAmount(to, DEFAULT_CURRENCY) },
        `Price list ${formatMoneyAmount(from, DEFAULT_CURRENCY)}–${formatMoneyAmount(to, DEFAULT_CURRENCY)}`
      );
    }
    if (hasFrom) {
      return t(
        'repairs.detail.operationsPicker.laborPriceListFrom',
        { amount: formatMoneyAmount(from, DEFAULT_CURRENCY) },
        `Price list from ${formatMoneyAmount(from, DEFAULT_CURRENCY)}`
      );
    }
    return null;
  };

  const computeOperationSubtotals = (operationId) => {
    const opParts = repairParts.filter(
      (part) => Number(part.service_order_operation_id) === Number(operationId)
    );
    const partsTotals = computePartsTotals(opParts);
    const op = operations.find((row) => Number(row.id) === Number(operationId));
    const opLabor = resolveOperationLaborAmount(op);
    const laborSum = Math.round((partsTotals.laborSum + opLabor) * 100) / 100;
    return {
      partsSum: partsTotals.partsSum,
      laborSum,
      total: Math.round((partsTotals.partsSum + laborSum) * 100) / 100,
    };
  };

  const liveOpsFooterTotals = useMemo(() => {
    const currency = repair?.currency || DEFAULT_CURRENCY;
    const openOps = (operations || []).filter((op) => !isClosedOperationStatus(op.status));
    let partsSum = 0;
    let laborSum = 0;
    openOps.forEach((op) => {
      const opParts = repairParts.filter(
        (part) => Number(part.service_order_operation_id) === Number(op.id)
      );
      partsSum += computePartsTotals(opParts).partsSum;
      laborSum += resolveOperationLaborAmount(op);
    });
    const orphanParts = repairParts.filter(
      (part) => part.service_order_operation_id == null || part.service_order_operation_id === ''
    );
    partsSum += computePartsTotals(orphanParts).partsSum;
    partsSum = Math.round(partsSum * 100) / 100;
    laborSum = Math.round(laborSum * 100) / 100;
    return {
      partsSum,
      laborSum,
      total: Math.round((partsSum + laborSum) * 100) / 100,
      currency,
    };
  }, [operations, repairParts, opLaborDrafts, repair?.currency]);

  const renderRepairTotalsFooter = () => {
    if (!repair || (!isMyShopRepair && !isShop)) return null;
    const totals = liveOpsFooterTotals;
    // After a wipe bug, line items may be empty while parts_price still holds the sum.
    const partsFallback =
      totals.partsSum <= 0 && repair.parts_price != null
        ? parseFloat(repair.parts_price) || 0
        : totals.partsSum;
    const laborFallback =
      totals.laborSum <= 0 && repair.labor_price != null
        ? parseFloat(repair.labor_price) || 0
        : totals.laborSum;
    const grand =
      Math.round((partsFallback + laborFallback) * 100) / 100;
    if (grand <= 0 && partsFallback <= 0 && laborFallback <= 0) {
      return null;
    }
    return (
      <FloatingCard style={styles.lightActionCard}>
        <Text style={styles.cardTitle}>{t('repairs.detail.repairTotals', null, 'Repair totals')}</Text>
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>{t('repairs.detail.partsTotal', null, 'Parts total')}</Text>
          <Text style={styles.summaryValue}>
            {formatMoneyAmount(partsFallback, totals.currency)}
          </Text>
        </View>
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>{t('repairs.detail.laborTotal', null, 'Labor total')}</Text>
          <Text style={styles.summaryValue}>
            {formatMoneyAmount(laborFallback, totals.currency)}
          </Text>
        </View>
        <View style={[styles.summaryRow, { borderBottomWidth: 0 }]}>
          <Text style={[styles.summaryLabel, { fontWeight: '700', color: COLORS.TEXT_DARK }]}>{t('repairs.detail.grandTotal', null, 'Grand total')}</Text>
          <Text style={[styles.summaryValue, styles.summaryValueEmphasis]}>
            {formatMoneyAmount(grand, totals.currency)}
          </Text>
        </View>
        {repair.total_margin != null && repair.total_parts_cost != null ? (
          <Text style={[styles.mutedText, { marginTop: 8 }]}>
            {t('repairs.detail.internalMargin', { amount: formatMoneyAmount(parseFloat(repair.total_margin), totals.currency) }, `Internal margin: ${formatMoneyAmount(parseFloat(repair.total_margin), totals.currency)}`)}
          </Text>
        ) : null}
      </FloatingCard>
    );
  };

  const toggleOperationExpanded = (operationId) => {
    setOperationsExpanded((prev) => ({ ...prev, [operationId]: !prev[operationId] }));
  };

  const renderDoneCollapsibleHeader = ({ title, hint, expanded, onToggle }) => (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      onPress={onToggle}
      style={styles.doneCollapsibleHeader}
    >
      <View style={{ flex: 1, paddingRight: 8 }}>
        <Text style={[styles.cardTitle, { marginBottom: expanded ? 0 : 2 }]}>{title}</Text>
        {!expanded && hint ? <Text style={styles.mutedText}>{hint}</Text> : null}
      </View>
      <MaterialCommunityIcons
        name={expanded ? 'chevron-up' : 'chevron-down'}
        size={22}
        color={COLORS.TEXT_MUTED || '#888'}
      />
    </Pressable>
  );

  const handleRemoveOperation = async (operation) => {
    if (!isMyShopRepair || !operation?.id) return;

    if (!operationCanHardDelete(operation, repairParts)) {
      showMessage(
        t('repairs.detail.operationsPicker.removeOperation'),
        t('repairs.detail.operationsPicker.removeOperationBlocked')
      );
      return;
    }

    // Use confirmMessage (not Alert.alert) so the confirm dialog works on web —
    // shop Repair wizard is used heavily on mobile web where Alert.alert is a no-op.
    const confirmed = await confirmMessage(
      t('repairs.detail.operationsPicker.removeOperation'),
      t('repairs.detail.operationsPicker.removeOperationConfirm'),
      {
        confirmLabel: t('repairs.detail.operationsPicker.removeOperation'),
        cancelLabel: t('common.cancel'),
        destructive: true,
      }
    );
    if (!confirmed) return;

    try {
      setOperationActionId(operation.id);
      const token = await AsyncStorage.getItem('@access_token');
      await deleteRepairOperation(token, repairId, operation.id);
      await refreshRepair();
      await refreshParts();
    } catch (err) {
      showMessage(
        t('repairs.detail.operationsPicker.couldNotRemove'),
        messageFromApiError(err, t('repairs.detail.pleaseTryAgain', null, 'Please try again.'))
      );
    } finally {
      setOperationActionId(null);
    }
  };

  const renderOperationsSection = () => {
    if (!isShop || !isMyShopRepair) {
      return null;
    }
    const isDoneStatus = String(repair?.status || '').toLowerCase() === 'done';
    const visibleOperations = operations.filter((op) => !isClosedOperationStatus(op.status));
    if (isDoneStatus && visibleOperations.length === 0) {
      return null;
    }
    const visibleCompletedCount = visibleOperations.filter(
      (op) => String(op.status || '').toLowerCase() === 'completed'
    ).length;
    const readOnly = isDoneStatus;
    const sectionExpanded = !readOnly || doneOperationsSectionExpanded;
    const laborForHint = liveOpsFooterTotals?.laborSum ?? 0;
    const currencyForHint = liveOpsFooterTotals?.currency || DEFAULT_CURRENCY;
    const operationsCollapsedHint = t(
      'repairs.detail.operationsCollapsedHint',
      {
        done: visibleCompletedCount,
        total: visibleOperations.length,
        labor: formatMoneyAmount(laborForHint, currencyForHint),
      },
      `${visibleCompletedCount}/${visibleOperations.length} completed · Labor ${formatMoneyAmount(laborForHint, currencyForHint)} · tap to expand`
    );
    return (
      <FloatingCard style={styles.lightActionCard}>
        {readOnly ? (
          renderDoneCollapsibleHeader({
            title: t('repairs.detail.operationsTitle', null, 'Operations / Labor'),
            hint: operationsCollapsedHint,
            expanded: sectionExpanded,
            onToggle: () => setDoneOperationsSectionExpanded((prev) => !prev),
          })
        ) : (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={styles.cardTitle}>{t('repairs.detail.operationsTitle', null, 'Operations / Labor')}</Text>
              {visibleOperations.length ? (
                <Text style={styles.mutedText}>
                  {t('repairs.detail.operationsCompletedCount', { done: visibleCompletedCount, total: visibleOperations.length }, `${visibleCompletedCount}/${visibleOperations.length} completed`)}
                </Text>
              ) : null}
            </View>
            <Text style={styles.mutedText}>
              {t('repairs.detail.operationsHelp', null, 'Split work into job lines. Set labor price and assign workers here. Start/Complete appear for the assigned technician.')}
            </Text>
          </>
        )}
        {sectionExpanded ? (
        <>
        {readOnly ? (
          <Text style={[styles.mutedText, { marginTop: 8 }]}>
            {shopUsesWorkforce
              ? t(
                  'repairs.detail.operationsCompletedHelpAssign',
                  null,
                  'Work lines for this visit. Assign who did each job below.'
                )
              : t(
                  'repairs.detail.operationsCompletedHelp',
                  null,
                  'Work lines completed on this visit — labor and materials below.'
                )}
          </Text>
        ) : null}
        {visibleOperations.length === 0 ? (
          <View style={{ marginTop: 8, gap: 10 }}>
            <Text style={styles.mutedText}>
              {t(
                'repairs.detail.noOperationsYet',
                null,
                'No operations yet — add one to organize parts and labor.'
              )}
            </Text>
            {(() => {
              const defaultTypeId = resolveEffectiveServiceTypeId(finalRepairTypeId, repair);
              const defaultOption = operationTypePickerOptions.find(
                (row) => String(row.id) === String(defaultTypeId)
              );
              const defaultLabel = defaultOption
                ? translateRepairTypeLabel(defaultOption, t, { locale }) || defaultOption.name
                : null;
              if (!defaultLabel) return null;
              return (
                <Button
                  mode="contained"
                  icon="auto-fix"
                  loading={operationActionId === 'create'}
                  disabled={operationActionId != null || !canPickOperationTypes}
                  onPress={handleQuickAddDefaultOperation}
                >
                  {t(
                    'repairs.detail.operationsPicker.quickAddDefault',
                    { name: defaultLabel },
                    `Add ${defaultLabel}`
                  )}
                </Button>
              );
            })()}
          </View>
        ) : (
          visibleOperations.map((op) => {
            // Done: show assign immediately; expand only for parts/labor detail.
            const expanded = Boolean(operationsExpanded[op.id]);
            const opParts = repairParts.filter(
              (part) => Number(part.service_order_operation_id) === Number(op.id)
            );
            const orphanParts = repairParts.filter(
              (part) =>
                part.service_order_operation_id == null || part.service_order_operation_id === ''
            );
            const displayParts =
              opParts.length > 0
                ? opParts
                : visibleOperations.length === 1 && orphanParts.length
                  ? orphanParts
                  : [];
            const partsAreOrphansOnly = opParts.length === 0 && displayParts.length > 0;
            const opTotals = computeOperationSubtotals(op.id);
            const canRemove = !readOnly && operationCanHardDelete(op, repairParts);
            const removeDisabled = readOnly || operationActionId != null || !canRemove;
            const assignBlock = shopUsesWorkforce ? (
              <View style={{ gap: 6, marginTop: 8 }}>
                {operationAssignmentsFor(op.id).length ? (
                  operationAssignmentsFor(op.id).map((row) => (
                    <View
                      key={row.id}
                      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
                    >
                      <Text style={styles.mutedText}>
                        {t('repairs.detail.operationsPicker.assignedTo', null, 'Assigned')}:{' '}
                        {row.employee_display_name ||
                          t(
                            'repairs.detail.employeeFallback',
                            { id: row.employee_id },
                            `Employee #${row.employee_id}`
                          )}
                      </Text>
                      <Button
                        compact
                        mode="text"
                        disabled={assignSaving || operationActionId != null}
                        onPress={() => handleUnassignWorker(row.id)}
                      >
                        {t('repairs.detail.operationsPicker.unassign', null, 'Remove')}
                      </Button>
                    </View>
                  ))
                ) : op.assigned_mechanics?.length ? (
                  <Text style={styles.mutedText}>
                    {t('repairs.detail.operationsPicker.assignedTo', null, 'Assigned')}:{' '}
                    {op.assigned_mechanics.join(', ')}
                  </Text>
                ) : (
                  <Text style={styles.mutedText}>
                    {t(
                      'repairs.detail.operationsPicker.noWorker',
                      null,
                      'No worker assigned yet.'
                    )}
                  </Text>
                )}
                {assignPickerOpId === op.id ? (
                  <View style={{ gap: 8 }}>
                    <TextInput
                      mode="outlined"
                      dense
                      autoFocus
                      placeholder={t(
                        'repairs.detail.operationsPicker.searchWorker',
                        null,
                        'Type to find worker'
                      )}
                      value={assignPickerQuery}
                      onChangeText={(text) => {
                        setAssignPickerQuery(text);
                        setAssignPickerEmployeeId('');
                      }}
                      disabled={assignSaving}
                      right={
                        assignPickerQuery ? (
                          <TextInput.Icon
                            icon="close"
                            onPress={() => {
                              setAssignPickerQuery('');
                              setAssignPickerEmployeeId('');
                            }}
                          />
                        ) : null
                      }
                    />
                    {(() => {
                      const q = assignPickerQuery.trim().toLowerCase();
                      const active = shopEmployees.filter((emp) => emp?.is_active !== false);
                      const filtered = q
                        ? active.filter((emp) => {
                            const name = String(emp.display_name || '').toLowerCase();
                            const num = String(emp.employee_number || '').toLowerCase();
                            const phone = String(emp.phone || '').toLowerCase();
                            return (
                              name.includes(q) || num.includes(q) || phone.includes(q)
                            );
                          })
                        : active.slice(0, 8);
                      if (!active.length) {
                        return (
                          <Text style={styles.mutedText}>
                            {t(
                              'repairs.detail.operationsPicker.assignNeedsEmployees',
                              null,
                              'Add a worker in Personnel first'
                            )}
                          </Text>
                        );
                      }
                      if (q && !filtered.length) {
                        return (
                          <Text style={styles.mutedText}>
                            {t(
                              'repairs.detail.operationsPicker.noWorkerMatch',
                              null,
                              'No worker matches that name.'
                            )}
                          </Text>
                        );
                      }
                      return (
                        <View>
                          {filtered.map((emp, idx) => {
                            const label =
                              emp.display_name ||
                              t(
                                'repairs.detail.employeeFallback',
                                { id: emp.id },
                                `Employee #${emp.id}`
                              );
                            return (
                              <Pressable
                                key={emp.id}
                                disabled={assignSaving}
                                onPress={async () => {
                                  setAssignPickerEmployeeId(String(emp.id));
                                  setAssignPickerQuery(label);
                                  // One tap: pick + assign (no second Confirm).
                                  const employeeId = parseInt(String(emp.id), 10);
                                  if (!Number.isFinite(employeeId)) return;
                                  try {
                                    setAssignSaving(true);
                                    const token = await AsyncStorage.getItem('@access_token');
                                    const existing = operationAssignmentsFor(op.id);
                                    await createRepairAssignment(token, repairId, {
                                      employee_id: employeeId,
                                      service_order_operation_id: op.id,
                                      role: existing.length ? 'assistant' : 'primary',
                                    });
                                    setAssignPickerOpId(null);
                                    setAssignPickerEmployeeId('');
                                    setAssignPickerQuery('');
                                    await refreshRepair();
                                  } catch (err) {
                                    showMessage(
                                      t(
                                        'repairs.detail.operationsPicker.couldNotAssign',
                                        null,
                                        'Could not assign worker'
                                      ),
                                      messageFromApiError(
                                        err,
                                        t(
                                          'repairs.detail.pleaseTryAgain',
                                          null,
                                          'Please try again.'
                                        )
                                      )
                                    );
                                  } finally {
                                    setAssignSaving(false);
                                  }
                                }}
                                style={{
                                  paddingVertical: 12,
                                  borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
                                  borderTopColor: '#ddd',
                                }}
                              >
                                <Text style={{ color: COLORS.PRIMARY, fontWeight: '600' }}>
                                  {label}
                                </Text>
                              </Pressable>
                            );
                          })}
                          {!q && active.length > filtered.length ? (
                            <Text style={[styles.mutedText, { marginTop: 4 }]}>
                              {t(
                                'repairs.detail.operationsPicker.typeToNarrowWorkers',
                                { more: active.length - filtered.length },
                                `+${active.length - filtered.length} more — keep typing to narrow`
                              )}
                            </Text>
                          ) : null}
                        </View>
                      );
                    })()}
                    <Button
                      compact
                      mode="text"
                      disabled={assignSaving}
                      onPress={() => {
                        setAssignPickerOpId(null);
                        setAssignPickerEmployeeId('');
                        setAssignPickerQuery('');
                      }}
                    >
                      {t('common.cancel')}
                    </Button>
                  </View>
                ) : (
                  <Button
                    mode="contained"
                    disabled={operationActionId != null || assignSaving || shopEmployees.length === 0}
                    onPress={() => {
                      setAssignPickerOpId(op.id);
                      setAssignPickerEmployeeId('');
                      setAssignPickerQuery('');
                    }}
                  >
                    {shopEmployees.length === 0
                      ? t(
                          'repairs.detail.operationsPicker.assignNeedsEmployees',
                          null,
                          'Add a worker in Personnel first'
                        )
                      : t(
                          'repairs.detail.operationsPicker.assignWorker',
                          null,
                          'Assign worker'
                        )}
                  </Button>
                )}
              </View>
            ) : op.assigned_mechanics?.length ? (
              <Text style={[styles.mutedText, { marginTop: 6 }]}>
                {t(
                  'repairs.detail.mechanicsLabel',
                  { names: op.assigned_mechanics.join(', ') },
                  `Mechanics: ${op.assigned_mechanics.join(', ')}`
                )}
              </Text>
            ) : null;
            return (
              <View
                key={op.id}
                style={{
                  marginTop: readOnly ? 8 : 12,
                  paddingTop: readOnly ? 0 : 8,
                  borderTopWidth: readOnly ? 0 : StyleSheet.hairlineWidth,
                  borderTopColor: '#ddd',
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Pressable style={{ flex: 1 }} onPress={() => toggleOperationExpanded(op.id)}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: 8, paddingRight: 8 }}>
                        <MaterialCommunityIcons
                          name={getOperationIcon(op)}
                          size={20}
                          color={COLORS.PRIMARY}
                        />
                        <Text
                          style={{ fontWeight: '600', flexShrink: 1 }}
                          numberOfLines={readOnly && !expanded ? 1 : undefined}
                        >
                          {op.sequence != null ? `${op.sequence} · ` : ''}
                          {translateRepairTypeLabel(
                            {
                              slug: op.repair_type_slug,
                              name: op.operation_name,
                              name_bg: op.operation_name_bg,
                              name_en: op.operation_name_en,
                              operation_name: op.operation_name,
                              operation_name_bg: op.operation_name_bg,
                              operation_name_en: op.operation_name_en,
                            },
                            t,
                            { locale }
                          ) ||
                            op.operation_name ||
                            t('repairs.detail.workPerformed', null, 'Work performed')}
                        </Text>
                      </View>
                      {readOnly && !expanded ? (
                        <Text style={[styles.mutedText, { marginRight: 6 }]}>
                          {formatMoneyAmount(opTotals.total, DEFAULT_CURRENCY)}
                        </Text>
                      ) : null}
                      <StatusBadge status={op.status} label={operationStatusLabel(op.status)} />
                      {readOnly ? (
                        <MaterialCommunityIcons
                          name={expanded ? 'chevron-up' : 'chevron-down'}
                          size={18}
                          color={COLORS.TEXT_MUTED || '#888'}
                          style={{ marginLeft: 4 }}
                        />
                      ) : null}
                    </View>
                    {!readOnly || expanded ? (
                      <Text style={styles.mutedText}>
                        {t('repairs.detail.opLinePartsLaborTotal', { parts: formatMoneyAmount(opTotals.partsSum, DEFAULT_CURRENCY), labor: formatMoneyAmount(opTotals.laborSum, DEFAULT_CURRENCY), total: formatMoneyAmount(opTotals.total, DEFAULT_CURRENCY) }, `Parts ${formatMoneyAmount(opTotals.partsSum, DEFAULT_CURRENCY)} · Labor ${formatMoneyAmount(opTotals.laborSum, DEFAULT_CURRENCY)} · Total ${formatMoneyAmount(opTotals.total, DEFAULT_CURRENCY)}`)}
                      </Text>
                    ) : null}
                  </Pressable>
                  {!readOnly ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('repairs.detail.operationsPicker.removeOperation')}
                    disabled={removeDisabled}
                    onPress={() => handleRemoveOperation(op)}
                    style={{
                      padding: 6,
                      opacity: removeDisabled ? 0.35 : 1,
                    }}
                  >
                    {operationActionId === op.id ? (
                      <ActivityIndicator size="small" color={COLORS.ERROR || '#b91c1c'} />
                    ) : (
                      <MaterialCommunityIcons
                        name="trash-can-outline"
                        size={22}
                        color={canRemove ? COLORS.ERROR || '#b91c1c' : COLORS.TEXT_MUTED || '#888'}
                      />
                    )}
                  </Pressable>
                  ) : null}
                </View>
                {assignBlock}
                {expanded ? (
                  <View style={{ marginTop: 8, gap: 6 }}>
                    {displayParts.length ? (
                      <View>
                        <Text style={styles.mutedText}>
                          {partsAreOrphansOnly
                            ? t(
                                'repairs.detail.partsOnRepairNotLinked',
                                null,
                                'Parts on this repair (not linked to the line — OK for a single job)'
                              )
                            : t('repairs.detail.parts', null, 'Parts')}
                        </Text>
                        {displayParts.map((part) => (
                          <Text key={part.id} style={styles.detailLine}>
                            {(part.description || part.part_master_detail?.name || t('repairs.detail.partFallback', null, 'Part')).trim()} ×{' '}
                            {part.quantity || 1}
                          </Text>
                        ))}
                      </View>
                    ) : null}
                    {readOnly ? (
                      <Text style={styles.detailLine}>
                        {t(
                          'repairs.detail.laborColon',
                          { amount: formatMoneyAmount(opTotals.laborSum, DEFAULT_CURRENCY) },
                          `Labor: ${formatMoneyAmount(opTotals.laborSum, DEFAULT_CURRENCY)}`
                        )}
                      </Text>
                    ) : (
                    <>
                    <Text style={[styles.mutedText, { marginTop: 4, fontWeight: '600', color: COLORS.TEXT_DARK }]}>
                      {t(
                        'repairs.detail.operationsPicker.laborForThisJob',
                        null,
                        'Labor for this job'
                      )}
                    </Text>
                    <TextInput
                      mode="outlined"
                      dense
                      label={t(
                        'repairs.detail.operationsPicker.laborForThisJobShort',
                        null,
                        'This job'
                      )}
                      keyboardType="decimal-pad"
                      returnKeyType="done"
                      blurOnSubmit
                      value={opLaborDrafts[op.id] ?? ''}
                      onChangeText={(text) =>
                        setOpLaborDrafts((prev) => ({ ...prev, [op.id]: text }))
                      }
                      onFocus={() => setOpLaborFocusedId(op.id)}
                      onBlur={() => {
                        if (opLaborFocusedId === op.id) setOpLaborFocusedId(null);
                        handleSaveOperationLabor(op);
                      }}
                      onSubmitEditing={() => dismissOpLaborKeyboardAndSave(op)}
                      inputAccessoryViewID={
                        Platform.OS === 'ios' ? OP_LABOR_ACCESSORY_ID : undefined
                      }
                      disabled={opLaborSavingId != null || operationActionId != null}
                      right={
                        opLaborSavingId === op.id ? (
                          <TextInput.Icon icon={() => <ActivityIndicator size="small" />} />
                        ) : (
                          <TextInput.Affix text={DEFAULT_CURRENCY} />
                        )
                      }
                      style={{ marginTop: 4 }}
                    />
                    {(() => {
                      const menuItem = menuItemForOperation(op);
                      const rangeLabel = menuLaborRangeLabel(menuItem);
                      const hasMenuLabor =
                        menuItem &&
                        (parseFloat(menuItem.labor_from) >= 0 ||
                          parseFloat(menuItem.labor_to) >= 0) &&
                        (Number.isFinite(parseFloat(menuItem.labor_from)) ||
                          Number.isFinite(parseFloat(menuItem.labor_to)));
                      if (rangeLabel) {
                        return (
                          <Text style={styles.mutedText}>
                            {rangeLabel}
                            {' · '}
                            {t(
                              'repairs.detail.operationsPicker.laborEditThisJobHint',
                              null,
                              'edit above for this repair'
                            )}
                          </Text>
                        );
                      }
                      if (!hasMenuLabor) {
                        const draft = opMenuPriceDrafts[op.id] || {
                          laborFrom: opLaborDrafts[op.id] || '',
                          laborTo: '',
                        };
                        return (
                          <View style={{ marginTop: 6, gap: 6 }}>
                            <Text style={styles.mutedText}>
                              {t(
                                'repairs.detail.operationsPicker.noPriceListYet',
                                null,
                                'No price-list labor for this service yet. Set a from–to range for the menu, and the amount above for this job.'
                              )}
                            </Text>
                            <View style={{ flexDirection: 'row', gap: 8 }}>
                              <TextInput
                                mode="outlined"
                                dense
                                style={{ flex: 1 }}
                                label={t(
                                  'repairs.detail.operationsPicker.laborFrom',
                                  null,
                                  'From'
                                )}
                                keyboardType="decimal-pad"
                                returnKeyType="done"
                                blurOnSubmit
                                value={draft.laborFrom}
                                onChangeText={(text) =>
                                  setOpMenuPriceDrafts((prev) => ({
                                    ...prev,
                                    [op.id]: { ...draft, laborFrom: text },
                                  }))
                                }
                                onFocus={() => setOpLaborFocusedId(`menu-${op.id}`)}
                                onBlur={() => {
                                  if (opLaborFocusedId === `menu-${op.id}`) setOpLaborFocusedId(null);
                                }}
                                inputAccessoryViewID={
                                  Platform.OS === 'ios' ? OP_LABOR_ACCESSORY_ID : undefined
                                }
                                disabled={opMenuPriceSavingId != null}
                              />
                              <TextInput
                                mode="outlined"
                                dense
                                style={{ flex: 1 }}
                                label={t(
                                  'repairs.detail.operationsPicker.laborTo',
                                  null,
                                  'To'
                                )}
                                keyboardType="decimal-pad"
                                returnKeyType="done"
                                blurOnSubmit
                                value={draft.laborTo}
                                onChangeText={(text) =>
                                  setOpMenuPriceDrafts((prev) => ({
                                    ...prev,
                                    [op.id]: { ...draft, laborTo: text },
                                  }))
                                }
                                onFocus={() => setOpLaborFocusedId(`menu-${op.id}`)}
                                onBlur={() => {
                                  if (opLaborFocusedId === `menu-${op.id}`) setOpLaborFocusedId(null);
                                }}
                                inputAccessoryViewID={
                                  Platform.OS === 'ios' ? OP_LABOR_ACCESSORY_ID : undefined
                                }
                                disabled={opMenuPriceSavingId != null}
                              />
                            </View>
                            <Button
                              compact
                              mode="outlined"
                              loading={opMenuPriceSavingId === op.id}
                              disabled={opMenuPriceSavingId != null || operationActionId != null}
                              onPress={() => handleSaveMenuLaborRange(op)}
                            >
                              {t(
                                'repairs.detail.operationsPicker.saveMenuPrices',
                                null,
                                'Save to price list'
                              )}
                            </Button>
                          </View>
                        );
                      }
                      return (
                        <Text style={styles.mutedText}>
                          {t(
                            'repairs.detail.operationsPicker.laborPriceHint',
                            null,
                            'Prefills from your price list. Edit here for this job.'
                          )}
                        </Text>
                      );
                    })()}
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginTop: 4,
                        gap: 8,
                      }}
                    >
                      <Text style={[styles.mutedText, { flex: 1 }]}>
                        {t(
                          'repairs.detail.operationsPicker.alsoUpdatePriceList',
                          null,
                          'Also update price list'
                        )}
                      </Text>
                      <Switch
                        value={opLaborSyncPriceList}
                        onValueChange={setOpLaborSyncPriceList}
                        disabled={opLaborSavingId != null || operationActionId != null}
                      />
                    </View>
                    {['planned', 'approved', 'in_progress', 'waiting_parts'].includes(
                      String(op.status || '').toLowerCase()
                    ) ? (
                      <Button
                        compact
                        mode="text"
                        disabled={operationActionId != null || !canPickOperationTypes}
                        onPress={() => handleEditOperationType(op)}
                      >
                        {t('repairs.detail.operationsPicker.changeType')}
                      </Button>
                    ) : null}
                    {canExecuteOperationLifecycle(op) &&
                    op.status !== 'completed' &&
                    op.status !== 'cancelled' &&
                    op.status !== 'declined' ? (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        {op.status !== 'in_progress' ? (
                          <Button
                            compact
                            mode="outlined"
                            loading={operationActionId === op.id}
                            disabled={operationActionId != null}
                            onPress={() => handleOperationLifecycle(op.id, 'start')}
                          >
                            {t('repairs.detail.operationsPicker.start', null, 'Start')}
                          </Button>
                        ) : null}
                        <Button
                          compact
                          mode="contained"
                          loading={operationActionId === op.id}
                          disabled={operationActionId != null}
                          onPress={() => handleOperationLifecycle(op.id, 'complete')}
                        >
                          {t('repairs.detail.operationsPicker.complete', null, 'Complete')}
                        </Button>
                      </View>
                    ) : null}
                    </>
                    )}
                    {op.notes ? <Text style={styles.mutedText}>{op.notes}</Text> : null}
                  </View>
                ) : null}
              </View>
            );
          })
        )}
        {!readOnly ? (
        <Button
          mode="outlined"
          icon="plus"
          style={{ marginTop: 12 }}
          loading={operationActionId === 'create' && visibleOperations.length > 0}
          disabled={operationActionId != null || !canPickOperationTypes}
          onPress={handleAddOperation}
        >
          {visibleOperations.length === 0
            ? t(
                'repairs.detail.operationsPicker.chooseOtherOperation',
                null,
                'Choose another service'
              )
            : t('repairs.detail.operationsPicker.addOperation')}
        </Button>
        ) : null}
        </>
        ) : null}
      </FloatingCard>
    );
  };

  const isMyShopRepair = useMemo(() => {
    if (!isShop || !repair || shopProfileId == null) return false;
    return Number(repair.shop_profile) === Number(shopProfileId);
  }, [isShop, repair, shopProfileId]);

  const operationTypePickerOptions = useMemo(
    () =>
      buildOperationTypePickerOptions({
        repairTypes,
        serviceMenuItems: shopServiceMenu,
        shopProfile,
        jobVehicleTypeId:
          repair?.vehicle_type_id ??
          repair?.vehicle_type ??
          repair?.vehicle?.vehicle_type_id ??
          repair?.vehicle?.vehicle_type ??
          null,
      }),
    [repairTypes, shopServiceMenu, shopProfile, repair]
  );

  const canPickOperationTypes = operationTypePickerOptions.length > 0;

  // Suggest the repair's service type as the first operation once the car is at the shop.
  useEffect(() => {
    if (autoDefaultOpAttemptedRef.current) return;
    if (loading || !repair || !isMyShopRepair || !canPickOperationTypes) return;
    if (String(repair.status || '').toLowerCase() !== 'ongoing') return;
    const openOps = (operations || []).filter((op) => !isClosedOperationStatus(op.status));
    if (openOps.length > 0) {
      autoDefaultOpAttemptedRef.current = true;
      return;
    }
    const defaultTypeId = resolveEffectiveServiceTypeId(finalRepairTypeId, repair);
    if (!defaultTypeId) return;
    autoDefaultOpAttemptedRef.current = true;
    let cancelled = false;
    (async () => {
      try {
        setOperationActionId('create');
        const token = await AsyncStorage.getItem('@access_token');
        const created = await createRepairOperation(token, repairId, {
          repair_type_id: parseInt(defaultTypeId, 10),
          sequence: 10,
        });
        if (cancelled) return;
        if (created?.id != null) {
          setOperationsExpanded((prev) => ({ ...prev, [created.id]: true }));
        }
        await refreshRepair();
      } catch {
        if (!cancelled) autoDefaultOpAttemptedRef.current = false;
      } finally {
        if (!cancelled) setOperationActionId(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    loading,
    repair,
    isMyShopRepair,
    canPickOperationTypes,
    operations,
    finalRepairTypeId,
    repairId,
  ]);

  // Keep a single open operation expanded so labor is editable without an extra tap.
  useEffect(() => {
    const openOps = (operations || []).filter((op) => !isClosedOperationStatus(op.status));
    if (openOps.length !== 1) return;
    const onlyId = openOps[0].id;
    setOperationsExpanded((prev) => (prev[onlyId] ? prev : { ...prev, [onlyId]: true }));
  }, [operations]);

  const handleSavePaymentStatus = async (nextStatus) => {
    const statusToSave = nextStatus ?? paymentStatus;
    if (!isShop || !isMyShopRepair || paymentStatusSaving) return false;
    setPaymentStatusSaving(true);
    try {
      const token = await AsyncStorage.getItem('@access_token');
      await updateRepair(token, repairId, { payment_status: statusToSave || 'unpaid' });
      setPaymentStatus(statusToSave);
      await refreshRepair();
      showMessage(t('repairs.detail.paymentStatusUpdated', null, 'Payment status updated'), '', { variant: 'success' });
      return true;
    } catch (err) {
      showMessage(t('repairs.detail.errorTitle', null, 'Error'), parseApiErrorMessage(err, t('repairs.detail.couldNotUpdatePayment', null, 'Could not update payment status.')));
      return false;
    } finally {
      setPaymentStatusSaving(false);
    }
  };

  const shopProfileIdNum = shopProfileId != null ? Number(shopProfileId) : null;

  const shopHasBookedOfferForRepair = useMemo(() => {
    if (!isShop || shopProfileIdNum == null || Number.isNaN(shopProfileIdNum)) return false;
    if (!Array.isArray(offers)) return false;
    return offers.some((o) => o.is_booked && Number(o.shop) === shopProfileIdNum);
  }, [isShop, shopProfileIdNum, offers]);

  /** Shop may see plate when API exposes it (booked job or vehicle authorized for shop). */
  const canViewerSeeVehiclePlate = useMemo(() => {
    if (!repair) return false;
    if (!isShop) return true;
    return Boolean(String(repair.vehicle_license_plate || '').trim());
  }, [repair, isShop]);

  /** VIN for parts — API returns it when shop may see VIN (booked or open lead). */
  const canViewerSeeVehicleVin = useMemo(() => {
    if (!repair) return false;
    if (!isShop) return true;
    return (
      repair.vehicle_vin != null ||
      canViewerSeeVehiclePlate ||
      Boolean(repair.shop_data_access_scope && repair.shop_data_access_scope !== 'none')
    );
  }, [repair, isShop, canViewerSeeVehiclePlate]);

  const canOpenVehicleProfile = useMemo(
    () => isShop && Boolean(repair?.can_open_vehicle_profile && repair?.vehicle),
    [isShop, repair?.can_open_vehicle_profile, repair?.vehicle]
  );

  const displayPartsList = selectedParts.length > 0 ? selectedParts : repairParts;
  const displayPartsTotals = useMemo(
    () => computePartsTotals(displayPartsList),
    [selectedParts, repairParts]
  );
  const repairDerivedTotals = useMemo(() => {
    const currency = repair?.currency || DEFAULT_CURRENCY;
    const parts = repair?.total_parts_customer;
    const labor = repair?.total_labor_customer;
    const grand = repair?.total_repair_customer;
    if (parts == null && labor == null && grand == null) return null;
    return {
      partsSum: parts != null ? parseFloat(parts) : 0,
      laborSum: labor != null ? parseFloat(labor) : 0,
      total: grand != null ? parseFloat(grand) : 0,
      currency,
    };
  }, [
    repair?.total_parts_customer,
    repair?.total_labor_customer,
    repair?.total_repair_customer,
    repair?.currency,
  ]);
  const footerTotals = repairDerivedTotals || {
    partsSum: displayPartsTotals.partsSum,
    laborSum: displayPartsTotals.laborSum,
    total: displayPartsTotals.total,
    currency: repair?.currency || DEFAULT_CURRENCY,
  };
  const hasPartsLines = displayPartsList.length > 0;

  const laborMatchesMenuLowest = useMemo(() => {
    const labor = parseFloat(laborPrice);
    if (!Number.isFinite(labor) || labor <= 0) return false;
    const typeIds = new Set(
      (operations || [])
        .map((op) => Number(op.repair_type_id ?? op.operation_type_id))
        .filter((id) => Number.isFinite(id))
    );
    if (!typeIds.size) return false;
    return (shopServiceMenu || []).some((item) => {
      const id = Number(item?.repair_type_id ?? item?.repair_type);
      if (!typeIds.has(id)) return false;
      const from = parseFloat(item?.labor_from);
      return Number.isFinite(from) && Math.abs(from - labor) < 0.005;
    });
  }, [laborPrice, operations, shopServiceMenu]);

  const summaryPartsAmount = hasPartsLines
    ? displayPartsTotals.partsSum
    : parseFloat(partsPrice) || 0;
  const summaryLaborAmount = parseFloat(laborPrice) || 0;
  const summaryTotalAmount = Math.round((summaryPartsAmount + summaryLaborAmount) * 100) / 100;

  const renderShopEditableFinancialSummary = () => (
    <>
      <Text style={styles.partsSectionLabel}>{t('repairs.detail.repairFinancialSummary', null, 'Repair financial summary')}</Text>
      <View style={styles.summaryRow}>
        <Text style={styles.summaryLabel}>{t('repairs.detail.parts', null, 'Parts')}</Text>
        <Text style={styles.summaryValue}>
          {formatMoneyAmount(summaryPartsAmount, DEFAULT_CURRENCY)}
        </Text>
      </View>
      <View style={styles.summaryRow}>
        <Text style={styles.summaryLabel}>{t('repairs.detail.labor')}</Text>
        <Text style={styles.summaryValue}>
          {formatMoneyAmount(summaryLaborAmount, DEFAULT_CURRENCY)}
        </Text>
      </View>
      <View style={styles.summaryRow}>
        <Text style={[styles.summaryLabel, { fontWeight: '600' }]}>{t('repairs.detail.total')}</Text>
        <Text style={[styles.summaryValue, { fontWeight: '600' }]}>
          {formatMoneyAmount(summaryTotalAmount, DEFAULT_CURRENCY)}
        </Text>
      </View>
      {hasPartsLines ? (
        <Text style={styles.mutedText}>
          {t('repairs.detail.partsFromListHint', null, 'Parts come from your parts list. Edit line items via Manage parts.')}
        </Text>
      ) : (
        <TextInput
          mode="outlined"
          label={t('repairs.detail.partsPrice', null, 'Parts price')}
          keyboardType="numeric"
          value={partsPrice}
          onChangeText={handlePartsChange}
          style={styles.input}
        />
      )}
      <TextInput
        mode="outlined"
        label={t('repairs.detail.operationsPicker.laborPrice', null, 'Labor price')}
        keyboardType="numeric"
        value={laborPrice}
        onChangeText={handleLaborChange}
        style={styles.input}
      />
      {laborMatchesMenuLowest ? (
        <Text style={styles.mutedText}>{t('repairs.detail.laborFromPriceListHint')}</Text>
      ) : null}
      <TextInput
        mode="outlined"
        label={t('repairs.detail.totalPrice', null, 'Total price')}
        keyboardType="numeric"
        value={totalPrice}
        onChangeText={handleTotalChange}
        style={styles.input}
      />
      <Text style={styles.mutedText}>{t('repairs.detail.operationsFinancialHint')}</Text>
      <Text style={styles.mutedText}>{t('repairs.detail.allAmountsInCurrency', { currency: DEFAULT_CURRENCY }, `All amounts are in ${DEFAULT_CURRENCY}.`)}</Text>
    </>
  );

  /** Parts wizard step: show repair totals, edit labor only on Operations / Labor. */
  const renderShopPartsStepFinancialSummary = () => (
    <>
      <Text style={styles.partsSectionLabel}>
        {t('repairs.detail.repairFinancialSummary', null, 'Repair financial summary')}
      </Text>
      <View style={styles.summaryRow}>
        <Text style={styles.summaryLabel}>{t('repairs.detail.parts', null, 'Parts')}</Text>
        <Text style={styles.summaryValue}>
          {formatMoneyAmount(summaryPartsAmount, DEFAULT_CURRENCY)}
        </Text>
      </View>
      <View style={styles.summaryRow}>
        <Text style={styles.summaryLabel}>{t('repairs.detail.labor')}</Text>
        <Text style={styles.summaryValue}>
          {formatMoneyAmount(summaryLaborAmount, DEFAULT_CURRENCY)}
        </Text>
      </View>
      <View style={styles.summaryRow}>
        <Text style={[styles.summaryLabel, { fontWeight: '600' }]}>{t('repairs.detail.total')}</Text>
        <Text style={[styles.summaryValue, { fontWeight: '600' }]}>
          {formatMoneyAmount(summaryTotalAmount, DEFAULT_CURRENCY)}
        </Text>
      </View>
      <Text style={styles.mutedText}>
        {t(
          'repairs.detail.partsStepLaborHint',
          null,
          'Labor is set on Operations / Labor. Edit part lines via Manage parts.'
        )}
      </Text>
      <Text style={styles.mutedText}>
        {t(
          'repairs.detail.allAmountsInCurrency',
          { currency: DEFAULT_CURRENCY },
          `All amounts are in ${DEFAULT_CURRENCY}.`
        )}
      </Text>
    </>
  );

  const openVehicleProfile = useCallback(() => {
    if (!canOpenVehicleProfile) return;
    navigation.navigate('VehicleDetail', {
      vehicleId: String(repair.vehicle),
      backLabel: t('repairs.detail.navRepair'),
      returnTo: 'RepairDetail',
      repairId,
    });
  }, [canOpenVehicleProfile, navigation, repair?.vehicle, repairId, t]);

  const linkedShopProfileId = useMemo(() => {
    const raw = repair?.shop_profile ?? repair?.shop_profile_id;
    if (raw == null || raw === '') return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  }, [repair?.shop_profile, repair?.shop_profile_id]);

  const canOpenShopProfile = useMemo(
    () => !isShop && linkedShopProfileId != null,
    [isShop, linkedShopProfileId]
  );

  const openShopProfile = useCallback(() => {
    if (!canOpenShopProfile || linkedShopProfileId == null) return;
    navigation.navigate('ShopDetail', {
      shopId: linkedShopProfileId,
      vehicleId: repair?.vehicle ? Number(repair.vehicle) : undefined,
      returnTo: 'RepairDetail',
      repairId,
    });
  }, [canOpenShopProfile, linkedShopProfileId, navigation, repair?.vehicle, repairId]);

  const localizedPaymentStatus = useCallback(
    (status) => {
      if (!status) return '—';
      const key = String(status).toLowerCase();
      return t(`repairs.detail.paymentStatusValues.${key}`, null, formatPaymentStatus(status));
    },
    [t]
  );

  const renderLinkedServiceCenterValue = useCallback(
    (name, { emphasize = false } = {}) => {
      const displayName = String(name || '').trim() || '—';
      if (!canOpenShopProfile || displayName === '—') {
        return (
          <Text
            style={[styles.summaryValue, emphasize ? styles.summaryValueEmphasis : null]}
            numberOfLines={2}
          >
            {displayName}
          </Text>
        );
      }
      return (
        <Pressable
          onPress={openShopProfile}
          accessibilityRole="link"
          style={({ pressed }) => [pressed ? { opacity: 0.85 } : null]}
        >
          <Text
            style={[styles.summaryValue, styles.shopNameLink, emphasize ? styles.summaryValueEmphasis : null]}
            numberOfLines={2}
          >
            {displayName}
          </Text>
          <Text style={styles.shopTapHint}>{t('vehicles.detail.tapForShopProfile')}</Text>
        </Pressable>
      );
    },
    [canOpenShopProfile, openShopProfile, t]
  );

  const openHistoryRepair = useCallback(
    (historyRepairId) => {
      if (!historyRepairId) return;
      navigation.push('RepairDetail', { repairId: historyRepairId });
    },
    [navigation]
  );

  const handleAddPart = async () => {
    if (!newPart.shopPartId) {
      Alert.alert(
        t('common.validation', null, 'Validation'),
        t('repairs.detail.selectPartRequired', null, 'Select a part.')
      );
      return;
    }
    try {
      const token = await AsyncStorage.getItem('@access_token');
      await addRepairPart(token, repairId, {
        shop_part_id: parseInt(newPart.shopPartId),
        quantity: parseInt(newPart.quantity),
        price_per_item_at_use: newPart.price,
        note: newPart.note,
      });
      setNewPart({ shopPartId: '', quantity: '1', price: '', note: '' });
      await refreshParts();
    } catch (err) {
      Alert.alert(
        t('repairs.detail.errorTitle', null, 'Error'),
        err.message || t('repairs.detail.failedAddPart', null, 'Failed to add part.')
      );
    }
  };

  const handleDeletePart = async (partId) => {
    try {
      const token = await AsyncStorage.getItem('@access_token');
      await deleteRepairPart(token, repairId, partId);
      await refreshParts();
    } catch (err) {
      Alert.alert(
        t('repairs.detail.errorTitle', null, 'Error'),
        err.message || t('repairs.detail.failedDeletePart', null, 'Failed to delete part.')
      );
    }
  };

  const handleUpdatePart = async (partId, field, value) => {
    try {
      const token = await AsyncStorage.getItem('@access_token');
      await updateRepairPart(token, repairId, partId, { [field]: value });
      await refreshParts();
    } catch (err) {
      Alert.alert(
        t('repairs.detail.errorTitle', null, 'Error'),
        err.message || t('repairs.detail.failedUpdatePart', null, 'Failed to update part.')
      );
    }
  };

  const handleBookOffer = async (selectedOfferId) => {
    if (!selectedOfferId || !repair?.vehicle) {
      Alert.alert(
        t('repairs.detail.errorTitle', null, 'Error'),
        t('repairs.detail.missingOfferOrVehicle', null, 'Missing offer or vehicle information.')
      );
      return;
    }

    try {
      const token = await AsyncStorage.getItem('@access_token');
      await bookOffer(token, selectedOfferId, repair.vehicle);
      Alert.alert(
        t('common.success', null, 'Success'),
        t('repairs.detail.offerBooked', null, 'Offer booked!')
      );
      await refreshRepair();
      await refreshOffers();
    } catch (err) {
      safeError('Booking failed', err);
      Alert.alert(
        t('repairs.detail.errorTitle', null, 'Error'),
        err.message || t('repairs.detail.failedBookOffer', null, 'Failed to book offer')
      );
    }
  };

  const handleUnbookOffer = async (selectedOfferId) => {
    if (!selectedOfferId || !repair?.vehicle) {
      Alert.alert(
        t('repairs.detail.errorTitle', null, 'Error'),
        t('repairs.detail.missingOfferOrVehicle', null, 'Missing offer or vehicle information.')
      );
      return;
    }

    try {
      const token = await AsyncStorage.getItem('@access_token');
      await unbookOffer(token, selectedOfferId, repair.vehicle);
      Alert.alert(
        t('repairs.detail.bookingCancelledTitle', null, 'Booking Cancelled'),
        t('repairs.detail.bookingCancelledBody', null, 'You have cancelled your booking.')
      );
      await refreshRepair();
      await refreshOffers();
    } catch (err) {
      safeError('Cancel booking failed', err);
      Alert.alert(
        t('repairs.detail.errorTitle', null, 'Error'),
        err.message || t('repairs.detail.failedCancelBooking', null, 'Failed to cancel booking')
      );
    }
  };

  const handleDeleteOffer = async (selectedOfferId) => {
    Alert.alert(
      t('repairs.detail.deleteOfferTitle', null, 'Delete offer'),
      t('repairs.detail.deleteOfferConfirm', null, 'Are you sure you want to delete this offer?'),
      [
      { text: t('common.cancel', null, 'Cancel'), style: 'cancel' },
      {
        text: t('common.remove', null, 'Delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            const token = await AsyncStorage.getItem('@access_token');
            await deleteOffer(token, selectedOfferId);
            await refreshOffers();
          } catch (err) {
            Alert.alert(
              t('repairs.detail.errorTitle', null, 'Error'),
              err.message || t('repairs.detail.failedDeleteOffer', null, 'Failed to delete offer')
            );
          }
        },
      },
    ]);
  };

  const handleOpenOfferChat = () => {
    navigation.navigate('RepairChat', { repairId });
  };

  const handleCallShop = async (phone) => {
    if (!phone) return;
    const phoneUrl = `tel:${String(phone).replace(/\s+/g, '')}`;
    // TODO: Track call click attribution for offer analytics.
    const supported = await Linking.canOpenURL(phoneUrl);
    if (!supported) {
      Alert.alert(
        t('repairs.detail.callUnavailableTitle', null, 'Call unavailable'),
        t('repairs.detail.callUnavailableBody', null, 'This device cannot place phone calls.')
      );
      return;
    }
    await Linking.openURL(phoneUrl);
  };

  /** Deduct warehouse for stock-backed lines that are not issued yet (one API call). */
  const autoIssueUnissuedStockParts = async (token) => {
    if (!shopUsesInventory || !canIssueStock) {
      return { issued: 0, failed: 0, errors: [] };
    }
    try {
      const payload = await issueAllRepairPartsFromStock(token, repairId);
      const errors = (payload?.errors || []).map((row) =>
        typeof row?.error === 'string'
          ? row.error
          : JSON.stringify(row?.error || row)
      );
      return {
        issued: Number(payload?.issued) || 0,
        failed: Number(payload?.failed) || errors.length,
        errors,
      };
    } catch (err) {
      return {
        issued: 0,
        failed: 1,
        errors: [
          err.responseText ||
            err.message ||
            t('repairs.detail.stockIssueFailedBody', null, 'Could not issue from stock.'),
        ],
      };
    }
  };

  const handleIssuePartFromStock = async (partId) => {
    try {
      setIssuingPartId(partId);
      const token = await AsyncStorage.getItem('@access_token');
      await issueRepairPartFromStock(token, repairId, partId);
      await refreshParts();
    } catch (err) {
      Alert.alert(
        t('repairs.detail.stockIssueFailedTitle', null, 'Stock issue failed'),
        err.responseText ||
          err.message ||
          t('repairs.detail.stockIssueFailedBody', null, 'Could not issue from stock.')
      );
    } finally {
      setIssuingPartId(null);
    }
  };

  const handleReverseStockIssue = async (partId, partLabel) => {
    // confirmMessage (not Alert.alert) — shop repair wizard on web treats Alert as a no-op,
    // so Reverse never POSTed reverse-stock-issue.
    const confirmed = await confirmMessage(
      t('repairs.detail.reverseStockTitle', null, 'Reverse stock issue?'),
      t(
        'repairs.detail.reverseStockBody',
        { name: partLabel },
        `Return "${partLabel}" to warehouse stock? The part line stays on this repair — only the stock deduction is undone.`
      ),
      {
        confirmLabel: t('repairs.detail.reverseStockConfirm', null, 'Reverse stock issue'),
        cancelLabel: t('common.cancel', null, 'Cancel'),
        destructive: true,
      }
    );
    if (!confirmed) return;
    try {
      setReversingPartId(partId);
      const token = await AsyncStorage.getItem('@access_token');
      await reverseRepairPartStockIssue(token, repairId, partId);
      await refreshParts();
      showMessage(
        t('repairs.detail.reverseStockDoneTitle', null, 'Stock returned'),
        t(
          'repairs.detail.reverseStockDoneBody',
          { name: partLabel },
          `"${partLabel}" was returned to warehouse stock.`
        ),
        { variant: 'success' }
      );
    } catch (err) {
      showMessage(
        t('repairs.detail.reverseStockFailedTitle', null, 'Reverse failed'),
        err.message ||
          err.responseText ||
          t('repairs.detail.reverseStockFailedBody', null, 'Could not reverse stock issue.')
      );
    } finally {
      setReversingPartId(null);
    }
  };

  const renderRepairPartItem = ({ item, hideLabor = false }) => {
    const stockBacked = ['inventory', 'catalog', 'catalog_pick'].includes(item.source_type);
    const partLabel =
      item.partsMaster?.name ||
      item.part_master_detail?.name ||
      item.shop_part_detail?.part?.name ||
      item.description ||
      t('repairs.detail.partFallback', null, 'Part');
    const canIssueThisPart =
      shopUsesInventory &&
      canIssueStock &&
      shopCanManagePartsOnRepair &&
      stockBacked &&
      !item.stock_issued &&
      Boolean(item.shop_part_detail || item.shop_part_id);
    const canReverseStockIssue =
      shopUsesInventory &&
      canIssueStock &&
      shopCanManagePartsOnRepair &&
      item.stock_issued;
    const partBusy = issuingPartId === item.id || reversingPartId === item.id;
    return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: '#ddd', paddingVertical: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ flex: 2 }}>
          {item.partsMaster?.name || item.part_master_detail?.name || item.shop_part_detail?.part?.name || item.description || t('repairs.detail.partFallback', null, 'Part')}
        </Text>
        <Text style={{ flex: 1, textAlign: 'center' }}>{item.quantity}</Text>
        <Text style={{ flex: 1, textAlign: 'center' }}>
          {item.price_per_item_at_use ?? item.price ?? '—'}
        </Text>
        {!hideLabor ? (
          <Text style={{ flex: 1, textAlign: 'center' }}>
            {item.labor_cost ?? item.labor ?? '—'}
          </Text>
        ) : null}
      </View>
      <Text style={{ fontSize: 12, color: '#666', marginTop: 2 }}>
        {repairPartSourceLabel(item.source_type)}
        {item.stock_issued
          ? ` · ${t('repairs.detail.stockIssuedLabel', null, 'Issued from stock')}`
          : stockBacked
            ? ` · ${t('repairs.detail.stockNotIssuedLabel', null, 'Not issued — warehouse qty unchanged')}`
            : ''}
      </Text>
      {canIssueThisPart ? (
        <Button
          mode="outlined"
          compact
          loading={issuingPartId === item.id}
          disabled={partBusy}
          onPress={() => handleIssuePartFromStock(item.id)}
          style={{ alignSelf: 'flex-start', marginTop: 4 }}
        >
          {t('repairs.detail.issueFromStock', null, 'Issue from stock')}
        </Button>
      ) : null}
      {canReverseStockIssue ? (
        <Button
          mode="outlined"
          compact
          loading={reversingPartId === item.id}
          disabled={partBusy}
          onPress={() => handleReverseStockIssue(item.id, partLabel)}
          style={{ alignSelf: 'flex-start', marginTop: 4 }}
          textColor="#b45309"
        >
          {t('repairs.detail.reverseStockConfirm', null, 'Reverse stock issue')}
        </Button>
      ) : null}
      {item.note ? <Text style={{ fontStyle: 'italic', fontSize: 12, marginTop: 2 }}>Note: {item.note}</Text> : null}
    </View>
  );
  };

  if (loading || !repair) {
    return (
      <ScreenBackground safeArea={false}>
        <View style={styles.center}>
          {repairId == null && !loading ? (
            <Text style={{ color: '#fff', textAlign: 'center', paddingHorizontal: 24 }}>
              Repair not found — open this job from your repairs list.
            </Text>
          ) : (
            <ActivityIndicator size="large" color="#fff" />
          )}
        </View>
      </ScreenBackground>
    );
  }

  // Show minimal view only when identity/request fields are missing (not when plate is intentionally hidden).
  const hasMainRepairFields =
    Object.prototype.hasOwnProperty.call(repair, 'vehicle_make') ||
    Object.prototype.hasOwnProperty.call(repair, 'vehicle_model') ||
    Object.prototype.hasOwnProperty.call(repair, 'description') ||
    Object.prototype.hasOwnProperty.call(repair, 'symptoms');
  if (!hasMainRepairFields) {
    const LimitedRepairView = require('./RepairDetailLimitedScreen').default;
    return <LimitedRepairView repair={repair} />;
  }

  const targetingModeLabelMap = {
    all_qualified: t('repairs.detail.targetingAllQualified', null, 'All qualified nearby service centers'),
    selected_centers: t('repairs.detail.targetingSelected', null, 'Selected service centers'),
    verified_only: t('repairs.detail.targetingVerified', null, 'Verified/guaranteed centers only'),
    operator_assisted: t('repairs.detail.targetingOperator', null, 'Platform assisted matching'),
  };
  const targetingLabel = targetingModeLabelMap[repair.request_targeting_mode] || t('repairs.detail.targetingAllQualified', null, 'All qualified nearby service centers');
  const preferredCenterNames = Array.isArray(repair.preferred_service_center_names)
    ? repair.preferred_service_center_names
    : [];
  const statusLower = String(repair.status || '').toLowerCase();
  const sourceLower = String(repair.source || '').toLowerCase();
  const isDone = statusLower === 'done';
  const isOpenStatus = statusLower === 'open';
  const isOngoingStatus = statusLower === 'ongoing';
  const vehicleAtShop = isVehicleAtShop(repair);
  const upcomingAppointment = isUpcomingAppointment(repair);
  const missedAppointment = isStaleMissedAppointment(repair);
  const visitDisplayText = getVisitDisplayText(repair, t);
  const ownerCheckedIn = clientReportedArrival(repair);
  const isOwnerLoggedServiceRecord = sourceLower === 'owner_logged' && isDone;
  const ownerLoggedConfirmation = ownerLoggedConfirmationStatus(repair);
  const hasSelectedShopProvider = Boolean(repair?.shop_profile || repair?.shop_profile_id);
  const hasManualProvider = Boolean(
    String(repair?.manual_service_center_name || '').trim() ||
      String(repair?.manual_service_center_address || '').trim() ||
      String(repair?.manual_service_center_city || '').trim() ||
      String(repair?.manual_service_center_country || '').trim() ||
      String(repair?.manual_service_center_phone || '').trim() ||
      String(repair?.manual_service_center_email || '').trim() ||
      repair?.manual_service_center_latitude != null ||
      repair?.manual_service_center_longitude != null
  );
  const isClientOwner =
    !isShop &&
    (
      currentUserId == null ||
      repair?.client == null ||
      Number(repair.client) === Number(currentUserId)
    );
  const showCancelAppointment =
    canCancelAppointment(repair) && (isClientOwner || (isShop && isMyShopRepair));
  const canRequestServiceCenterConfirmation =
    isOwnerLoggedServiceRecord &&
    isClientOwner &&
    hasSelectedShopProvider &&
    ownerLoggedConfirmation !== 'pending' &&
    ownerLoggedConfirmation !== 'confirmed';
  const canShopRespondToConfirmation =
    isOwnerLoggedServiceRecord &&
    isShop &&
    repair?.shop_profile != null &&
    Number(repair.shop_profile) === Number(shopProfileId) &&
    ownerLoggedConfirmation === 'pending';
  const shouldShowTargetingCardForClient =
    !isDone &&
    !isShop &&
    (repair.request_targeting_mode !== 'all_qualified' || preferredCenterNames.length > 0);
  const repairMedia = normalizeRepairMedia(repair);
  const mediaItems = repairMedia.filter((m) => {
    const type = normalizeMediaType(m);
    return type === 'image' || type === 'photo' || type === 'video';
  });
  const imageMediaItems = mediaItems.filter((m) => {
    const type = normalizeMediaType(m);
    return type === 'image' || type === 'photo';
  });
  const videoMediaItems = mediaItems.filter((m) => normalizeMediaType(m) === 'video');
  const hasFinancialSummary =
    repair.labor_price != null ||
    repair.parts_price != null ||
    repair.total_price != null ||
    repair.calculated_total_price != null;
  const vehicleDisplay =
    `${repair.vehicle_make || ''} ${repair.vehicle_model || ''}`.trim() ||
    t('repairs.detail.vehicleFallback');
  const completionRecordedAt = formatHistoryDate(repair.completed_at || repair.updated_at);
  const summaryCurrency = repair.currency || DEFAULT_CURRENCY;
  const completedServiceTypeName =
    translateRepairTypeLabel(
      {
        slug:
          repair.final_repair_type_slug ||
          repair.effective_repair_type_slug ||
          repair.repair_type_slug,
        repair_type_name:
          repair.final_repair_type_name ||
          repair.effective_repair_type_name ||
          repair.repair_type_name ||
          null,
        name:
          repair.final_repair_type_name ||
          repair.effective_repair_type_name ||
          repair.repair_type_name ||
          null,
      },
      t,
      { locale }
    ) || t('vehicles.detail.notSpecified');
  const qualityWarnings = Array.isArray(repair.quality_warnings) ? repair.quality_warnings : [];
  const showMissingTypeWarning =
    isShop &&
    repair.status === 'ongoing' &&
    Number(repair.shop_profile) === Number(shopProfileId) &&
    !resolveEffectiveServiceTypeId(finalRepairTypeId, repair);
  const isOpenRequest = isOpenStatus;
  const canEditClientRequest = isOpenRequest && isClientOwner;

  const heroReferenceLine = isOwnerLoggedServiceRecord
    ? t('repairs.detail.referenceServiceRecord', { id: repair.id })
    : isOpenStatus
      ? t('repairs.detail.referenceRequest', { id: repair.id })
      : isOngoingStatus
        ? t('repairs.detail.referenceRepair', { id: repair.id })
        : t('repairs.detail.referenceGeneric', { id: repair.id });

  const handleEditRequest = () => {
    if (!canEditClientRequest) return;
    navigation.navigate('CreateRepair', {
      mode: 'edit_request',
      repairId: repair.id,
      vehicleId: repair.vehicle ? String(repair.vehicle) : '',
      repairTypeId: repair.repair_type != null ? String(repair.repair_type) : '',
      symptoms: repair.symptoms || '',
      description: repair.description || '',
      targetingMode: repair.request_targeting_mode || 'all_qualified',
      selectedCenterIds: Array.isArray(repair.preferred_service_centers) ? repair.preferred_service_centers : [],
      requiresGuarantee: !!repair.requires_guarantee,
      preferredRadiusKm:
        repair.preferred_radius_km != null ? String(repair.preferred_radius_km) : '',
      kilometers: repair.kilometers != null ? String(repair.kilometers) : '',
      origin: 'RepairDetail',
      returnTo: 'RepairDetail',
    });
  };

  const requestMediaLibraryPermission = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(
        t('repairs.detail.mediaPermissionTitle'),
        t('repairs.detail.mediaPermissionBody')
      );
      return false;
    }
    return true;
  };

  const handlePickAndUploadPhoto = async () => {
    if (!canEditClientRequest || uploadingMedia) return;
    try {
      const allowed = await requestMediaLibraryPermission();
      if (!allowed) return;
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.8,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      const extension = asset?.fileName?.split('.').pop() || 'jpg';
      const fallbackName = `repair-image-${Date.now()}.${extension}`;
      const mediaItem = {
        uri: asset.uri,
        mediaType: 'image',
        fileName: asset.fileName || fallbackName,
        mimeType: asset.mimeType || 'image/jpeg',
      };
      setUploadingMedia(true);
      const token = await AsyncStorage.getItem('@access_token');
      await uploadRepairMedia(token, repairId, mediaItem);
      await refreshRepair();
    } catch (err) {
      console.error(err);
      Alert.alert(
        t('repairs.detail.mediaUploadFailedTitle'),
        t('repairs.detail.mediaUploadPhotoFailed')
      );
    } finally {
      setUploadingMedia(false);
    }
  };

  const handlePickAndUploadVideo = async () => {
    if (!canEditClientRequest || uploadingMedia) return;
    try {
      const allowed = await requestMediaLibraryPermission();
      if (!allowed) return;
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Videos,
        allowsEditing: false,
        quality: 0.8,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      const extension = asset?.fileName?.split('.').pop() || 'mp4';
      const fallbackName = `repair-video-${Date.now()}.${extension}`;
      const mediaItem = {
        uri: asset.uri,
        mediaType: 'video',
        fileName: asset.fileName || fallbackName,
        mimeType: asset.mimeType || 'video/mp4',
      };
      setUploadingMedia(true);
      const token = await AsyncStorage.getItem('@access_token');
      await uploadRepairMedia(token, repairId, mediaItem);
      await refreshRepair();
    } catch (err) {
      console.error(err);
      Alert.alert(
        t('repairs.detail.mediaUploadFailedTitle'),
        t('repairs.detail.mediaUploadVideoFailed')
      );
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleAddPhotoOrVideo = () => {
    if (!canEditClientRequest || uploadingMedia) return;
    Alert.alert(t('repairs.detail.addPhotoOrVideo'), undefined, [
      { text: t('repairs.detail.mediaPhoto'), onPress: () => { handlePickAndUploadPhoto(); } },
      { text: t('repairs.detail.mediaVideoOption'), onPress: () => { handlePickAndUploadVideo(); } },
      { text: t('common.cancel', null, 'Cancel'), style: 'cancel' },
    ]);
  };

  const handleConfirmDeleteMedia = (mediaItem) => {
    if (!canEditClientRequest || mediaItem.id == null) return;
    Alert.alert(t('repairs.detail.removeMediaTitle'), '', [
      { text: t('common.cancel', null, 'Cancel'), style: 'cancel' },
      {
        text: t('common.remove', null, 'Remove'),
        style: 'destructive',
        onPress: async () => {
          try {
            const token = await AsyncStorage.getItem('@access_token');
            await deleteRepairMedia(token, repairId, mediaItem.id);
            await refreshRepair();
          } catch (err) {
            console.error(err);
            Alert.alert(
              t('repairs.detail.removeMediaFailedTitle'),
              err.message || t('repairs.detail.removeMediaFailedBody')
            );
          }
        },
      },
    ]);
  };

  const handleRequestServiceCenterConfirmation = async () => {
    if (!canRequestServiceCenterConfirmation || requestingConfirmation) return;
    try {
      setRequestingConfirmation(true);
      const token = await AsyncStorage.getItem('@access_token');
      await requestOwnerLoggedRepairConfirmation(token, repairId);
      await refreshRepair();
      Alert.alert(
        t('repairs.detail.confirmationRequestedTitle'),
        t('repairs.detail.confirmationRequestedBody')
      );
    } catch (err) {
      Alert.alert(
        t('repairs.detail.confirmationRequestFailedTitle'),
        parseApiErrorMessage(err, t('repairs.detail.pleaseTryAgain'))
      );
    } finally {
      setRequestingConfirmation(false);
    }
  };

  const pendingReschedule = repair?.pending_reschedule_proposal;
  const rescheduleInitiator = pendingReschedule?.initiated_by || 'shop';
  const pendingFromShop = rescheduleInitiator === 'shop';
  const pendingFromOwner = rescheduleInitiator === 'owner';

  const handleShopArrival = async () => {
    try {
      setRespondingArrival(true);
      const token = await AsyncStorage.getItem('@access_token');
      await shopConfirmVehicleArrival(token, repairId);
      await refreshRepair();
      Alert.alert(
        t('partnerDashboard.calendar.vehicleArrivedTitle'),
        t('repairs.detail.vehicleArrivedBody')
      );
    } catch (err) {
      Alert.alert(
        t('repairs.detail.couldNotConfirmArrival'),
        parseApiErrorMessage(err, t('repairs.detail.pleaseTryAgain'))
      );
    } finally {
      setRespondingArrival(false);
    }
  };

  const handleShopPickup = async () => {
    try {
      setRespondingPickup(true);
      const token = await AsyncStorage.getItem('@access_token');
      await shopConfirmVehiclePickup(token, repairId);
      await refreshRepair();
      showMessage(
        t('repairs.detail.pickupConfirmedTitle', null, 'Vehicle handed over'),
        t(
          'repairs.detail.pickupConfirmedShopBody',
          null,
          'Pickup recorded. If settlement was pay-on-pickup, payment is marked paid.'
        ),
        { variant: 'success' }
      );
    } catch (err) {
      showMessage(
        t('repairs.detail.couldNotConfirmPickup', null, 'Could not confirm pickup'),
        parseApiErrorMessage(err, t('repairs.detail.pleaseTryAgain')),
        { variant: 'error' }
      );
    } finally {
      setRespondingPickup(false);
    }
  };

  const handleClientPickup = async () => {
    try {
      setRespondingPickup(true);
      const token = await AsyncStorage.getItem('@access_token');
      await clientReportVehiclePickup(token, repairId);
      await refreshRepair();
      showMessage(
        t('repairs.detail.pickupConfirmedTitle', null, 'Vehicle handed over'),
        t(
          'repairs.detail.pickupConfirmedClientBody',
          null,
          'Thanks — we recorded that you collected your vehicle.'
        ),
        { variant: 'success' }
      );
    } catch (err) {
      showMessage(
        t('repairs.detail.couldNotConfirmPickup', null, 'Could not confirm pickup'),
        parseApiErrorMessage(err, t('repairs.detail.pleaseTryAgain')),
        { variant: 'error' }
      );
    } finally {
      setRespondingPickup(false);
    }
  };

  const handleRequestVehicleHistory = async () => {
    const vehicleId = repair?.vehicle?.id || repair?.vehicle;
    if (!vehicleId) {
      showMessage(t('common.error'), t('repairs.detail.historyAccess.missingVehicle'));
      return;
    }
    try {
      setRequestingHistoryAccess(true);
      const data = await createVehicleAccessRequest(vehicleId, {
        related_repair_id: repairId,
        shop_profile_id: shopProfileIdNum || linkedShopProfileId || undefined,
        reason: t('repairs.detail.historyAccess.defaultReason'),
        requested_scope: 'BASIC_SERVICE_HISTORY',
        channel: 'qr_in_person',
      });
      setHistoryAccessRequest(data);
    } catch (err) {
      let errorBody = null;
      try {
        errorBody = err?.responseText ? JSON.parse(err.responseText) : null;
      } catch {
        errorBody = null;
      }
      const code = err?.code || errorBody?.code;
      const isDuplicatePending =
        code === 'duplicate_pending' ||
        code === 'already_pending' ||
        (Number(err?.status) === 409 && /pending|duplicate/i.test(String(code || '')));

      // If the API ever returns the existing pending request/token, restore the card.
      const existingRequest =
        errorBody?.request ||
        errorBody?.access_request ||
        (errorBody?.id && errorBody?.status ? errorBody : null);
      if (existingRequest?.id) {
        setHistoryAccessRequest((prev) => ({
          ...prev,
          ...existingRequest,
          authorization_token:
            existingRequest.authorization_token || prev?.authorization_token,
          authorization_code:
            existingRequest.authorization_code || prev?.authorization_code,
          qr_payload: existingRequest.qr_payload || prev?.qr_payload,
        }));
      }

      if (isDuplicatePending) {
        showMessage(
          t('repairs.detail.historyAccess.alreadySentTitle'),
          t('repairs.detail.historyAccess.alreadySent')
        );
        return;
      }

      const fallback =
        code === 'shop_ineligible'
          ? t('repairs.detail.historyAccess.shopIneligible')
          : t('repairs.detail.historyAccess.requestFailed');
      showMessage(
        t('repairs.detail.historyAccess.requestFailed'),
        parseApiErrorMessage(err, fallback)
      );
    } finally {
      setRequestingHistoryAccess(false);
    }
  };

  const refreshHistoryAccessRequest = async () => {
    if (!historyAccessRequest?.id) return;
    const vehicleId = repair?.vehicle?.id || repair?.vehicle;
    if (!vehicleId) return;
    try {
      const data = await getVehicleAccessRequest(vehicleId, historyAccessRequest.id);
      setHistoryAccessRequest((prev) => ({
        ...prev,
        ...data,
        authorization_token: prev?.authorization_token,
        authorization_code: prev?.authorization_code,
        qr_payload: prev?.qr_payload,
      }));
      if (data.status === 'approved' || data.status === 'partially_approved') {
        await refreshRepair();
      }
    } catch (err) {
      // Keep showing the last known waiting card.
    }
  };

  const handleClientArrival = async () => {
    try {
      setRespondingArrival(true);
      const token = await AsyncStorage.getItem('@access_token');
      await clientReportVehicleArrival(token, repairId);
      await refreshRepair();
      Alert.alert(
        t('repairs.detail.checkedInTitle'),
        t('repairs.detail.checkedInBody')
      );
    } catch (err) {
      Alert.alert(
        t('repairs.detail.couldNotCheckIn'),
        parseApiErrorMessage(err, t('repairs.detail.pleaseTryAgain'))
      );
    } finally {
      setRespondingArrival(false);
    }
  };

  const handleCancelAppointment = () => {
    Alert.alert(
      t('repairs.detail.cancelAppointmentTitle'),
      isShop
        ? t('repairs.detail.cancelAppointmentShopBody')
        : t('repairs.detail.cancelAppointmentOwnerBody'),
      [
        { text: t('repairs.detail.keepAppointment'), style: 'cancel' },
        {
          text: t('repairs.detail.cancelAppointment'),
          style: 'destructive',
          onPress: async () => {
            try {
              setCancelingAppointment(true);
              const token = await AsyncStorage.getItem('@access_token');
              await cancelScheduledAppointment(token, repairId);
              await markRepairNotificationsRead(repairId, {
                setNotifications,
                refreshUnreadFromRest,
              });
              await refreshRepair();
              Alert.alert(
                t('repairs.detail.appointmentCanceled'),
                t('repairs.detail.appointmentCanceledBody')
              );
            } catch (err) {
              Alert.alert(
                t('repairs.detail.couldNotCancel'),
                parseApiErrorMessage(err, t('repairs.detail.pleaseTryAgain'))
              );
            } finally {
              setCancelingAppointment(false);
            }
          },
        },
      ]
    );
  };

  const handleCancelOpenRequest = () => {
    if (!canEditClientRequest || cancelingRequest) return;
    Alert.alert(
      t('repairs.detail.cancelRequestTitle'),
      t('repairs.detail.cancelRequestBody'),
      [
        { text: t('repairs.detail.keepRequest'), style: 'cancel' },
        {
          text: t('repairs.detail.cancelRequestConfirm'),
          style: 'destructive',
          onPress: async () => {
            try {
              setCancelingRequest(true);
              const token = await AsyncStorage.getItem('@access_token');
              await cancelOpenRepairRequest(token, repairId);
              await markRepairNotificationsRead(repairId, {
                setNotifications,
                refreshUnreadFromRest,
              });
              await refreshRepair();
              Alert.alert(
                t('repairs.detail.requestCanceledTitle'),
                t('repairs.detail.requestCanceledBody')
              );
            } catch (err) {
              Alert.alert(
                t('repairs.detail.couldNotCancelRequest'),
                parseApiErrorMessage(err, t('repairs.detail.pleaseTryAgain'))
              );
            } finally {
              setCancelingRequest(false);
            }
          },
        },
      ]
    );
  };

  const afterRescheduleAction = async (action) => {
    await markRepairNotificationsRead(repairId, {
      setNotifications,
      refreshUnreadFromRest,
    });
    await refreshRepair();
    if (returnTo === 'ClientActivity' || returnTo === 'ClientNotifications') {
      navigation.goBack();
      return;
    }
    Alert.alert(
      action === 'accept'
        ? t('repairs.detail.newTimeConfirmedTitle')
        : t('repairs.detail.rescheduleDeclinedTitle'),
      action === 'accept'
        ? t('repairs.detail.newTimeConfirmedBody')
        : t('repairs.detail.rescheduleDeclinedBody')
    );
  };

  const handleRescheduleResponse = async (action) => {
    if (!pendingReschedule || respondingReschedule || isShop || !pendingFromShop) return;
    try {
      setRespondingReschedule(true);
      const token = await AsyncStorage.getItem('@access_token');
      await respondRepairReschedule(token, repairId, {
        proposalId: pendingReschedule.id,
        action,
      });
      await afterRescheduleAction(action);
    } catch (err) {
      Alert.alert(
        t('repairs.detail.couldNotRespond'),
        parseApiErrorMessage(err, t('repairs.detail.pleaseTryAgain'))
      );
    } finally {
      setRespondingReschedule(false);
    }
  };

  const handleShopRescheduleResponse = async (action) => {
    if (!pendingReschedule || respondingReschedule || !isShop || !pendingFromOwner) return;
    try {
      setRespondingReschedule(true);
      const token = await AsyncStorage.getItem('@access_token');
      await shopRespondRepairReschedule(token, repairId, {
        proposalId: pendingReschedule.id,
        action,
      });
      await refreshRepair();
      Alert.alert(
        action === 'accept'
          ? t('repairs.detail.timeConfirmedTitle')
          : t('repairs.detail.suggestionDeclinedTitle'),
        action === 'accept'
          ? t('repairs.detail.timeConfirmedBody')
          : t('repairs.detail.suggestionDeclinedBody')
      );
    } catch (err) {
      Alert.alert(
        t('repairs.detail.couldNotRespond'),
        parseApiErrorMessage(err, t('repairs.detail.pleaseTryAgain'))
      );
    } finally {
      setRespondingReschedule(false);
    }
  };

  const openCounterModal = () => {
    const base = pendingReschedule?.proposed_start
      ? new Date(pendingReschedule.proposed_start)
      : applyDayOffset(new Date(), 1, new Date());
    setCounterDate(base);
    setCounterTimeSlot(
      `${base.getHours().toString().padStart(2, '0')}:${base.getMinutes().toString().padStart(2, '0')}`
    );
    setCounterDayOffset(1);
    setCounterNote('');
    setCounterModalVisible(true);
  };

  const submitCounter = async () => {
    const start = applyTimeSlotToDate(counterDate, counterTimeSlot);
    const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
    try {
      setSubmittingCounter(true);
      const token = await AsyncStorage.getItem('@access_token');
      await counterRepairReschedule(token, repairId, {
        scheduledStart: start.toISOString(),
        scheduledEnd: end.toISOString(),
        note: counterNote,
      });
      setCounterModalVisible(false);
      await markRepairNotificationsRead(repairId, {
        setNotifications,
        refreshUnreadFromRest,
      });
      await refreshRepair();
      Alert.alert(
        t('repairs.detail.suggestionSentTitle'),
        t('repairs.detail.suggestionSentBody')
      );
      if (returnTo === 'ClientActivity' || returnTo === 'ClientNotifications') {
        navigation.goBack();
      }
    } catch (err) {
      Alert.alert(
        t('repairs.detail.couldNotSend'),
        parseApiErrorMessage(err, t('repairs.detail.pleaseTryAgain'))
      );
    } finally {
      setSubmittingCounter(false);
    }
  };

  const handleShopConfirmationResponse = async (action) => {
    if (!canShopRespondToConfirmation || respondingConfirmation) return;
    const run = async (note) => {
      try {
        setRespondingConfirmation(true);
        const token = await AsyncStorage.getItem('@access_token');
        await respondOwnerLoggedRepairConfirmation(token, repairId, {
          action,
          note: note || undefined,
        });
        await refreshRepair();
        Alert.alert(
          action === 'confirm'
            ? t('repairs.detail.recordConfirmedTitle')
            : t('repairs.detail.recordRejectedTitle'),
          action === 'confirm'
            ? t('repairs.detail.recordConfirmedBody')
            : t('repairs.detail.recordRejectedBody')
        );
      } catch (err) {
        Alert.alert(
          t('repairs.detail.couldNotSubmitResponse'),
          parseApiErrorMessage(err, t('repairs.detail.pleaseTryAgain'))
        );
      } finally {
        setRespondingConfirmation(false);
      }
    };

    if (action === 'confirm') {
      await run('');
      return;
    }
    Alert.alert(
      t('repairs.detail.rejectConfirmationTitle'),
      t('repairs.detail.rejectConfirmationBody'),
      [
        { text: t('common.cancel', null, 'Cancel'), style: 'cancel' },
        {
          text: t('repairs.detail.reject'),
          style: 'destructive',
          onPress: () => run(t('repairs.detail.rejectConfirmationNote')),
        },
      ]
    );
  };

  const handleExportPartsRequest = async () => {
    if (!isShop || !repair?.id || !shopProfileId || exportingParts) return;
    const extra = String(partsExportExtra || '').trim();
    try {
      setExportingParts(true);
      const token = await AsyncStorage.getItem('@access_token');
      const payload = await getPartsExport(token, repair.id, shopProfileId, extra || undefined);
      await presentPartsExportShareSheet(payload.share_text, { title: 'Parts request' });
    } catch (err) {
      Alert.alert(
        t('repairs.detail.exportFailedTitle', null, 'Export failed'),
        parseApiErrorMessage(
          err,
          t('repairs.detail.exportFailedBody', null, 'Could not build parts export.')
        )
      );
    } finally {
      setExportingParts(false);
    }
  };

  const displayPartsForExport = selectedParts.length > 0 ? selectedParts : repairParts;
  const shopCanManagePartsOnRepair =
    isShop &&
    shopProfileId != null &&
    !isDone &&
    (parseInt(repair?.shop_profile, 10) === shopProfileId ||
      offers.some((o) => parseInt(o.shop, 10) === shopProfileId));

  const shopCanFinalizeOngoing =
    isShop &&
    repair?.status === 'ongoing' &&
    shopProfileId != null &&
    Number(repair.shop_profile) === Number(shopProfileId);

  const showOffersPhase = isOpenStatus && !isDone;

  const navigateToManageParts = () => {
    if (repair.status === 'done') {
      Alert.alert(t('repairs.detail.completedCannotEdit', null, 'This repair is completed and can no longer be edited.'));
      return;
    }
    navigation.navigate('SelectRepairParts', {
      currentParts: displayPartsForExport.map((p) => ({
        partsMasterId:
          p.partsMasterId ||
          p.part_master ||
          p.part_master_detail?.id ||
          p.partsMaster?.id ||
          p.shop_part?.part?.id,
        shopPartId: p.shopPartId || p.shop_part_id || p.shop_part?.id,
        quantity: p.quantity || 1,
        price: p.price || p.price_per_item_at_use || '',
        labor: p.labor || p.labor_cost || '',
        note: p.note || '',
        partsMaster:
          p.partsMaster || p.part_master_detail || p.parts_master_detail || p.shop_part_detail?.part || {},
      })),
      vehicleId: repair.vehicle?.toString() || '',
      repairTypeId:
        repair.final_repair_type?.toString() ||
        repair.repair_type?.toString() ||
        '',
      description: editDescription || '',
      kilometers: repair.kilometers?.toString() || '',
      status: repair.status || 'open',
      returnTo: 'RepairDetail',
      repairId,
    });
  };

  const renderShopFinalizeServiceTypeCard = () => {
    if (!shopCanFinalizeOngoing) return null;
    const selectedId = resolveEffectiveServiceTypeId(finalRepairTypeId, repair);
    const selectedOption =
      operationTypePickerOptions.find((row) => String(row.id) === String(selectedId)) ||
      repairTypes.find((row) => String(row.id) === String(selectedId));
    const selectedLabel = selectedOption
      ? translateRepairTypeLabel(selectedOption, t, { locale }) || selectedOption.name
      : '';
    return (
      <FloatingCard
        style={[
          styles.lightActionCard,
          finalizeTypeError ? styles.lightActionCardError : null,
        ]}
      >
        <Text style={styles.cardSectionTitle}>{t('repairs.detail.finalServiceType')}</Text>
        <Text style={styles.cardBodyText}>{t('repairs.detail.finalServiceTypeHelp')}</Text>
        <Pressable
          onPress={handleOpenFinalizeServiceTypePicker}
          style={[
            styles.finalizeTypePickerButton,
            finalizeTypeError ? styles.finalizeTypePickerButtonError : null,
          ]}
          accessibilityRole="button"
          accessibilityLabel={t('repairs.detail.finalServiceTypePickerTitle')}
        >
          <Text
            style={[
              styles.finalizeTypePickerValue,
              !selectedLabel ? styles.finalizeTypePickerPlaceholder : null,
            ]}
            numberOfLines={2}
          >
            {selectedLabel || t('repairs.detail.selectServiceType')}
          </Text>
          <Text style={styles.finalizeTypePickerAction}>
            {selectedLabel
              ? t('repairs.detail.changeFinalServiceType')
              : t('repairs.detail.chooseFinalServiceType')}
          </Text>
        </Pressable>
        {finalizeTypeError ? (
          <Text style={styles.errorText}>{finalizeTypeError}</Text>
        ) : showMissingTypeWarning ? (
          <Text style={styles.warningTextOnLight}>
            {t('repairs.detail.serviceTypeMissingWarning')}
          </Text>
        ) : null}
      </FloatingCard>
    );
  };

  const renderPaymentStatusSelector = ({ saveOnSelect = false } = {}) => {
    const selectedHint =
      getPaymentStatusOptions(t).find((opt) => opt.value === paymentStatus)?.hint || '';
    return (
      <View style={styles.completionSection}>
        <Text style={styles.cardSectionTitle}>{t('repairs.detail.paymentStatusTitle', null, 'Payment status')}</Text>
        <Text style={styles.cardBodyText}>
          {saveOnSelect
            ? t('repairs.detail.paymentStatusHelpSave', null, 'Update when the customer pays — e.g. mark Paid on pickup, or Monthly invoice for fleet accounts.')
            : t('repairs.detail.paymentStatusHelpFinalize', null, 'Finalize when the work is finished — payment does not block completion. Mark how money was handled: paid on pickup for retail, or unpaid / monthly invoice for fleet and company accounts.')}
        </Text>
        <View style={styles.paymentChipRow}>
          {getPaymentStatusOptions(t).map((opt) => {
            const selected = paymentStatus === opt.value;
            return (
              <Pressable
                key={opt.value}
                onPress={() => {
                  setPaymentStatus(opt.value);
                  if (saveOnSelect) {
                    handleSavePaymentStatus(opt.value);
                  }
                }}
                disabled={saveOnSelect && paymentStatusSaving}
                style={[
                  styles.paymentChip,
                  selected ? styles.paymentChipSelected : null,
                  saveOnSelect && paymentStatusSaving ? styles.paymentChipDisabled : null,
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected }}
              >
                <Text
                  style={[styles.paymentChipText, selected ? styles.paymentChipTextSelected : null]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {selectedHint ? <Text style={styles.cardBodyText}>{selectedHint}</Text> : null}
        {saveOnSelect ? (
          <Button
            mode="outlined"
            loading={paymentStatusSaving}
            disabled={paymentStatusSaving}
            onPress={() => handleSavePaymentStatus()}
            style={styles.progressButton}
          >
            {t('repairs.detail.savePaymentStatus', null, 'Save payment status')}
          </Button>
        ) : null}
      </View>
    );
  };

  const renderPartsSupplierSection = () => {
    if (!isShop || !repair?.id || !shopCanManagePartsOnRepair) return null;
    const exportPartCount = displayPartsForExport.length;
    const collapsedHint =
      exportPartCount > 0
        ? t(
            exportPartCount === 1
              ? 'repairs.detail.partsSupplierCollapsedWithCount'
              : 'repairs.detail.partsSupplierCollapsedWithCountPlural',
            { count: exportPartCount },
            `${exportPartCount} part${exportPartCount === 1 ? '' : 's'} · tap to export`
          )
        : t('repairs.detail.partsSupplierCollapsedEmpty', null, 'Export VIN & parts to supplier');
    return (
      <View style={styles.partsSupplierSection}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: partsSupplierExpanded }}
          onPress={() => setPartsSupplierExpanded((prev) => !prev)}
          style={styles.partsSupplierHeader}
        >
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={[styles.partsSectionLabel, { marginTop: 0, marginBottom: 2 }]}>
              {t('repairs.detail.partsSupplierTitle', null, 'Parts supplier request')}
            </Text>
            {!partsSupplierExpanded ? (
              <Text style={styles.mutedText}>{collapsedHint}</Text>
            ) : null}
          </View>
          <MaterialCommunityIcons
            name={partsSupplierExpanded ? 'chevron-up' : 'chevron-down'}
            size={22}
            color={COLORS.TEXT_MUTED || '#888'}
          />
        </Pressable>
        {partsSupplierExpanded ? (
          <View style={{ marginTop: 8 }}>
            <Text style={styles.mutedText}>
              {t('repairs.detail.partsSupplierHelp', null, 'Export VIN, year, engine, and parts on this repair to your supplier via email or Viber.')}
            </Text>
            {exportPartCount > 0 ? (
              <View style={{ marginBottom: 8, marginTop: 4 }}>
                {displayPartsForExport.map((p, idx) => (
                  <Text key={idx} style={styles.detailLine}>
                    •{' '}
                    {p.partsMaster?.name ||
                      p.part_master_detail?.name ||
                      p.parts_master_detail?.name ||
                      p.shop_part_detail?.part?.name ||
                      t('repairs.detail.partFallback', null, 'Part')}{' '}
                    ×{p.quantity || 1}
                  </Text>
                ))}
              </View>
            ) : (
              <Text style={styles.mutedText}>
                {t('repairs.detail.partsSupplierEmpty', null, 'No parts yet — add parts above or typical parts will be suggested from the service type.')}
              </Text>
            )}
            <TextInput
              mode="outlined"
              label={t('repairs.detail.extraPartsLabel', null, 'Extra parts (comma-separated)')}
              value={partsExportExtra}
              onChangeText={setPartsExportExtra}
              style={styles.input}
            />
            <Button
              mode="contained-tonal"
              icon="share-variant"
              loading={exportingParts}
              disabled={exportingParts}
              onPress={handleExportPartsRequest}
            >
              {t('repairs.detail.exportPartsRequest', null, 'Export parts request')}
            </Button>
          </View>
        ) : null}
      </View>
    );
  };

  const renderOffersSection = () => {
    if (isDone || !showOffersPhase) return null;
    return (
      <Card
        mode="outlined"
        style={[styles.headerCard, !isShop && styles.offersProminentCard]}
      >
        <Card.Title
          title={
            !isShop && offers.length > 0
              ? t('repairs.detail.offersWithCount', { count: offers.length })
              : t('repairs.detail.offers')
          }
          subtitle={
            !isShop && offers.length > 0
              ? t('repairs.detail.compareAndBook')
              : undefined
          }
        />
        <Card.Content>
          {isShop && shopProfileId !== null && !offers.some((o) => parseInt(o.shop) === shopProfileId) && (
            <Button
              mode="contained"
              onPress={() =>
                navigateToPartnerRepairOffer(navigation, repairId, {
                  selectedOfferParts: [],
                  repair: {
                    id: repairId,
                    client_preferred_start: repair?.client_preferred_start || null,
                    client_preferred_end: repair?.client_preferred_end || null,
                    availability_notes: repair?.availability_notes || null,
                  },
                })
              }
              style={{ marginBottom: 10 }}
            >
              {t('partnerDashboard.actions.sendOffer')}
            </Button>
          )}
          {offers.length === 0 ? (
            <>
              <Text style={styles.offerEmptyText}>
                {isShop
                  ? t('repairs.detail.offersEmptyShop', null, 'Be the first to send an offer.')
                  : t(
                      'repairs.detail.offersEmptyClient',
                      null,
                      'Service centers have not sent offers yet.'
                    )}
              </Text>
              <Text style={styles.offerEmptyHint}>
                {isShop
                  ? t(
                      'repairs.detail.offersEmptyShopHint',
                      null,
                      'Send an offer to start the conversation.'
                    )
                  : t(
                      'repairs.detail.offersEmptyClientHint',
                      null,
                      'Chat becomes available after a service center sends an offer.'
                    )}
              </Text>
            </>
          ) : (
            (() => {
              const hasBooked = offers.some((o) => o.is_booked);
              const sortedOffers = [...offers].sort((a, b) => (b.is_booked ? 1 : 0) - (a.is_booked ? 1 : 0));
              return sortedOffers.map((offer) => (
                <FloatingCard key={offer.id} style={styles.offerCard}>
                  <View style={styles.offerTopRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.offerShopName}>
                        {offer.shop_name ||
                          offer.shop_profile_name ||
                          t('repairs.detail.serviceCenter', null, 'Service center')}
                      </Text>
                      <View style={styles.offerBadgesRow}>
                        {offer.is_booked ? (
                          <View style={styles.offerBadgeBooked}>
                            <Text style={styles.offerBadgeBookedText}>
                              {t('repairs.detail.offerBooked', null, 'Booked')}
                            </Text>
                          </View>
                        ) : (
                          <View style={styles.offerBadgeSoft}>
                            <Text style={styles.offerBadgeSoftText}>
                              {t('repairs.detail.bestMatch', null, 'Best match')}
                            </Text>
                          </View>
                        )}
                        <View style={styles.offerBadgeSoft}>
                          <Text style={styles.offerBadgeSoftText}>
                            {t('repairs.detail.fastResponse', null, 'Fast response')}
                          </Text>
                        </View>
                      </View>
                    </View>
                    <Text style={styles.offerPrice}>{formatOfferPrimaryPrice(offer, DEFAULT_CURRENCY, t)}</Text>
                    {(() => {
                      const pricing = formatOfferPricingLines(offer);
                      if (pricing.estimateLine && pricing.quotedLine) {
                        return (
                          <Text style={styles.offerMetaText}>
                            {t(
                              'repairs.detail.estimateAbbrev',
                              { amount: pricing.estimateLine.replace(/^Estimate\s+/, '') },
                              `Est. ${pricing.estimateLine.replace(/^Estimate\s+/, '')}`
                            )}
                          </Text>
                        );
                      }
                      return null;
                    })()}
                  </View>

                  <Text style={styles.offerDescription}>
                    {offer.description ||
                      t('repairs.detail.proposalAvailable', null, 'Service proposal available.')}
                  </Text>
                  {offer.availability_note ? (
                    <Text style={styles.offerMetaText}>
                      {t(
                        'repairs.detail.offerAvailability',
                        { note: offer.availability_note },
                        `Availability: ${offer.availability_note}`
                      )}
                    </Text>
                  ) : offer.available_from ? (
                    <Text style={styles.offerMetaText}>
                      {t(
                        'repairs.detail.offerAvailableFrom',
                        { date: new Date(offer.available_from).toLocaleString() },
                        `Available from: ${new Date(offer.available_from).toLocaleString()}`
                      )}
                    </Text>
                  ) : null}
                  {offer.is_guaranteed ? (
                    <View style={styles.offerBadgeSoft}>
                      <Text style={styles.offerBadgeSoftText}>
                        {t('repairs.detail.guaranteeIncluded', null, 'Guarantee included')}
                      </Text>
                    </View>
                  ) : null}
                  {offer.parts?.length ? (
                    <Text style={styles.offerMetaText}>
                      {t(
                        'repairs.detail.includedParts',
                        { count: offer.parts.length },
                        `Included parts: ${offer.parts.length}`
                      )}
                    </Text>
                  ) : null}
                  {offer.estimated_duration_minutes ? (
                    <Text style={styles.offerMetaText}>
                      {t(
                        'repairs.detail.estimatedDuration',
                        { minutes: offer.estimated_duration_minutes },
                        `Estimated duration: ${offer.estimated_duration_minutes} min`
                      )}
                    </Text>
                  ) : null}

                  <View style={styles.offerActionsRow}>
                    {isShop && shopProfileId !== null && parseInt(offer.shop) === shopProfileId && (
                      <>
                        <Button
                          mode="outlined"
                          onPress={() =>
                            navigateToPartnerRepairOffer(navigation, repairId, {
                              offerId: offer.id,
                              existingOffer: offer,
                              selectedOfferParts: offer.parts || [],
                            })
                          }
                        >
                          {t('repairs.detail.editOffer', null, 'Edit offer')}
                        </Button>
                        <Button mode="text" textColor="#dc2626" onPress={() => handleDeleteOffer(offer.id)}>
                          {t('repairs.detail.deleteOffer', null, 'Delete offer')}
                        </Button>
                        <Button mode="outlined" onPress={handleOpenOfferChat}>
                          {t('repairs.detail.openChat', null, 'Open chat')}
                        </Button>
                        {offer.phone_call_allowed && (offer.shop_phone_e164 || offer.shop_phone) ? (
                          <Button
                            mode="text"
                            onPress={() => handleCallShop(offer.shop_phone_e164 || offer.shop_phone)}
                          >
                            {t('repairs.detail.call', null, 'Call')}
                          </Button>
                        ) : null}
                      </>
                    )}
                    {!isShop && (
                      <>
                        {!hasBooked && !offer.is_booked && offer.is_active !== false && offer.can_book !== false ? (
                          <Button mode="contained" onPress={() => handleBookOffer(offer.id)}>
                            {offer.is_promotion
                              ? t('repairs.detail.bookPromotion', null, 'Book promotion')
                              : t('repairs.detail.bookOffer', null, 'Book offer')}
                          </Button>
                        ) : null}
                        {!hasBooked && !offer.is_booked && offer.is_active === false ? (
                          <Text style={styles.offerMetaText}>
                            {t(
                              'repairs.detail.offerSuperseded',
                              null,
                              'Replaced by a newer offer from this center.'
                            )}
                          </Text>
                        ) : null}
                        <Button mode="outlined" onPress={handleOpenOfferChat}>
                          {t('repairs.detail.openChat', null, 'Open chat')}
                        </Button>
                        {offer.phone_call_allowed && (offer.shop_phone_e164 || offer.shop_phone) ? (
                          <Button
                            mode="text"
                            onPress={() => handleCallShop(offer.shop_phone_e164 || offer.shop_phone)}
                          >
                            {t('repairs.detail.call', null, 'Call')}
                          </Button>
                        ) : null}
                        {offer.is_booked ? (
                          <Button mode="text" onPress={() => handleUnbookOffer(offer.id)}>
                            {t('repairs.detail.cancelBooking', null, 'Cancel booking')}
                          </Button>
                        ) : null}
                      </>
                    )}
                  </View>
                </FloatingCard>
              ));
            })()
          )}
        </Card.Content>
      </Card>
    );
  };

  const renderHeroSummaryCard = () => (
            <AppCard variant="dark" style={styles.heroWrap} contentStyle={styles.heroInner}>
              <Pressable
                disabled={!canOpenVehicleProfile}
                onPress={openVehicleProfile}
                style={({ pressed }) => [pressed && canOpenVehicleProfile ? { opacity: 0.9 } : null]}
              >
                <View style={styles.heroTop}>
                  <View style={styles.heroTextCol}>
                    <Text style={styles.heroTitle}>{vehicleDisplay}</Text>
                    <Text
                      style={canViewerSeeVehiclePlate ? styles.heroPlate : styles.heroPlateHidden}
                    >
                      {canViewerSeeVehiclePlate
                        ? (String(repair.vehicle_license_plate || '').trim() || '—')
                        : t('repairs.detail.plateHiddenUntilBooking')}
                    </Text>
                    {canOpenVehicleProfile ? (
                      <Text style={styles.heroVehicleLink}>{t('repairs.detail.tapOpenVehicleProfile')}</Text>
                    ) : null}
                    {isShop && (canViewerSeeVehicleVin || canViewerSeeVehiclePlate) ? (
                      <Text style={styles.heroMeta}>
                        {t('repairs.detail.vinLabel')}:{' '}
                        {String(repair.vehicle_vin || '').trim() ||
                          t(
                            'repairs.detail.vinMissing',
                            null,
                            'Not on file — ask the owner before ordering parts'
                          )}
                      </Text>
                    ) : repair.vehicle_vin ? (
                      <Text style={styles.heroMeta}>
                        {t('repairs.detail.vinLabel')}: {repair.vehicle_vin}
                      </Text>
                    ) : null}
                    <Text style={styles.heroReference}>{heroReferenceLine}</Text>
                    {isDone && repair.completed_at ? (
                      <Text style={styles.heroMeta}>
                        {t('repairs.detail.completedAtLabel')}{' '}
                        {new Date(repair.completed_at).toLocaleString()}
                      </Text>
                    ) : null}
                    {repair.scheduled_start ? (
                      <Text style={styles.heroMeta}>
                        {t('repairs.detail.scheduled')}{' '}
                        {new Date(repair.scheduled_start).toLocaleString()}
                      </Text>
                    ) : null}
                    {repair.scheduled_end ? (
                      <Text style={styles.heroMeta}>
                        {isDone
                          ? t('repairs.detail.plannedReadyBy', null, 'Planned ready by:')
                          : t('repairs.detail.estimatedCompletion')}{' '}
                        {new Date(repair.scheduled_end).toLocaleString()}
                      </Text>
                    ) : null}
                    {(() => {
                      const wall =
                        repair.scheduled_start && repair.scheduled_end
                          ? Math.max(
                              0,
                              Math.round(
                                (new Date(repair.scheduled_end) -
                                  new Date(repair.scheduled_start)) /
                                  60000
                              )
                            )
                          : null;
                      const labor = Number(repair.planned_labor_minutes) || 0;
                      // Wall-clock bring→ready window = time at workshop, not labor.
                      if (wall != null && wall > 0) {
                        return (
                          <Text style={styles.heroMeta}>
                            {t('repairs.detail.workshopTimePlan', null, 'Time at workshop (plan):')}{' '}
                            {formatDurationMinutes(wall)}
                          </Text>
                        );
                      }
                      if (labor > 0) {
                        return (
                          <Text style={styles.heroMeta}>
                            {t('repairs.detail.plannedLabor')}{' '}
                            {formatDurationMinutes(labor)}
                          </Text>
                        );
                      }
                      return null;
                    })()}
                    {Number(repair.planned_labor_minutes) > 0 &&
                    repair.scheduled_start &&
                    repair.scheduled_end &&
                    Math.abs(
                      Number(repair.planned_labor_minutes) -
                        Math.round(
                          (new Date(repair.scheduled_end) -
                            new Date(repair.scheduled_start)) /
                            60000
                        )
                    ) > 30 ? (
                      <Text style={styles.heroMeta}>
                        {t('repairs.detail.plannedLabor')}{' '}
                        {formatDurationMinutes(repair.planned_labor_minutes)}
                      </Text>
                    ) : null}
                    <Text style={styles.heroMeta}>
                      {t('repairs.detail.serviceType')}: {completedServiceTypeName}
                    </Text>
                    {isDone ? (
                      <Text style={styles.heroMeta}>
                        {t('repairs.detail.payment')}: {localizedPaymentStatus(repair.payment_status)}
                      </Text>
                    ) : null}
                    {isDone && repair.vehicle_picked_up_at ? (
                      <Text style={styles.heroMeta}>
                        {t('repairs.detail.pickedUpAtLabel', null, 'Picked up:')}{' '}
                        {new Date(repair.vehicle_picked_up_at).toLocaleString()}
                      </Text>
                    ) : null}
                    <Text style={styles.heroMeta}>
                      {isDone
                        ? `${t('repairs.detail.finalKilometers')}: `
                        : `${t('repairs.detail.requestKilometers')}: `}
                      {isDone && repair.final_kilometers != null
                        ? repair.final_kilometers
                        : repair.kilometers != null
                          ? repair.kilometers
                          : '—'}
                    </Text>
                  </View>
                  <StatusBadge
                    status={repair.status}
                    label={translateRepairStatus(repair.status, t)}
                  />
                </View>
              </Pressable>
            </AppCard>
  );

  const useShopRepairWizard = Boolean(isShop && isMyShopRepair && !isDone);

  const renderShopWizardOverviewStep = () => (
    <>
      {renderHeroSummaryCard()}
      {isShop && pendingReschedule?.status === 'pending' && pendingFromOwner ? (
        <FloatingCard style={styles.rescheduleCard}>
          <Text style={styles.cardTitle}>Client suggested new time</Text>
          <Text style={styles.detailLine}>
            Proposed:{' '}
            {pendingReschedule.proposed_start
              ? new Date(pendingReschedule.proposed_start).toLocaleString()
              : '—'}
          </Text>
          {pendingReschedule.note ? (
            <Text style={styles.mutedText}>Note: {pendingReschedule.note}</Text>
          ) : null}
          <View style={styles.rescheduleActions}>
            <Button
              mode="contained"
              onPress={() => handleShopRescheduleResponse('accept')}
              loading={respondingReschedule}
              disabled={respondingReschedule}
            >
              Accept
            </Button>
            <Button
              mode="outlined"
              onPress={() => handleShopRescheduleResponse('decline')}
              disabled={respondingReschedule}
            >
              Decline
            </Button>
          </View>
        </FloatingCard>
      ) : null}
      {!isDone &&
      isShop &&
      isMyShopRepair &&
      !vehicleAtShop &&
      repair.scheduled_start ? (
        <FloatingCard style={styles.rescheduleCard}>
          <Text style={styles.cardTitle}>Awaiting arrival</Text>
          <Text style={styles.detailLine}>
            Appointment: {new Date(repair.scheduled_start).toLocaleString()}
          </Text>
          {repair.client_arrival_reported_at ? (
            <Text style={styles.mutedText}>
              Client checked in at{' '}
              {new Date(repair.client_arrival_reported_at).toLocaleString()}. Confirm when the
              vehicle is on site.
            </Text>
          ) : (
            <Text style={styles.mutedText}>
              Mark arrived once the vehicle is physically at your center.
            </Text>
          )}
          <Button
            mode="contained"
            onPress={handleShopArrival}
            loading={respondingArrival}
            disabled={respondingArrival || cancelingAppointment}
            style={styles.arrivalButton}
          >
            Vehicle arrived
          </Button>
          {showCancelAppointment ? (
            <Button
              mode="outlined"
              onPress={handleCancelAppointment}
              loading={cancelingAppointment}
              disabled={cancelingAppointment || respondingArrival}
              style={styles.cancelAppointmentButton}
              textColor="#B91C1C"
            >
              {t('repairs.detail.cancelAppointment')}
            </Button>
          ) : null}
        </FloatingCard>
      ) : null}
      {isShop &&
      isMyShopRepair &&
      !isDone &&
      repair?.shop_data_access_scope !== 'owner_grant' &&
      repair?.shop_data_access_scope !== 'authorized_mechanical' ? (
        <FloatingCard style={styles.rescheduleCard}>
          <Text style={styles.cardTitle}>{t('repairs.detail.historyAccess.cardTitle')}</Text>
          {!historyAccessRequest ? (
            <>
              <Text style={styles.mutedText}>{t('repairs.detail.historyAccess.cardHint')}</Text>
              <Button
                mode="contained"
                onPress={handleRequestVehicleHistory}
                loading={requestingHistoryAccess}
                disabled={requestingHistoryAccess}
                style={styles.arrivalButton}
              >
                {t('repairs.detail.historyAccess.requestButton')}
              </Button>
            </>
          ) : (
            <>
              <Text style={styles.detailLine}>
                {t('repairs.detail.historyAccess.scope')}: {historyAccessRequest.requested_scope}
              </Text>
              <Text style={styles.detailLine}>
                {t('repairs.detail.historyAccess.duration')}:{' '}
                {historyAccessRequest.requested_duration}
              </Text>
              <Text style={styles.detailLine}>
                {t('repairs.detail.historyAccess.status')}:{' '}
                {historyAccessRequest.status === 'pending'
                  ? t('repairs.detail.historyAccess.waiting')
                  : historyAccessRequest.status}
              </Text>
              {historyAccessRequest.authorization_code ? (
                <Text style={[styles.cardTitle, { marginTop: 8 }]}>
                  {historyAccessRequest.authorization_code}
                </Text>
              ) : null}
              {historyAccessRequest.qr_payload ? (
                <Text style={styles.mutedText} selectable>
                  {historyAccessRequest.qr_payload}
                </Text>
              ) : null}
              {historyAccessRequest.status === 'pending' ? (
                <Button
                  mode="outlined"
                  onPress={refreshHistoryAccessRequest}
                  style={styles.arrivalButton}
                >
                  {t('repairs.detail.historyAccess.refresh')}
                </Button>
              ) : null}
            </>
          )}
        </FloatingCard>
      ) : null}
      <FloatingCard>
        <Text style={styles.cardTitle}>{t('repairs.detail.requestDetails', null, 'Request details')}</Text>
        {repair.symptoms ? <Text style={styles.detailLine}>{t('repairs.detail.symptoms', { value: repair.symptoms }, `Symptoms: ${repair.symptoms}`)}</Text> : null}
        {repair.description ? (
          <Text style={styles.detailLine}>{t('repairs.detail.descriptionLabel', { value: repair.description }, `Description: ${repair.description}`)}</Text>
        ) : null}
        {visitDisplayText ? <Text style={styles.detailLine}>{visitDisplayText}</Text> : null}
        <Text style={styles.detailLine}>
          {t('repairs.detail.guaranteeRequested', { value: repair.requires_guarantee ? t('repairs.detail.yes', null, 'Yes') : t('repairs.detail.no', null, 'No') }, `Guarantee requested: ${repair.requires_guarantee ? 'Yes' : 'No'}`)}
        </Text>
        {repair.preferred_radius_km ? (
          <Text style={styles.detailLine}>{t('repairs.detail.preferredRadius', { value: repair.preferred_radius_km }, `Preferred radius: ${repair.preferred_radius_km} km`)}</Text>
        ) : null}
        <Text style={styles.detailLine}>{t('repairs.detail.targetingMode', { value: targetingLabel }, `Targeting mode: ${targetingLabel}`)}</Text>
      </FloatingCard>
      {isOpenStatus && isShop
        ? (() => {
            const guide = getPartnerRequestGuide(repair, {
              offers,
              shopProfileId,
              vehicleAtShop,
              isMyShopRepair,
            });
            if (!guide) return null;
            return (
              <FloatingCard>
                <Text style={styles.cardTitle}>{guide.title}</Text>
                <Text style={styles.mutedText}>{guide.body}</Text>
              </FloatingCard>
            );
          })()
        : null}
      {isShop && (repair.shop_data_access_scope || canViewerSeeVehiclePlate) ? (
        <RelatedServiceHistoryCard
          payload={relatedServiceHistory}
          loading={relatedHistoryLoading}
          onOpenFullRecord={openHistoryRepair}
        />
      ) : null}
      <FloatingCard style={styles.mediaCardCompact}>
        <Text style={styles.cardTitle}>{t('repairs.detail.photosAndVideos')}</Text>
        <Text style={styles.mutedText}>
          {isOpenStatus
            ? t('repairs.detail.mediaAttachedToRequest', null, 'Photos and videos attached to this request.')
            : t('repairs.detail.mediaDuringRepair', null, 'Documentation shared during this repair.')}
        </Text>
        {mediaItems.length > 0 ? (
          <>
            {imageMediaItems.length > 0 ? (
              <View style={styles.mediaGrid}>
                {imageMediaItems.map((m, imgIdx) => (
                  <View
                    key={m.id != null ? `img-${m.id}` : `img-legacy-${imgIdx}`}
                    style={styles.imageMediaCard}
                  >
                    <View style={styles.imageMediaCardInner}>
                      <RepairMediaThumbnail
                        sourcePath={mediaUrl(m)}
                        onPress={setSelectedImageUri}
                        style={styles.imageMediaThumb}
                      />
                    </View>
                    <View style={styles.mediaMetaRow}>
                      <Text style={styles.mediaType}>{t('repairs.detail.mediaImage', null, 'Image')}</Text>
                      <Text style={styles.mediaDateText}>
                        {m.created_at ? new Date(m.created_at).toLocaleDateString() : '—'}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
            {videoMediaItems.length > 0 ? (
              <View style={{ marginTop: imageMediaItems.length > 0 ? 10 : 8 }}>
                {videoMediaItems.map((m, vidIdx) => (
                  <View
                    key={m.id != null ? `vid-${m.id}` : `vid-legacy-${vidIdx}`}
                    style={styles.videoMediaCard}
                  >
                    <View style={styles.videoMediaHeaderRow}>
                      <View style={[styles.videoMediaTop, styles.videoMediaTopGrow]}>
                        <MaterialCommunityIcons
                          name="video-outline"
                          size={20}
                          color={COLORS.PRIMARY}
                        />
                        <Text style={styles.mediaType}>{t('repairs.detail.mediaVideo', null, 'Video')}</Text>
                      </View>
                    </View>
                    <Text style={styles.mediaCaption} numberOfLines={2}>
                      {m.description || m.caption || mediaUrl(m)?.split('/').pop() || 'Video'}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
          </>
        ) : (
          <Text style={styles.detailLine}>{t('repairs.detail.noPhotosOrVideos')}</Text>
        )}
      </FloatingCard>
      {renderOffersSection()}
    </>
  );

  const renderShopWizardOperationsStep = () => (
    <>
      {renderOperationsSection()}
      {renderRepairTotalsFooter()}
    </>
  );

  const renderShopWizardPartsLaborStep = () => (
    <Card mode="outlined" style={styles.headerCard}>
      <Card.Title title={t('repairWizard.partsTitle', null, 'Parts')} />
      <Card.Content>
        <Text style={styles.mutedText}>
          {t(
            'repairWizard.partsTrack',
            null,
            'Add parts from stock or a supplier invoice. Labor is set on Operations / Labor.'
          )}
        </Text>
        {vehicleAtShop ? (
          <View style={styles.serviceStateChip}>
            <Text style={styles.serviceStateChipText}>{t('repairs.detail.vehicleAtServiceCenter', null, 'Vehicle at service center')}</Text>
          </View>
        ) : null}
        {shopCanManagePartsOnRepair ? (
          <View style={{ alignItems: 'flex-start', marginBottom: 8, gap: 8 }}>
            <Button mode="outlined" onPress={navigateToManageParts}>
              {t('repairs.detail.manageParts', null, 'Manage parts')}
            </Button>
            <Button
              mode="contained-tonal"
              icon="file-upload-outline"
              onPress={() => setWarehouseReceiveOpen(true)}
            >
              {t(
                'repairs.detail.openWarehouseScanInvoice',
                null,
                'Add stock from supplier invoice'
              )}
            </Button>
            <Text style={styles.mutedText}>
              {t(
                'repairs.detail.warehousePartsHint',
                null,
                'Upload the supplier invoice here (stays on this repair). Completed lines are added to the repair from stock — remove any you do not need under Manage parts.'
              )}
            </Text>
          </View>
        ) : null}
        <Text style={styles.partsSectionLabel}>{t('repairs.detail.sectionPartsUsed')}</Text>
        {(selectedParts.length > 0 ? selectedParts : repairParts).length === 0 ? (
          <Text style={{ fontStyle: 'italic', color: 'gray' }}>{t('repairs.detail.noPartsRecordedYet', null, 'No parts recorded yet.')}</Text>
        ) : (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
              <Text style={{ flex: 2, fontWeight: 'bold' }}>{t('repairs.detail.partColumnShort', null, 'Part')}</Text>
              <Text style={{ flex: 1, fontWeight: 'bold', textAlign: 'center' }}>{t('repairs.detail.qtyColumnShort', null, 'Qty')}</Text>
              <Text style={{ flex: 1, fontWeight: 'bold', textAlign: 'center' }}>{t('repairs.detail.priceColumnShort', null, 'Price')}</Text>
            </View>
            {displayPartsList.map((item, index) => (
              <View key={item.id || index}>{renderRepairPartItem({ item, hideLabor: true })}</View>
            ))}
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 10 }}>
              <Text style={{ fontWeight: 'bold', marginRight: 10 }}>{t('repairs.detail.totalWithColon', null, 'Total:')}</Text>
              <Text>{formatMoneyAmount(displayPartsTotals.partsSum, DEFAULT_CURRENCY)}</Text>
            </View>
          </>
        )}
        {renderPartsSupplierSection()}
        {shopCanFinalizeOngoing ? (
          <>
            {renderShopPartsStepFinancialSummary()}
            <Button
              mode="contained"
              onPress={() => handleUpdateRepair()}
              style={styles.progressButton}
            >
              {t('repairs.detail.saveRepairProgress', null, 'Save repair progress')}
            </Button>
          </>
        ) : isOpenStatus ? (
          <Text style={styles.mutedText}>
            {t('repairs.detail.partsLaborUnlockHint', null, 'Parts and labor editing unlocks once this repair is ongoing at your center.')}
          </Text>
        ) : null}
      </Card.Content>
    </Card>
  );

  const renderShopWizardFinalizeStep = () => (
    <>
      {renderShopFinalizeServiceTypeCard()}
      {shopCanFinalizeOngoing ? (
        <FloatingCard style={styles.lightActionCard}>
          <Text style={styles.cardSectionTitle}>
            {t('repairWizard.finalizeTitle', null, 'Finalize')}
          </Text>
          <TextInput
            mode="outlined"
            placeholder={t('repairs.detail.shopNotes', null, 'Shop notes')}
            value={shopDescription}
            onChangeText={setShopDescription}
            style={styles.input}
            multiline
          />
          <TextInput
            mode="outlined"
            label={t('repairs.detail.finalVehicleKilometers', null, 'Final vehicle kilometers')}
            keyboardType="numeric"
            value={finalKilometers}
            onChangeText={(text) => {
              setFinalKilometers(text);
              if (finalizeKmError) setFinalizeKmError('');
            }}
            style={styles.input}
            error={Boolean(finalizeKmError)}
          />
          {finalizeKmError ? <Text style={styles.errorText}>{finalizeKmError}</Text> : null}
          <Button
            mode="outlined"
            icon="camera"
            onPress={handlePickDashboardPhoto}
            style={styles.dashboardPhotoBtn}
          >
            {pendingOdometerPhoto ? t('repairs.detail.changeDashboardPhoto', null, 'Change dashboard photo') : t('repairs.detail.uploadDashboardPhoto', null, 'Upload dashboard photo')}
          </Button>
          {pendingOdometerPhoto ? (
            <Text style={styles.mutedText}>
              {t('repairs.detail.dashboardPhotoReady', null, 'Dashboard photo ready — will upload when you save or finalize.')}
            </Text>
          ) : null}
          <Text style={styles.mutedText}>
            {t(
              'repairs.detail.odometerHelpPrefix',
              {
                odometer:
                  repair?.vehicle_kilometers != null
                    ? `${Number(repair.vehicle_kilometers).toLocaleString()} km`
                    : t('repairs.detail.odometerFromProfile', null, 'from profile'),
              },
              `Used for vehicle history and future service reminders. Defaults to the vehicle odometer (${
                repair?.vehicle_kilometers != null
                  ? `${Number(repair.vehicle_kilometers).toLocaleString()} km`
                  : 'from profile'
              }).`
            )}
            {repair?.prior_max_odometer_km != null
              ? t(
                  'repairs.detail.previousServiceRecord',
                  { km: Number(repair.prior_max_odometer_km).toLocaleString() },
                  ` Previous service record: ${Number(repair.prior_max_odometer_km).toLocaleString()} km.`
                )
              : ''}
          </Text>
          {renderPaymentStatusSelector()}
          <TextInput
            mode="outlined"
            label={t('repairs.detail.warrantyMonthsLabel', null, 'Warranty months')}
            keyboardType="numeric"
            value={warrantyMonths}
            onChangeText={setWarrantyMonths}
            style={styles.input}
          />
          <Button
            mode="contained"
            onPress={() => handleUpdateRepair()}
            style={styles.progressButton}
          >
            {t('repairs.detail.saveRepairProgress', null, 'Save repair progress')}
          </Button>
          <Button
            mode="contained"
            onPress={() => handleFinalizeRepair()}
            style={styles.progressButton}
          >
            {t('repairWizard.finalize', null, 'Finalize repair')}
          </Button>
          <Text style={styles.mutedText}>
            {t('repairs.detail.finalizeBeforePaymentHint', null, 'You can finalize before payment is collected — update payment status later from the completed record when needed.')}
          </Text>
        </FloatingCard>
      ) : (
        <FloatingCard style={styles.lightActionCard}>
          <Text style={styles.cardTitle}>
            {t('repairWizard.finalizeTitle', null, 'Finalize')}
          </Text>
          <Text style={styles.mutedText}>
            {t('repairs.detail.finalizeUnlockHint', null, 'Finalize unlocks when the repair is ongoing at your center. Use Overview for arrival and booking steps first.')}
          </Text>
        </FloatingCard>
      )}
    </>
  );

  const validateShopFinalizeStep = () => {
    if (!shopCanFinalizeOngoing) return { ok: true };
    if (!String(finalRepairTypeId || '').trim()) {
      const msg = t(
        'repairWizard.finalizeTypeRequired',
        null,
        'Choose a final service type before finalizing.'
      );
      setFinalizeTypeError(msg);
      return { ok: false, message: msg };
    }
    return { ok: true };
  };

  const shopRepairWizardContext = {
    renderOverviewStep: renderShopWizardOverviewStep,
    renderOperationsStep: renderShopWizardOperationsStep,
    renderPartsLaborStep: renderShopWizardPartsLaborStep,
    renderFinalizeStep: renderShopWizardFinalizeStep,
    validateFinalizeStep: validateShopFinalizeStep,
  };

  const onShopRepairWizardFinish = async () => {
    if (shopCanFinalizeOngoing) {
      await handleFinalizeRepair();
      try {
        await shopRepairWizardAdapter.clear?.();
      } catch {
        // ignore
      }
    }
  };

  return (
    <>
    <ScreenBackground safeArea={false}>
      {isShop ? (
        <PartnerAppHeader
          title={navTitle}
          backLabel={backLabel}
          onBack={onBack}
          iconOnlyBack={Boolean(backLabel && String(backLabel).length > 8)}
          showBack={Boolean(returnTo || route.params?.backLabel || route.params?.backLabelKey || navigation.canGoBack?.())}
          scrolled={scrolled}
        />
      ) : (
        <ClientAppHeader
          title={navTitle}
          backLabel={backLabel || t('common.back')}
          onBack={onBack}
          showBack={Boolean(returnTo || route.params?.backLabel || route.params?.backLabelKey || navigation.canGoBack?.())}
          scrolled={scrolled}
        />
      )}
      {useShopRepairWizard ? (
        <View style={{ flex: 1 }}>
          <WizardEngine
            steps={SHOP_REPAIR_WIZARD_STEPS}
            adapter={shopRepairWizardAdapter}
            context={shopRepairWizardContext}
            onFinish={onShopRepairWizardFinish}
            onExit={onBack}
            showFinishLater={false}
            finishLabelKey={
              shopCanFinalizeOngoing ? 'repairWizard.finalize' : 'repairWizard.done'
            }
            nextLabelKey="wizard.continue"
          />
        </View>
      ) : (
      <ScrollView
        key={`repair-${repair.id}-${repair.status}`}
        onScroll={onScroll}
        scrollEventThrottle={scrollEventThrottle}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.listContent,
          { paddingTop: 12 },
        ]}
      >
          <View>
            {canEditClientRequest ? (
              <View style={styles.cancelRequestTopBar}>
                <Button
                  mode="outlined"
                  textColor="#dc2626"
                  onPress={handleCancelOpenRequest}
                  loading={cancelingRequest}
                  disabled={cancelingRequest}
                  style={styles.cancelRequestTopButton}
                  contentStyle={styles.cancelRequestTopButtonContent}
                >
                  {t('repairs.detail.cancelRequest')}
                </Button>
                <Text style={styles.cancelRequestTopHint}>
                  {t('repairs.detail.openRequestExpiryHint')}
                </Text>
              </View>
            ) : null}

            {renderHeroSummaryCard()}

            {renderShopFinalizeServiceTypeCard()}

            {/* Done shop: totals stay visible near top; bulky sections collapse below. */}
            {isDone && isMyShopRepair ? renderRepairTotalsFooter() : null}

            {renderOperationsSection()}

            {!isDone || !isMyShopRepair ? renderRepairTotalsFooter() : null}

            {isDone && isMyShopRepair ? (
              <FloatingCard style={styles.lightActionCard}>
                {renderDoneCollapsibleHeader({
                  title: t('repairs.detail.repairCompletedTitle', null, 'Repair completed'),
                  hint: t(
                    'repairs.detail.repairCompletedCollapsedHint',
                    null,
                    'Client notified · tap for details'
                  ),
                  expanded: doneCompletionInfoExpanded,
                  onToggle: () => setDoneCompletionInfoExpanded((prev) => !prev),
                })}
                {doneCompletionInfoExpanded ? (
                  <Text style={[styles.mutedText, { marginTop: 8 }]}>
                    {t(
                      'repairs.detail.clientNotifiedOnFinalize',
                      null,
                      'The client is notified in the app when you finalize. If they have no app but an email on file, a pickup email can be sent once mail is enabled. Update payment status below when they pay.'
                    )}
                  </Text>
                ) : null}
              </FloatingCard>
            ) : null}

            {isDone && isMyShopRepair ? (
              <FloatingCard style={styles.lightActionCard}>
                {renderPaymentStatusSelector({ saveOnSelect: true })}
              </FloatingCard>
            ) : null}

            {isDone && isMyShopRepair ? (
              <FloatingCard style={styles.lightActionCard}>
                {renderDoneCollapsibleHeader({
                  title: t('repairs.invoicing.title', null, 'Invoicing'),
                  hint: repair?.has_issued_invoice
                    ? t(
                        'repairs.detail.invoicingCollapsedIssued',
                        null,
                        'Platform invoice issued · tap to expand'
                      )
                    : t(
                        'repairs.detail.invoicingCollapsedHint',
                        null,
                        'Platform or external PDF · tap to expand'
                      ),
                  expanded: doneInvoicingExpanded,
                  onToggle: () => setDoneInvoicingExpanded((prev) => !prev),
                })}
                {doneInvoicingExpanded ? (
                  <View style={{ marginTop: 8 }}>
                    <RepairInvoicingCard
                      repair={repair}
                      embedded
                      onRepairUpdated={setRepair}
                      onOpenInvoice={(invoiceId) =>
                        navigation.navigate('ShopInvoiceDetail', { invoiceId })
                      }
                      onOpenInvoicingHome={() => navigation.navigate('ShopInvoicing')}
                    />
                  </View>
                ) : null}
              </FloatingCard>
            ) : null}

            {!isShop && isDone && repair.shop_profile_name ? (
              <FloatingCard style={styles.readyPickupClientCard}>
                <Text style={styles.cardTitle}>
                  {repair.vehicle_picked_up_at
                    ? t('repairs.detail.pickedUpTitle', null, 'Vehicle collected')
                    : t('repairs.detail.readyForPickup')}
                </Text>
                <Text style={styles.mutedText}>
                  {repair.vehicle_picked_up_at
                    ? t(
                        'repairs.detail.pickedUpClientBody',
                        {
                          when: new Date(repair.vehicle_picked_up_at).toLocaleString(),
                        },
                        `Collected ${new Date(repair.vehicle_picked_up_at).toLocaleString()}.`
                      )
                    : canOpenShopProfile ? (
                    <>
                      <Text style={styles.shopNameLink} onPress={openShopProfile} accessibilityRole="link">
                        {repair.shop_profile_name}
                      </Text>
                      {t('repairs.detail.readyForPickupAfterShop', { vehicle: vehicleDisplay })}
                    </>
                  ) : (
                    t('repairs.detail.readyForPickupBody', {
                      shopName: repair.shop_profile_name,
                      vehicle: vehicleDisplay,
                    })
                  )}
                </Text>
                {!repair.vehicle_picked_up_at && isClientOwner ? (
                  <Button
                    mode="contained"
                    onPress={handleClientPickup}
                    loading={respondingPickup}
                    disabled={respondingPickup}
                    style={styles.arrivalButton}
                  >
                    {t('repairs.detail.confirmPickupClient', null, 'I picked up my vehicle')}
                  </Button>
                ) : null}
                {canOpenShopProfile && !repair.vehicle_picked_up_at ? (
                  <Text style={[styles.shopTapHint, styles.shopTapHintLeft]}>
                    {t('vehicles.detail.tapForShopProfile')}
                  </Text>
                ) : null}
              </FloatingCard>
            ) : null}

            {isShop && isMyShopRepair && isDone && !repair.vehicle_picked_up_at ? (
              <FloatingCard style={styles.readyPickupClientCard}>
                <Text style={styles.cardTitle}>
                  {t('repairs.detail.waitingForPickupTitle', null, 'Waiting for pickup')}
                </Text>
                <Text style={styles.mutedText}>
                  {t(
                    'repairs.detail.waitingForPickupShopBody',
                    null,
                    'Work is finished. Confirm when you hand the keys back — this also marks pay-on-pickup as paid.'
                  )}
                </Text>
                <Button
                  mode="contained"
                  onPress={handleShopPickup}
                  loading={respondingPickup}
                  disabled={respondingPickup}
                  style={styles.arrivalButton}
                >
                  {t('repairs.detail.confirmPickupShop', null, 'Vehicle handed over')}
                </Button>
              </FloatingCard>
            ) : null}

            {!isShop && isDone && isClientOwner && repair.shop_profile ? (
              <RepairOutcomePanel
                repair={repair}
                shopProfileId={Number(repair.shop_profile)}
                onSubmitted={() => {
                  refreshRepair();
                }}
              />
            ) : null}

            {!isShop && isOngoingStatus ? (
              <FloatingCard style={styles.ongoingClientCard}>
                <Text style={styles.cardTitle}>Repair in progress</Text>
                <Text style={styles.mutedText}>
                  {repair.shop_profile_name
                    ? `Your vehicle is being serviced at ${repair.shop_profile_name}.`
                    : 'This repair is in progress.'}{' '}
                  New offers are not available on this request — send a new request if you need
                  other quotes.
                </Text>
              </FloatingCard>
            ) : null}

            {!isShop && pendingReschedule?.status === 'pending' && pendingFromShop ? (
              <FloatingCard style={styles.rescheduleCard}>
                <Text style={styles.cardTitle}>Reschedule request</Text>
                <Text style={styles.detailLine}>
                  {pendingReschedule.shop_profile_name || 'Service center'} proposed a new time:
                </Text>
                <Text style={styles.detailLine}>
                  {pendingReschedule.proposed_start
                    ? new Date(pendingReschedule.proposed_start).toLocaleString()
                    : '—'}
                </Text>
                {pendingReschedule.note ? (
                  <Text style={styles.mutedText}>Note: {pendingReschedule.note}</Text>
                ) : null}
                <View style={styles.rescheduleActions}>
                  <Button
                    mode="contained"
                    onPress={() => handleRescheduleResponse('accept')}
                    loading={respondingReschedule}
                    disabled={respondingReschedule}
                  >
                    Accept
                  </Button>
                  <Button
                    mode="outlined"
                    onPress={() => handleRescheduleResponse('decline')}
                    disabled={respondingReschedule}
                  >
                    Decline
                  </Button>
                  <Button
                    mode="text"
                    onPress={openCounterModal}
                    disabled={respondingReschedule}
                  >
                    Suggest different time
                  </Button>
                </View>
              </FloatingCard>
            ) : null}

            {!isShop && pendingReschedule?.status === 'pending' && pendingFromOwner ? (
              <FloatingCard style={styles.rescheduleCard}>
                <Text style={styles.cardTitle}>Waiting for shop</Text>
                <Text style={styles.detailLine}>
                  You suggested{' '}
                  {pendingReschedule.proposed_start
                    ? new Date(pendingReschedule.proposed_start).toLocaleString()
                    : 'a new time'}
                  . {pendingReschedule.shop_profile_name || 'The service center'} will confirm or
                  decline.
                </Text>
              </FloatingCard>
            ) : null}

            {isShop && pendingReschedule?.status === 'pending' && pendingFromOwner ? (
              <FloatingCard style={styles.rescheduleCard}>
                <Text style={styles.cardTitle}>Client suggested new time</Text>
                <Text style={styles.detailLine}>
                  Proposed:{' '}
                  {pendingReschedule.proposed_start
                    ? new Date(pendingReschedule.proposed_start).toLocaleString()
                    : '—'}
                </Text>
                {pendingReschedule.note ? (
                  <Text style={styles.mutedText}>Note: {pendingReschedule.note}</Text>
                ) : null}
                <View style={styles.rescheduleActions}>
                  <Button
                    mode="contained"
                    onPress={() => handleShopRescheduleResponse('accept')}
                    loading={respondingReschedule}
                    disabled={respondingReschedule}
                  >
                    Accept
                  </Button>
                  <Button
                    mode="outlined"
                    onPress={() => handleShopRescheduleResponse('decline')}
                    disabled={respondingReschedule}
                  >
                    Decline
                  </Button>
                </View>
              </FloatingCard>
            ) : null}

            {!isDone && upcomingAppointment && !isShop && isClientOwner ? (
              <FloatingCard style={styles.rescheduleCard}>
                <Text style={styles.cardTitle}>{t('repairs.detail.upcomingAppointment')}</Text>
                <Text style={styles.detailLine}>
                  {t('repairs.detail.scheduled')}{' '}
                  {repair.scheduled_start
                    ? new Date(repair.scheduled_start).toLocaleString()
                    : '—'}
                </Text>
                {repair.scheduled_end ? (
                  <Text style={styles.detailLine}>
                    {t('repairs.detail.estimatedCompletion')}{' '}
                    {new Date(repair.scheduled_end).toLocaleString()}
                  </Text>
                ) : null}
                <Text style={styles.mutedText}>
                  {ownerCheckedIn
                    ? t('repairs.detail.checkedInWaiting')
                    : t('repairs.detail.visitNotStarted')}
                </Text>
                {!ownerCheckedIn ? (
                  <Button
                    mode="contained"
                    onPress={handleClientArrival}
                    loading={respondingArrival}
                    disabled={respondingArrival || cancelingAppointment}
                    style={styles.arrivalButton}
                  >
                    {t('repairs.detail.checkInButton')}
                  </Button>
                ) : null}
                {showCancelAppointment ? (
                  <Button
                    mode="outlined"
                    onPress={handleCancelAppointment}
                    loading={cancelingAppointment}
                    disabled={cancelingAppointment || respondingArrival}
                    style={styles.cancelAppointmentButton}
                    textColor="#B91C1C"
                  >
                    {t('repairs.detail.cancelAppointment')}
                  </Button>
                ) : null}
              </FloatingCard>
            ) : null}

            {!isDone && missedAppointment && !isShop && isClientOwner ? (
              <FloatingCard style={[styles.rescheduleCard, styles.missedAppointmentCard]}>
                <Text style={[styles.cardTitle, { color: '#b45309' }]}>
                  {t('repairs.detail.missedAppointment')}
                </Text>
                <Text style={styles.detailLine}>
                  {t('repairs.detail.scheduled')}{' '}
                  {repair.scheduled_start
                    ? new Date(repair.scheduled_start).toLocaleString()
                    : '—'}
                </Text>
                <Text style={styles.mutedText}>{t('repairs.detail.missedAppointmentBody')}</Text>
                {ownerCheckedIn ? (
                  <Text style={styles.mutedText}>{t('repairs.detail.checkedInWaiting')}</Text>
                ) : null}
                <Button
                  mode="contained"
                  onPress={handleCancelAppointment}
                  loading={cancelingAppointment}
                  disabled={cancelingAppointment}
                  style={styles.cancelAppointmentButton}
                  buttonColor="#b45309"
                >
                  {t('repairs.detail.closeAsDidNotHappen')}
                </Button>
              </FloatingCard>
            ) : null}

            {!isDone &&
            isShop &&
            isMyShopRepair &&
            !vehicleAtShop &&
            repair.scheduled_start ? (
              <FloatingCard style={styles.rescheduleCard}>
                <Text style={styles.cardTitle}>Awaiting arrival</Text>
                <Text style={styles.detailLine}>
                  Appointment:{' '}
                  {new Date(repair.scheduled_start).toLocaleString()}
                </Text>
                {repair.client_arrival_reported_at ? (
                  <Text style={styles.mutedText}>
                    Client checked in at{' '}
                    {new Date(repair.client_arrival_reported_at).toLocaleString()}.
                    Confirm when the vehicle is on site.
                  </Text>
                ) : (
                  <Text style={styles.mutedText}>
                    Mark arrived once the vehicle is physically at your center.
                  </Text>
                )}
                <Button
                  mode="contained"
                  onPress={handleShopArrival}
                  loading={respondingArrival}
                  disabled={respondingArrival || cancelingAppointment}
                  style={styles.arrivalButton}
                >
                  Vehicle arrived
                </Button>
                {showCancelAppointment ? (
                  <Button
                    mode="outlined"
                    onPress={handleCancelAppointment}
                    loading={cancelingAppointment}
                    disabled={cancelingAppointment || respondingArrival}
                    style={styles.cancelAppointmentButton}
                    textColor="#B91C1C"
                  >
                    {t('repairs.detail.cancelAppointment')}
                  </Button>
                ) : null}
              </FloatingCard>
            ) : null}

            {isShop &&
            isMyShopRepair &&
            !isDone &&
            repair?.shop_data_access_scope !== 'owner_grant' &&
            repair?.shop_data_access_scope !== 'authorized_mechanical' ? (
              <FloatingCard style={styles.rescheduleCard}>
                <Text style={styles.cardTitle}>
                  {t('repairs.detail.historyAccess.cardTitle')}
                </Text>
                {!historyAccessRequest ? (
                  <>
                    <Text style={styles.mutedText}>
                      {t('repairs.detail.historyAccess.cardHint')}
                    </Text>
                    <Button
                      mode="contained"
                      onPress={handleRequestVehicleHistory}
                      loading={requestingHistoryAccess}
                      disabled={requestingHistoryAccess}
                      style={styles.arrivalButton}
                    >
                      {t('repairs.detail.historyAccess.requestButton')}
                    </Button>
                  </>
                ) : (
                  <>
                    <Text style={styles.detailLine}>
                      {t('repairs.detail.historyAccess.scope')}:{' '}
                      {historyAccessRequest.requested_scope}
                    </Text>
                    <Text style={styles.detailLine}>
                      {t('repairs.detail.historyAccess.duration')}:{' '}
                      {historyAccessRequest.requested_duration}
                    </Text>
                    <Text style={styles.detailLine}>
                      {t('repairs.detail.historyAccess.status')}:{' '}
                      {historyAccessRequest.status === 'pending'
                        ? t('repairs.detail.historyAccess.waiting')
                        : historyAccessRequest.status}
                    </Text>
                    {historyAccessRequest.authorization_code ? (
                      <Text style={[styles.cardTitle, { marginTop: 8 }]}>
                        {historyAccessRequest.authorization_code}
                      </Text>
                    ) : null}
                    {historyAccessRequest.qr_payload ? (
                      <Text style={styles.mutedText} selectable>
                        {historyAccessRequest.qr_payload}
                      </Text>
                    ) : null}
                    {historyAccessRequest.status === 'pending' ? (
                      <Button
                        mode="outlined"
                        onPress={refreshHistoryAccessRequest}
                        style={styles.arrivalButton}
                      >
                        {t('repairs.detail.historyAccess.refresh')}
                      </Button>
                    ) : null}
                  </>
                )}
              </FloatingCard>
            ) : null}

            {!isShop ? renderOffersSection() : null}

            {!isDone ? (
            <FloatingCard>
              <Text style={styles.cardTitle}>{t('repairs.detail.requestDetails', null, 'Request details')}</Text>
              {canEditClientRequest ? (
                <Button mode="outlined" onPress={handleEditRequest} style={styles.editRequestButton}>
                  {t('repairs.detail.editRequest')}
                </Button>
              ) : null}
              {repair.symptoms ? <Text style={styles.detailLine}>{t('repairs.detail.symptoms', { value: repair.symptoms }, `Symptoms: ${repair.symptoms}`)}</Text> : null}
              {repair.description ? <Text style={styles.detailLine}>{t('repairs.detail.descriptionLabel', { value: repair.description }, `Description: ${repair.description}`)}</Text> : null}
              {visitDisplayText ? (
                <Text style={styles.detailLine}>{visitDisplayText}</Text>
              ) : null}
              <Text style={styles.detailLine}>{t('repairs.detail.guaranteeRequested', { value: repair.requires_guarantee ? t('repairs.detail.yes', null, 'Yes') : t('repairs.detail.no', null, 'No') }, `Guarantee requested: ${repair.requires_guarantee ? 'Yes' : 'No'}`)}</Text>
              {repair.preferred_radius_km ? (
                <Text style={styles.detailLine}>{t('repairs.detail.preferredRadius', { value: repair.preferred_radius_km }, `Preferred radius: ${repair.preferred_radius_km} km`)}</Text>
              ) : null}
              <Text style={styles.detailLine}>{t('repairs.detail.targetingMode', { value: targetingLabel }, `Targeting mode: ${targetingLabel}`)}</Text>
              {isShop && repair.request_targeting_mode !== 'all_qualified' ? (
                <Text style={styles.mutedText}>Matching details are available for non-default targeting modes.</Text>
              ) : null}
            </FloatingCard>
            ) : null}

            {isDone ? (
            <FloatingCard style={styles.historyRecordCard}>
              {isMyShopRepair ? (
                renderDoneCollapsibleHeader({
                  title: isOwnerLoggedServiceRecord
                    ? t('repairs.detail.serviceRecordTitle')
                    : t('repairs.detail.completedServiceRecord'),
                  hint: t(
                    'repairs.detail.completedRecordCollapsedHint',
                    null,
                    'Service type, notes, parts · tap to expand'
                  ),
                  expanded: doneServiceRecordExpanded,
                  onToggle: () => setDoneServiceRecordExpanded((prev) => !prev),
                })
              ) : (
                <>
                  <Text style={styles.cardTitle}>
                    {isOwnerLoggedServiceRecord
                      ? t('repairs.detail.serviceRecordTitle')
                      : t('repairs.detail.completedServiceRecord')}
                  </Text>
                  <Text style={styles.historyHelperText}>
                    {isOwnerLoggedServiceRecord
                      ? t('repairs.detail.ownerLoggedRecordHelper')
                      : t('repairs.detail.completedRecordHelper')}
                  </Text>
                </>
              )}
              {(!isMyShopRepair || doneServiceRecordExpanded) ? (
              <>
              {isMyShopRepair ? (
                <Text style={[styles.historyHelperText, { marginTop: 8 }]}>
                  {isOwnerLoggedServiceRecord
                    ? t('repairs.detail.ownerLoggedRecordHelper')
                    : t('repairs.detail.completedRecordHelper')}
                </Text>
              ) : null}
              <View style={styles.completedPillRow}>
                <View style={styles.completedPill}>
                  <Text style={styles.completedPillText}>{t('repairs.detail.completedBadge')}</Text>
                </View>
              </View>

              <Text style={styles.summarySectionTitle}>{t('repairs.detail.sectionService')}</Text>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>{t('repairs.detail.serviceType')}</Text>
                <Text style={styles.summaryValue}>{completedServiceTypeName}</Text>
              </View>
              {isOwnerLoggedServiceRecord ? (
                <>
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>Service provider</Text>
                    <Text style={styles.summaryValue}>{formatServiceRecordProvider(repair)}</Text>
                  </View>
                  {formatOwnerLoggedTrustLabel(repair, t) ? (
                    <Text style={styles.trustHint}>{formatOwnerLoggedTrustLabel(repair, t)}</Text>
                  ) : null}
                  {hasSelectedShopProvider ? (
                    <View style={styles.confirmationCard}>
                      {ownerLoggedConfirmation === 'confirmed' ? (
                        <>
                          <Text style={styles.confirmationTitle}>Confirmed by service center</Text>
                          <Text style={styles.confirmationBody}>
                            {repair.shop_profile_name || 'Selected service center'} confirmed this record.
                          </Text>
                        </>
                      ) : ownerLoggedConfirmation === 'pending' ? (
                        <>
                          <Text style={styles.confirmationTitle}>Confirmation requested</Text>
                          <Text style={styles.confirmationBody}>
                            Waiting for {repair.shop_profile_name || 'the selected service center'} to confirm this
                            service record.
                          </Text>
                        </>
                      ) : ownerLoggedConfirmation === 'rejected' ? (
                        <>
                          <Text style={styles.confirmationTitle}>Service center did not confirm</Text>
                          <Text style={styles.confirmationBody}>
                            {repair.confirmation_note ||
                              'The center declined confirmation for this owner-logged record.'}
                          </Text>
                        </>
                      ) : (
                        <>
                          <Text style={styles.confirmationTitle}>Workshop attributed</Text>
                          <Text style={styles.confirmationBody}>
                            You selected {repair.shop_profile_name || 'a service center'} for this record. It is not
                            confirmed until the center approves it.
                          </Text>
                        </>
                      )}
                      {canRequestServiceCenterConfirmation ? (
                        <Button
                          mode="outlined"
                          loading={requestingConfirmation}
                          disabled={requestingConfirmation}
                          onPress={handleRequestServiceCenterConfirmation}
                          style={styles.confirmationActionBtn}
                        >
                          Request confirmation
                        </Button>
                      ) : null}
                      {canShopRespondToConfirmation ? (
                        <View style={styles.confirmationShopActions}>
                          <Button
                            mode="contained"
                            compact
                            loading={respondingConfirmation}
                            disabled={respondingConfirmation}
                            onPress={() => handleShopConfirmationResponse('confirm')}
                          >
                            Confirm
                          </Button>
                          <Button
                            mode="outlined"
                            compact
                            loading={respondingConfirmation}
                            disabled={respondingConfirmation}
                            onPress={() => handleShopConfirmationResponse('reject')}
                          >
                            Reject
                          </Button>
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                  {hasManualProvider ? (
                    <View style={styles.confirmationCard}>
                      <Text style={styles.confirmationTitle}>Unlisted service center</Text>
                      <Text style={styles.confirmationBody}>
                        No platform confirmation available yet for manual/unlisted centers.
                      </Text>
                    </View>
                  ) : null}
                  {isOwnerLoggedServiceRecord ? (
                    <View style={styles.evidenceChips}>
                      {(repair.evidence_level === 'owner_with_photos' ||
                        repair.evidence_level === 'service_center_confirmed') && (
                        <View style={styles.evidenceChip}>
                          <Text style={styles.evidenceChipText}>Photos attached</Text>
                        </View>
                      )}
                      {(repair.evidence_level === 'receipt_attached' ||
                        repair.evidence_level === 'service_center_confirmed') && (
                        <View style={styles.evidenceChip}>
                          <Text style={styles.evidenceChipText}>Receipt attached</Text>
                        </View>
                      )}
                      {String(repair.evidence_level || '').toLowerCase() === 'owner_with_photos' ? (
                        <View style={styles.evidenceChip}>
                          <Text style={styles.evidenceChipText}>Odometer photo attached (if tagged)</Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                  {!repair.self_repair && String(repair.manual_service_center_phone || '').trim() ? (
                    <View style={styles.summaryRow}>
                      <Text style={styles.summaryLabel}>Phone</Text>
                      <Text style={styles.summaryValue}>{repair.manual_service_center_phone}</Text>
                    </View>
                  ) : null}
                  {!repair.self_repair && String(repair.manual_service_center_email || '').trim() ? (
                    <View style={styles.summaryRow}>
                      <Text style={styles.summaryLabel}>Email</Text>
                      <Text style={styles.summaryValue}>{repair.manual_service_center_email}</Text>
                    </View>
                  ) : null}
                  {!repair.self_repair && String(repair.manual_service_center_address || '').trim() ? (
                    <View style={styles.summaryRow}>
                      <Text style={styles.summaryLabel}>Address</Text>
                      <Text style={styles.summaryValue}>{repair.manual_service_center_address}</Text>
                    </View>
                  ) : null}
                  {!repair.self_repair &&
                  (String(repair.manual_service_center_city || '').trim() ||
                    String(repair.manual_service_center_country || '').trim()) ? (
                    <View style={styles.summaryRow}>
                      <Text style={styles.summaryLabel}>City / country</Text>
                      <Text style={styles.summaryValue}>
                        {[repair.manual_service_center_city, repair.manual_service_center_country]
                          .filter((x) => String(x || '').trim())
                          .join(', ')}
                      </Text>
                    </View>
                  ) : null}
                  {!repair.self_repair &&
                  repair.manual_service_center_latitude != null &&
                  repair.manual_service_center_longitude != null ? (
                    <View style={styles.summaryRow}>
                      <Text style={styles.summaryLabel}>Location</Text>
                      <Text style={styles.summaryValue}>
                        {String(repair.manual_service_center_latitude)},{' '}
                        {String(repair.manual_service_center_longitude)}
                      </Text>
                    </View>
                  ) : null}
                </>
              ) : (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>{t('repairs.detail.serviceCenter')}</Text>
                  <View style={styles.summaryValueCol}>
                    {renderLinkedServiceCenterValue(repair.shop_profile_name)}
                  </View>
                </View>
              )}
              {sourceLower === 'service_center_direct' ? (
                <View style={styles.confirmationCard}>
                  <Text style={styles.confirmationTitle}>Created by service center</Text>
                  <Text style={styles.confirmationBody}>High confidence record.</Text>
                </View>
              ) : null}
              {completionRecordedAt ? (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>{t('repairs.detail.completedOn')}</Text>
                  <Text style={styles.summaryValue}>{completionRecordedAt}</Text>
                </View>
              ) : null}
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>{t('repairs.detail.finalKilometers')}</Text>
                <Text style={styles.summaryValue}>
                  {repair.final_kilometers != null
                    ? repair.final_kilometers
                    : repair.kilometers != null
                      ? repair.kilometers
                      : '—'}
                </Text>
              </View>
              {isOwnerLoggedServiceRecord && repair.evidence_level ? (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Evidence</Text>
                  <Text style={styles.summaryValue}>{formatEvidenceLevel(repair.evidence_level)}</Text>
                </View>
              ) : null}

              <Text style={styles.summarySectionTitle}>{t('repairs.detail.sectionNotes')}</Text>
              {repair.shop_description ? (
                <Text style={styles.detailLine}>
                  {t('repairs.detail.workshopNotesPrefix', null, 'Workshop notes: ')}
                  {repair.shop_description}
                </Text>
              ) : null}
              {repair.description ? (
                <Text style={styles.detailLine}>
                  {isOwnerLoggedServiceRecord
                    ? t('repairs.detail.notesPrefix', null, 'Notes: ')
                    : t('repairs.detail.originalRequestPrefix', null, 'Original request: ')}
                  {repair.description}
                </Text>
              ) : null}
              {repair.symptoms ? (
                <Text style={styles.mutedText}>
                  {isOwnerLoggedServiceRecord
                    ? t('repairs.detail.detailsPrefix', null, 'Details: ')
                    : t('repairs.detail.symptomsPrefix', null, 'Symptoms: ')}
                  {repair.symptoms}
                </Text>
              ) : null}
              {!repair.shop_description && !repair.description && !repair.symptoms ? (
                <Text style={styles.mutedText}>
                  {t('repairs.detail.noNotesCaptured', null, 'No notes captured for this record.')}
                </Text>
              ) : null}

              <Text style={styles.summarySectionTitle}>{t('repairs.detail.sectionPartsUsed')}</Text>
              {displayPartsList.length === 0 ? (
                repair.parts_price != null && Number(repair.parts_price) > 0 ? (
                  <Text style={styles.detailLine}>
                    {t(
                      'repairs.detail.partsAmountSummaryOnly',
                      {
                        amount: formatMoneyAmount(repair.parts_price, summaryCurrency),
                      },
                      `Parts (summary): ${formatMoneyAmount(repair.parts_price, summaryCurrency)} — no line items recorded.`
                    )}
                  </Text>
                ) : (
                  <Text style={styles.mutedText}>{t('repairs.detail.noPartsRecorded')}</Text>
                )
              ) : (
                <>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                    <Text style={{ flex: 2, fontWeight: 'bold' }}>{t('repairs.detail.partColumn')}</Text>
                    <Text style={{ flex: 1, fontWeight: 'bold', textAlign: 'center' }}>{t('repairs.detail.qtyColumn')}</Text>
                    <Text style={{ flex: 1, fontWeight: 'bold', textAlign: 'center' }}>{t('repairs.detail.priceColumn')}</Text>
                    <Text style={{ flex: 1, fontWeight: 'bold', textAlign: 'center' }}>{t('repairs.detail.laborColumn')}</Text>
                  </View>
                  {displayPartsList.map((item, index) => (
                    <View key={item.id || index}>{renderRepairPartItem({ item })}</View>
                  ))}
                  <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 10 }}>
                    <Text style={{ fontWeight: 'bold', marginRight: 10 }}>{t('repairs.detail.lineItemsTotal')}</Text>
                    <Text>
                      {displayPartsList
                        .reduce((acc, part) => {
                          const price =
                            parseFloat(part.price) || parseFloat(part.price_per_item_at_use) || 0;
                          const labor =
                            parseFloat(part.labor) || parseFloat(part.labor_cost) || 0;
                          const qty = parseInt(part.quantity, 10) || 1;
                          return acc + (price + labor) * qty;
                        }, 0)
                        .toFixed(2)}{' '}
                      {summaryCurrency}
                    </Text>
                  </View>
                </>
              )}

              <Text style={styles.summarySectionTitle}>{t('repairs.detail.sectionAmounts')}</Text>
              {hasFinancialSummary ? (
                <>
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>{t('repairs.detail.labor')}</Text>
                    <Text style={styles.summaryValue}>
                      {repair.labor_price != null ? `${repair.labor_price} ${summaryCurrency}` : '—'}
                    </Text>
                  </View>
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>{t('repairs.detail.partsSummary')}</Text>
                    <Text style={styles.summaryValue}>
                      {repair.parts_price != null ? `${repair.parts_price} ${summaryCurrency}` : '—'}
                    </Text>
                  </View>
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>{t('repairs.detail.total')}</Text>
                    <Text style={[styles.summaryValue, styles.summaryValueEmphasis]}>
                      {(() => {
                        const displayTotal = resolveRepairDisplayTotal(repair);
                        return displayTotal != null
                          ? `${displayTotal} ${summaryCurrency}`
                          : '—';
                      })()}
                    </Text>
                  </View>
                </>
              ) : (
                <Text style={styles.mutedText}>{t('repairs.detail.noAmountsRecorded')}</Text>
              )}
              {!(isDone && isMyShopRepair) ? (
                isMyShopRepair ? (
                  renderPaymentStatusSelector({ saveOnSelect: true })
                ) : (
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>{t('repairs.detail.paymentStatus')}</Text>
                    <Text style={styles.summaryValue}>{localizedPaymentStatus(repair.payment_status)}</Text>
                  </View>
                )
              ) : null}
              {hasFinancialSummary ? (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>{t('repairs.detail.warranty')}</Text>
                  <Text style={styles.summaryValue}>
                    {repair.warranty_months != null
                      ? t('repairs.detail.warrantyMonths', { count: repair.warranty_months })
                      : '—'}
                  </Text>
                </View>
              ) : null}
              <Text style={[styles.mutedText, { marginTop: 8 }]}>
                {isMyShopRepair && isDone
                  ? t(
                      'repairs.detail.paymentUpdateHint',
                      null,
                      'Payment can be updated in the card above when the customer pays.'
                    )
                  : isMyShopRepair
                    ? t('repairs.detail.afterFinalizeInvoiceHint', null, 'After finalize, create a platform invoice or attach an external PDF.')
                    : null}
              </Text>
              </>
              ) : null}
            </FloatingCard>
            ) : isOpenStatus && isShop ? (
            (() => {
              const guide = getPartnerRequestGuide(repair, {
                offers,
                shopProfileId,
                vehicleAtShop,
                isMyShopRepair,
              });
              if (!guide) return null;
              return (
                <FloatingCard>
                  <Text style={styles.cardTitle}>{guide.title}</Text>
                  <Text style={styles.mutedText}>{guide.body}</Text>
                </FloatingCard>
              );
            })()
            ) : isOpenStatus ? null : (
            <Card mode="outlined" style={styles.headerCard}>
              <Card.Title
                title="Repair management"
              />
              <Card.Content>
                  <Text style={styles.mutedText}>Track parts, notes, and final repair details.</Text>
                  {vehicleAtShop ? (
                    <View style={styles.serviceStateChip}>
                      <Text style={styles.serviceStateChipText}>{t('repairs.detail.vehicleAtServiceCenter', null, 'Vehicle at service center')}</Text>
                    </View>
                  ) : null}
                  {shopCanManagePartsOnRepair ? (
                    <View style={{ alignItems: 'flex-start', marginBottom: 8 }}>
                      <Button mode="outlined" onPress={navigateToManageParts}>
                        {t('repairs.detail.manageParts', null, 'Manage parts')}
                      </Button>
                    </View>
                  ) : null}
                  <Text style={styles.partsSectionLabel}>{t('repairs.detail.sectionPartsUsed')}</Text>
                  {(selectedParts.length > 0 ? selectedParts : repairParts).length === 0 ? (
                    <Text style={{ fontStyle: 'italic', color: 'gray' }}>{t('repairs.detail.noPartsRecordedYet', null, 'No parts recorded yet.')}</Text>
                  ) : (
                    <>
                      {/* Table header row */}
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                        <Text style={{ flex: 2, fontWeight: 'bold' }}>{t('repairs.detail.partColumnShort', null, 'Part')}</Text>
                        <Text style={{ flex: 1, fontWeight: 'bold', textAlign: 'center' }}>{t('repairs.detail.qtyColumnShort', null, 'Qty')}</Text>
                        <Text style={{ flex: 1, fontWeight: 'bold', textAlign: 'center' }}>{t('repairs.detail.priceColumnShort', null, 'Price')}</Text>
                        <Text style={{ flex: 1, fontWeight: 'bold', textAlign: 'center' }}>{t('repairs.detail.laborColumnShort', null, 'Labor')}</Text>
                      </View>
                      {displayPartsList.map((item, index) => (
                        <View key={item.id || index}>
                          {renderRepairPartItem({ item })}
                        </View>
                      ))}
                      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 10 }}>
                        <Text style={{ fontWeight: 'bold', marginRight: 10 }}>{t('repairs.detail.totalWithColon', null, 'Total:')}</Text>
                        <Text>
                          {formatMoneyAmount(displayPartsTotals.total, DEFAULT_CURRENCY)}
                        </Text>
                      </View>
                    </>
                  )}
                  {renderPartsSupplierSection()}
                  {(isMyShopRepair || (isShop && repair.status === 'ongoing' && repair.shop_profile === shopProfileId)) && (
                    <>
                      {repair.status === 'ongoing' && isShop && repair.shop_profile === shopProfileId && (
                        <>
                          <TextInput
                            mode="outlined"
                            placeholder={t('repairs.detail.shopNotes', null, 'Shop notes')}
                            value={shopDescription}
                            onChangeText={setShopDescription}
                            style={styles.input}
                            multiline
                          />
                          <TextInput
                            mode="outlined"
                            label={t('repairs.detail.finalVehicleKilometers', null, 'Final vehicle kilometers')}
                            keyboardType="numeric"
                            value={finalKilometers}
                            onChangeText={(text) => {
                              setFinalKilometers(text);
                              if (finalizeKmError) setFinalizeKmError('');
                            }}
                            style={styles.input}
                            error={Boolean(finalizeKmError)}
                          />
                          {finalizeKmError ? (
                            <Text style={styles.errorText}>{finalizeKmError}</Text>
                          ) : null}
                          <Button
                            mode="outlined"
                            icon="camera"
                            onPress={handlePickDashboardPhoto}
                            style={styles.dashboardPhotoBtn}
                          >
                            {pendingOdometerPhoto ? t('repairs.detail.changeDashboardPhoto', null, 'Change dashboard photo') : t('repairs.detail.uploadDashboardPhoto', null, 'Upload dashboard photo')}
                          </Button>
                          {pendingOdometerPhoto ? (
                            <Text style={styles.mutedText}>{t('repairs.detail.dashboardPhotoReady', null, 'Dashboard photo ready — will upload when you save or finalize.')}</Text>
                          ) : null}
                          <Text style={styles.mutedText}>
                            {t(
                              'repairs.detail.odometerHelpPrefix',
                              {
                                odometer:
                                  repair?.vehicle_kilometers != null
                                    ? `${Number(repair.vehicle_kilometers).toLocaleString()} km`
                                    : t('repairs.detail.odometerFromProfile', null, 'from profile'),
                              },
                              `Used for vehicle history and future service reminders. Defaults to the vehicle odometer (${
                                repair?.vehicle_kilometers != null
                                  ? `${Number(repair.vehicle_kilometers).toLocaleString()} km`
                                  : 'from profile'
                              }).`
                            )}
                            {repair?.prior_max_odometer_km != null
                              ? t(
                                  'repairs.detail.previousServiceRecord',
                                  { km: Number(repair.prior_max_odometer_km).toLocaleString() },
                                  ` Previous service record: ${Number(repair.prior_max_odometer_km).toLocaleString()} km.`
                                )
                              : ''}
                          </Text>
                          {renderShopEditableFinancialSummary()}
                          <View style={styles.completionSection}>
                            <Text style={styles.cardSectionTitle}>
                              {t('repairs.detail.paymentAndCompletion', null, 'Payment & completion')}
                            </Text>
                            <Text style={styles.cardBodyText}>
                              {t(
                                'repairs.detail.paymentDoesNotBlock',
                                null,
                                'Finalize when the work is finished — payment does not block completion.'
                              )}
                            </Text>
                          </View>
                          {renderPaymentStatusSelector()}
                          <TextInput
                            mode="outlined"
                            label={t('repairs.detail.warrantyMonthsLabel', null, 'Warranty months')}
                            keyboardType="numeric"
                            value={warrantyMonths}
                            onChangeText={setWarrantyMonths}
                            style={styles.input}
                          />
                          <Button
                            mode="contained"
                            onPress={() => handleUpdateRepair()}
                            style={styles.progressButton}
                          >
                            {t('repairs.detail.saveRepairProgress', null, 'Save repair progress')}
                          </Button>
                          {String(repair.status || '').toLowerCase() === 'ongoing' ? (
                            <Button
                              mode="contained"
                              onPress={() => handleFinalizeRepair()}
                              style={styles.progressButton}
                            >
                              {t('repairWizard.finalize', null, 'Finalize repair')}
                            </Button>
                          ) : null}
                          <Text style={styles.mutedText}>
                            {t(
                              'repairs.detail.finalizeBeforePaymentHint',
                              null,
                              'You can finalize before payment is collected — update payment status later from the completed record when needed.'
                            )}
                          </Text>
                        </>
                      )}
                    </>
                  )}
                  {(!isShop || repair.shop_profile !== shopProfileId) && (
                    <>
                      <Text style={styles.partsSectionLabel}>{t('repairs.detail.repairFinancialSummary', null, 'Repair financial summary')}</Text>
                      {hasFinancialSummary ? (
                        <>
                          <Text style={styles.detailLine}>{t('repairs.detail.laborColon', { amount: formatMoneyAmount(repair.labor_price, repair.currency) }, `Labor: ${formatMoneyAmount(repair.labor_price, repair.currency)}`)}</Text>
                          <Text style={styles.detailLine}>{t('repairs.detail.partsColon', { amount: formatMoneyAmount(repair.parts_price, repair.currency) }, `Parts: ${formatMoneyAmount(repair.parts_price, repair.currency)}`)}</Text>
                          <Text style={styles.detailLine}>
                            {t('repairs.detail.totalWithColon', null, 'Total:')}{' '}
                            {formatMoneyAmount(
                              resolveRepairDisplayTotal(repair),
                              repair.currency
                            )}
                          </Text>
                          <Text style={styles.detailLine}>{t('repairs.detail.paymentStatusTitle', null, 'Payment status')}: {formatPaymentStatus(repair.payment_status)}</Text>
                          <Text style={styles.detailLine}>
                            {repair.warranty_months != null
                              ? t('repairs.detail.warrantyMonthsValue', { months: repair.warranty_months }, `Warranty: ${repair.warranty_months} months`)
                              : t('repairs.detail.warrantyDash', null, 'Warranty: —')}
                          </Text>
                        </>
                      ) : (
                        <Text style={styles.mutedText}>{t('repairs.detail.financialSummaryNotAdded', null, 'Financial summary not added yet.')}</Text>
                      )}
                      <Text style={styles.mutedText}>
                        {isMyShopRepair
                          ? t('repairs.detail.afterFinalizeInvoiceHint', null, 'After finalize, create a platform invoice or attach an external PDF.')
                          : null}
                      </Text>
                    </>
                  )}
                </Card.Content>
            </Card>
            )}

            {isShop && (repair.shop_data_access_scope || canViewerSeeVehiclePlate) ? (
              <RelatedServiceHistoryCard
                payload={relatedServiceHistory}
                loading={relatedHistoryLoading}
                onOpenFullRecord={openHistoryRepair}
              />
            ) : null}

            {shouldShowTargetingCardForClient ? (
            <FloatingCard>
              <Text style={styles.cardTitle}>{t('repairs.detail.requestTargeting', null, 'Request targeting')}</Text>
              {preferredCenterNames.length > 0 ? (
                <View style={styles.chipsWrap}>
                  {preferredCenterNames.map((name, idx) => (
                    <View key={`${name}-${idx}`} style={styles.chip}>
                      <Text style={styles.chipText}>{name}</Text>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={styles.mutedText}>
                  {repair.request_targeting_mode === 'all_qualified' &&
                    'Sent to qualified service centers matching this vehicle and service.'}
                  {repair.request_targeting_mode === 'verified_only' &&
                    'Sent only to verified/guaranteed service centers.'}
                  {repair.request_targeting_mode === 'operator_assisted' &&
                    'Platform-assisted matching requested.'}
                  {repair.request_targeting_mode === 'selected_centers' &&
                    'No specific centers selected for this request.'}
                </Text>
              )}
            </FloatingCard>
            ) : null}

            <FloatingCard style={styles.mediaCardCompact}>
              <Text style={styles.cardTitle}>{t('repairs.detail.photosAndVideos')}</Text>
              <Text style={styles.mutedText}>
                {isDone
                  ? isOwnerLoggedServiceRecord
                    ? t('repairs.detail.photosOwnerLoggedDone')
                    : t('repairs.detail.photosPermanentRecord')
                  : isOpenStatus
                    ? canEditClientRequest
                      ? t('repairs.detail.mediaEditOpenHint')
                      : t('repairs.detail.mediaAttachedToRequest')
                    : t('repairs.detail.mediaDuringRepair')}
              </Text>
              {canEditClientRequest ? (
                <Button
                  mode="outlined"
                  onPress={handleAddPhotoOrVideo}
                  disabled={uploadingMedia}
                  style={styles.mediaAddButton}
                >
                  {uploadingMedia
                    ? t('repairs.detail.uploadingMedia')
                    : t('repairs.detail.addPhotoOrVideo')}
                </Button>
              ) : null}
              {mediaItems.length > 0 ? (
                <>
                  {imageMediaItems.length > 0 ? (
                    <View style={styles.mediaGrid}>
                      {imageMediaItems.map((m, imgIdx) => (
                        <View
                          key={m.id != null ? `img-${m.id}` : `img-legacy-${imgIdx}`}
                          style={styles.imageMediaCard}
                        >
                          <View style={styles.imageMediaCardInner}>
                            <RepairMediaThumbnail
                              sourcePath={mediaUrl(m)}
                              onPress={setSelectedImageUri}
                              style={styles.imageMediaThumb}
                            />
                            {canEditClientRequest && m.id != null ? (
                              <Pressable
                                style={styles.mediaRemoveBtn}
                                onPress={() => handleConfirmDeleteMedia(m)}
                                accessibilityLabel={t('repairs.detail.removeMediaA11y')}
                                hitSlop={10}
                              >
                                <MaterialCommunityIcons name="trash-can-outline" size={18} color="#fff" />
                              </Pressable>
                            ) : null}
                          </View>
                          <View style={styles.mediaMetaRow}>
                            <Text style={styles.mediaType}>{t('repairs.detail.mediaImage', null, 'Image')}</Text>
                            <Text style={styles.mediaDateText}>
                              {m.created_at ? new Date(m.created_at).toLocaleDateString() : '—'}
                            </Text>
                          </View>
                          {(m.description || m.caption) ? (
                            <Text style={styles.mediaCaption} numberOfLines={2}>
                              {m.description || m.caption}
                            </Text>
                          ) : null}
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {videoMediaItems.length > 0 ? (
                    <View style={{ marginTop: imageMediaItems.length > 0 ? 10 : 8 }}>
                      {videoMediaItems.map((m, vidIdx) => (
                        <View
                          key={m.id != null ? `vid-${m.id}` : `vid-legacy-${vidIdx}`}
                          style={styles.videoMediaCard}
                        >
                          <View style={styles.videoMediaHeaderRow}>
                            <View style={[styles.videoMediaTop, styles.videoMediaTopGrow]}>
                              <MaterialCommunityIcons name="video-outline" size={20} color={COLORS.PRIMARY} />
                              <Text style={styles.mediaType}>{t('repairs.detail.mediaVideo', null, 'Video')}</Text>
                              <Text style={styles.mediaDateText}>
                                {m.created_at ? new Date(m.created_at).toLocaleDateString() : '—'}
                              </Text>
                            </View>
                            {canEditClientRequest && m.id != null ? (
                              <Pressable
                                style={styles.mediaRemoveBtnInline}
                                onPress={() => handleConfirmDeleteMedia(m)}
                                accessibilityLabel={t('repairs.detail.removeMediaA11y')}
                                hitSlop={10}
                              >
                                <MaterialCommunityIcons name="trash-can-outline" size={22} color={COLORS.TEXT_MUTED} />
                              </Pressable>
                            ) : null}
                          </View>
                          <Text style={styles.mediaCaption} numberOfLines={2}>
                            {m.description || m.caption || mediaUrl(m)?.split('/').pop() || t('repairs.detail.videoAttachmentFallback')}
                          </Text>
                          <Button mode="outlined" compact style={styles.videoPlayBtn}>
                            Play (coming soon)
                          </Button>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </>
              ) : (
                <Text style={styles.detailLine}>{t('repairs.detail.noPhotosOrVideos')}</Text>
              )}
            </FloatingCard>

            {isShop ? renderOffersSection() : null}

          </View>
      </ScrollView>
      )}
    </ScreenBackground>
    <Modal
      visible={Boolean(selectedImageUri)}
      transparent
      animationType="fade"
      onRequestClose={() => setSelectedImageUri(null)}
    >
      <View style={styles.lightboxBackdrop}>
        <Pressable style={styles.lightboxClose} onPress={() => setSelectedImageUri(null)}>
          <MaterialCommunityIcons name="close" size={26} color="#fff" />
        </Pressable>
        {selectedImageUri ? (
          <Image source={{ uri: selectedImageUri }} style={styles.lightboxImage} resizeMode="contain" />
        ) : null}
      </View>
    </Modal>
    <Modal
      visible={counterModalVisible}
      transparent
      animationType="slide"
      onRequestClose={() => setCounterModalVisible(false)}
    >
      <View style={styles.counterModalBackdrop}>
        <View style={styles.counterModalCard}>
          <Text style={styles.counterModalTitle}>Suggest a different time</Text>
          <Text style={styles.counterModalPreview}>{formatSchedulePreview(counterDate)}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.counterDayRow}>
            {SCHEDULE_DAY_OFFSETS.map((opt) => (
              <Pressable
                key={opt.label}
                onPress={() => {
                  setCounterDayOffset(opt.days);
                  const next = applyDayOffset(
                    new Date(),
                    opt.days,
                    applyTimeSlotToDate(counterDate, counterTimeSlot)
                  );
                  setCounterDate(next);
                }}
                style={[
                  styles.counterChip,
                  counterDayOffset === opt.days && styles.counterChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.counterChipText,
                    counterDayOffset === opt.days && styles.counterChipTextActive,
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.counterDayRow}>
            {SCHEDULE_TIME_SLOTS.map((slot) => (
              <Pressable
                key={slot}
                onPress={() => {
                  setCounterTimeSlot(slot);
                  setCounterDate(applyTimeSlotToDate(counterDate, slot));
                }}
                style={[
                  styles.counterChip,
                  counterTimeSlot === slot && styles.counterChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.counterChipText,
                    counterTimeSlot === slot && styles.counterChipTextActive,
                  ]}
                >
                  {slot}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          <TextInput
            label="Note (optional)"
            value={counterNote}
            onChangeText={setCounterNote}
            mode="outlined"
            style={styles.counterNoteInput}
          />
          <View style={styles.counterModalActions}>
            <Button mode="outlined" onPress={() => setCounterModalVisible(false)}>
              Cancel
            </Button>
            <Button mode="contained" loading={submittingCounter} onPress={submitCounter}>
              Send to shop
            </Button>
          </View>
        </View>
      </View>
    </Modal>
    {Platform.OS === 'ios' ? (
      <InputAccessoryView nativeID={OP_LABOR_ACCESSORY_ID}>
        <View style={styles.opLaborAccessoryBar}>
          <Button
            compact
            mode="text"
            onPress={() => {
              const focused = opLaborFocusedId;
              Keyboard.dismiss();
              setOpLaborFocusedId(null);
              if (focused == null || String(focused).startsWith('menu-')) return;
              const op = operations.find((row) => Number(row.id) === Number(focused));
              if (op) {
                setTimeout(() => handleSaveOperationLabor(op), 80);
              }
            }}
          >
            {t('common.done', null, 'Done')}
          </Button>
        </View>
      </InputAccessoryView>
    ) : null}
    <OperationTypePickerSheet
      visible={operationTypePickerVisible}
      onClose={closeOperationTypePicker}
      options={operationTypePickerOptions}
      selectedTypeId={operationTypePickerSelectedId}
      suggestedTypeId={resolveEffectiveServiceTypeId(finalRepairTypeId, repair)}
      onConfirm={handleConfirmOperationType}
      loading={operationActionId != null}
      title={
        operationTypePickerMode === 'finalize'
          ? t('repairs.detail.finalServiceTypePickerTitle')
          : operationTypePickerMode === 'edit'
            ? t('repairs.detail.operationsPicker.editTitle')
            : t('repairs.detail.operationsPicker.title')
      }
      subtitle={
        operationTypePickerMode === 'finalize'
          ? t('repairs.detail.finalServiceTypePickerSubtitle')
          : operationTypePickerMode === 'edit'
            ? t('repairs.detail.operationsPicker.editSubtitle')
            : t('repairs.detail.operationsPicker.subtitle')
      }
      confirmLabel={
        operationTypePickerMode === 'finalize'
          ? t('repairs.detail.finalServiceTypeConfirm')
          : operationTypePickerMode === 'edit'
            ? t('repairs.detail.operationsPicker.confirmEdit')
            : t('repairs.detail.operationsPicker.confirm')
      }
    />
    <FinalizeOdometerEvidenceSheet
      visible={Boolean(odometerEvidenceSheet?.visible)}
      onDismiss={() => setOdometerEvidenceSheet(null)}
      analysis={odometerEvidenceSheet?.analysis}
      enteredKm={odometerEvidenceSheet?.km}
      priorMaxKm={repair?.prior_max_odometer_km}
      pendingPhoto={pendingOdometerPhoto}
      discrepancyNote={odometerDiscrepancyNote}
      onChangeDiscrepancyNote={setOdometerDiscrepancyNote}
      onPickPhoto={handlePickDashboardPhoto}
      onFinalizeWithPhoto={handleOdometerSheetFinalize}
      onConfirmWithoutPhoto={handleOdometerSheetConfirmWithoutPhoto}
      allowConfirmWithoutPhoto={Boolean(
        odometerEvidenceSheet?.analysis?.requiresPhotoOrConfirm &&
          !odometerEvidenceSheet?.analysis?.blocked
      )}
      finalizing={odometerSheetFinalizing}
      bottomInset={insets.bottom}
    />
    <Modal
      visible={warehouseReceiveOpen}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={() => setWarehouseReceiveOpen(false)}
    >
      <View style={[styles.warehouseReceiveModal, { paddingTop: Math.max(insets.top, 8) }]}>
        <View style={styles.warehouseReceiveHeader}>
          <Button mode="text" compact onPress={() => setWarehouseReceiveOpen(false)}>
            {t('common.cancel', null, 'Cancel')}
          </Button>
          <Text style={styles.warehouseReceiveTitle}>
            {t(
              'repairs.detail.warehouseReceiveTitle',
              null,
              'Supplier invoice → stock'
            )}
          </Text>
          <Button mode="text" compact onPress={() => setWarehouseReceiveOpen(false)}>
            {t('common.done', null, 'Done')}
          </Button>
        </View>
        <Text style={styles.warehouseReceiveHint}>
          {t(
            'repairs.detail.warehouseReceiveHint',
            null,
            'Upload 1–3 invoices one after another. After each confirm you stay here for the next. Cancel or Done returns to the repair (unfinished drafts stay under Warehouse → Documents — use Back — discard draft to delete). Same supplier + invoice # cannot be received twice.'
          )}
        </Text>
        <View style={styles.warehouseReceiveBody}>
          {warehouseReceiveOpen ? (
            <ShopWarehouseReceiveScreen
              ref={warehouseReceiveRef}
              navigation={navigation}
              embedded
              stayOpenAfterCommit
              onCommitted={async ({ batch: committedBatch } = {}) => {
                const token = await AsyncStorage.getItem('@access_token');
                const isCredit =
                  committedBatch?.batch_kind === 'credit_note' ||
                  committedBatch?.batch_kind === 'credit';
                const lines =
                  !isCredit && Array.isArray(committedBatch?.lines)
                    ? committedBatch.lines
                    : [];
                let added = 0;
                for (const line of lines) {
                  const shopPartId = line?.shop_part;
                  if (!shopPartId) continue;
                  const qty = Number(line.quantity);
                  if (!Number.isFinite(qty) || qty <= 0) continue;
                  const minor = Number(
                    line.unit_price_ex_vat_minor ?? line.unit_price_minor ?? 0
                  );
                  try {
                    await addRepairPart(token, repairId, {
                      shop_part_id: shopPartId,
                      quantity: qty,
                      price_per_item_at_use: Number.isFinite(minor)
                        ? (minor / 100).toFixed(2)
                        : undefined,
                      note: line.part_number
                        ? `Invoice ${committedBatch?.invoice_number || ''}`.trim()
                        : '',
                    });
                    added += 1;
                  } catch (addErr) {
                    console.warn('Auto-add repair part failed', addErr);
                  }
                }
                if (added > 0) {
                  try {
                    await issueAllRepairPartsFromStock(token, repairId);
                  } catch (issueErr) {
                    // Parts stay on the repair — staff can issue from Manage parts.
                    console.warn('Auto stock issue skipped', issueErr);
                  }
                }
                await refreshRepair();
                await refreshParts();
                showMessage(
                  t(
                    'repairs.detail.warehouseReceiveCommittedTitle',
                    null,
                    'Stock updated'
                  ),
                  added > 0
                    ? t(
                        'repairs.detail.warehouseReceivePartsAddedBody',
                        { count: added },
                        `${added} part(s) added to this repair from stock. Remove any you do not need under Manage parts.`
                      )
                    : t(
                        'repairs.detail.warehouseReceiveCommittedBody',
                        null,
                        'Upload another invoice here, or tap Done and issue parts to this repair from Manage parts.'
                      ),
                  { variant: 'success' }
                );
              }}
            />
          ) : null}
        </View>
      </View>
    </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  cancelRequestTopBar: {
    marginHorizontal: 4,
    marginBottom: 4,
  },
  cancelRequestTopButton: {
    borderColor: 'rgba(220, 38, 38, 0.55)',
    alignSelf: 'stretch',
  },
  cancelRequestTopButtonContent: {
    paddingVertical: 2,
  },
  cancelRequestTopHint: {
    marginTop: 6,
    marginHorizontal: 2,
    color: 'rgba(255,255,255,0.72)',
    fontSize: 12,
    lineHeight: 16,
  },
  heroWrap: {
    marginHorizontal: 0,
    marginTop: 8,
  },
  heroInner: {
    paddingVertical: 4,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  heroTextCol: {
    flex: 1,
    paddingRight: 10,
    minWidth: 0,
  },
  heroTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '800',
  },
  heroPlate: {
    color: 'rgba(255,255,255,0.95)',
    fontSize: 16,
    fontWeight: '600',
    marginTop: 4,
  },
  heroPlateHidden: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 14,
    fontStyle: 'italic',
    marginTop: 4,
  },
  heroVehicleLink: {
    color: 'rgba(147,197,253,0.95)',
    fontSize: 12,
    marginTop: 6,
    fontWeight: '600',
  },
  heroReference: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 13,
    marginTop: 4,
    fontWeight: '600',
  },
  heroSub: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 14,
    marginTop: 2,
  },
  heroMeta: {
    color: 'rgba(255,255,255,0.9)',
    marginTop: 2,
  },
  cardTitle: {
    color: COLORS.TEXT_DARK,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
  },
  partsExportCard: {
    marginBottom: 12,
    gap: 8,
  },
  detailLine: {
    color: COLORS.TEXT_DARK,
    fontSize: 14,
    marginBottom: 6,
    lineHeight: 20,
  },
  editRequestButton: {
    alignSelf: 'flex-start',
    marginBottom: 10,
  },
  mutedText: {
    color: COLORS.TEXT_MUTED,
    fontSize: 13,
    lineHeight: 18,
  },
  arrivalButton: {
    marginTop: 10,
    alignSelf: 'flex-start',
  },
  cancelAppointmentButton: {
    marginTop: 8,
    alignSelf: 'flex-start',
  },
  rescheduleCard: {
    marginBottom: 12,
    borderColor: 'rgba(245,158,11,0.35)',
    borderWidth: 1,
  },
  missedAppointmentCard: {
    borderColor: 'rgba(180,83,9,0.45)',
    backgroundColor: 'rgba(180,83,9,0.06)',
  },
  rescheduleActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  counterModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  counterModalCard: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 16,
    paddingBottom: Platform.OS === 'ios' ? 28 : 16,
  },
  counterModalTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
    color: '#0f172a',
  },
  counterModalPreview: {
    fontSize: 15,
    fontWeight: '600',
    color: '#334155',
    marginBottom: 12,
  },
  counterDayRow: {
    marginBottom: 10,
  },
  counterChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#f1f5f9',
    marginRight: 8,
  },
  counterChipActive: {
    backgroundColor: '#0F4C81',
  },
  counterChipText: {
    color: '#334155',
    fontWeight: '600',
    fontSize: 13,
  },
  counterChipTextActive: {
    color: '#fff',
  },
  counterNoteInput: {
    marginBottom: 12,
    backgroundColor: '#fff',
  },
  counterModalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  warningText: {
    color: '#b45309',
    fontSize: 12,
    lineHeight: 17,
    marginTop: 6,
  },
  errorText: {
    color: '#b91c1c',
    fontSize: 13,
    lineHeight: 18,
    marginTop: 4,
    marginBottom: 4,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    backgroundColor: 'rgba(15,76,129,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(15,76,129,0.25)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 6,
  },
  chipText: {
    color: '#1e3a8a',
    fontSize: 12,
    fontWeight: '700',
  },
  mediaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(15,23,42,0.1)',
    paddingVertical: 8,
    gap: 10,
  },
  mediaType: {
    color: COLORS.PRIMARY,
    fontWeight: '700',
    textTransform: 'capitalize',
    minWidth: 70,
  },
  mediaCaption: {
    color: COLORS.TEXT_DARK,
    fontSize: 12,
    marginTop: 2,
  },
  mediaCardCompact: {
    paddingBottom: 6,
  },
  mediaAddButton: {
    marginTop: 10,
    alignSelf: 'flex-start',
  },
  mediaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  imageMediaCard: {
    width: '48%',
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.08)',
    borderRadius: 12,
    backgroundColor: '#fff',
    padding: 6,
  },
  imageMediaCardInner: {
    position: 'relative',
  },
  mediaRemoveBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.52)',
    borderRadius: 18,
    padding: 6,
  },
  mediaRemoveBtnInline: {
    padding: 4,
    marginLeft: 4,
  },
  imageMediaThumb: {
    width: '100%',
    height: 110,
    borderRadius: 8,
    backgroundColor: 'rgba(15,23,42,0.06)',
    marginBottom: 6,
  },
  mediaMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  mediaDateText: {
    color: COLORS.TEXT_MUTED,
    fontSize: 11,
  },
  videoMediaCard: {
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.08)',
    borderRadius: 12,
    backgroundColor: '#fff',
    padding: 10,
    marginBottom: 8,
  },
  videoMediaHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  videoMediaTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  videoMediaTopGrow: {
    flex: 1,
    flexWrap: 'wrap',
  },
  videoPlayBtn: {
    marginTop: 8,
    alignSelf: 'flex-start',
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2,6,23,0.95)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  lightboxImage: {
    width: '100%',
    height: '85%',
  },
  lightboxClose: {
    position: 'absolute',
    top: 42,
    right: 16,
    zIndex: 2,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerCard: {
    marginHorizontal: 0,
    marginVertical: 8,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.08)',
  },
  offersProminentCard: {
    borderColor: COLORS.PRIMARY,
    borderWidth: 2,
    marginBottom: 12,
  },
  addPartCard: {
    marginHorizontal: 0,
    marginVertical: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.08)',
  },
  partCard: {
    marginHorizontal: 0,
    marginVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.08)',
  },
  input: {
    marginVertical: 8,
  },
  pickerContainer: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    marginBottom: 16,
    backgroundColor: '#fff',
  },
  pickerContainerError: {
    borderColor: '#b91c1c',
    borderWidth: 2,
  },
  finalizeTypePickerButton: {
    marginTop: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    backgroundColor: '#f8fafc',
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  finalizeTypePickerButtonError: {
    borderColor: '#b91c1c',
    borderWidth: 2,
  },
  finalizeTypePickerValue: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.TEXT_DARK,
  },
  finalizeTypePickerPlaceholder: {
    fontWeight: '500',
    color: '#64748b',
  },
  finalizeTypePickerAction: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.PRIMARY,
  },
  finalizeRequiredCard: {
    marginBottom: 12,
    padding: 14,
    borderRadius: 12,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: 'rgba(15,76,129,0.22)',
  },
  opLaborAccessoryBar: {
    backgroundColor: '#e8eef5',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#cbd5e1',
    alignItems: 'flex-end',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  warehouseReceiveModal: {
    flex: 1,
    backgroundColor: '#0b1220',
  },
  warehouseReceiveHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingBottom: 4,
    gap: 4,
  },
  warehouseReceiveTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: '#f8fafc',
    textAlign: 'center',
  },
  warehouseReceiveHint: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    fontSize: 13,
    color: '#94a3b8',
    lineHeight: 18,
  },
  warehouseReceiveBody: {
    flex: 1,
    minHeight: 0,
  },
  lightActionCard: {
    backgroundColor: '#ffffff',
    borderWidth: 2,
    borderColor: 'rgba(15,76,129,0.4)',
  },
  lightActionCardError: {
    borderColor: '#b91c1c',
  },
  cardSectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.TEXT_DARK,
    marginBottom: 6,
  },
  cardBodyText: {
    fontSize: 14,
    color: COLORS.TEXT_MUTED,
    lineHeight: 20,
    marginBottom: 8,
  },
  labelSmallDark: {
    color: COLORS.TEXT_DARK,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 4,
    marginBottom: 6,
  },
  warningTextOnLight: {
    color: '#b45309',
    fontSize: 13,
    lineHeight: 18,
    marginTop: 8,
    fontWeight: '600',
  },
  paymentChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 4,
  },
  paymentChip: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(15,23,42,0.18)',
    backgroundColor: '#f8fafc',
  },
  paymentChipSelected: {
    borderColor: COLORS.PRIMARY,
    backgroundColor: 'rgba(15,76,129,0.12)',
  },
  paymentChipDisabled: {
    opacity: 0.55,
  },
  paymentChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.TEXT_DARK,
  },
  paymentChipTextSelected: {
    color: COLORS.PRIMARY,
  },
  completionSection: {
    marginTop: 12,
    marginBottom: 4,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(15,23,42,0.12)',
  },
  pickerLight: {
    width: '100%',
    color: COLORS.TEXT_DARK,
  },
  pickerItemLight: {
    color: COLORS.TEXT_DARK,
    fontSize: 16,
  },
  finalizeRequiredCardTop: {
    marginTop: 4,
  },
  finalizeRequiredCardError: {
    backgroundColor: '#fff5f5',
    borderColor: '#b91c1c',
  },
  ongoingClientCard: {
    marginBottom: 10,
  },
  readyPickupClientCard: {
    marginBottom: 10,
    backgroundColor: '#f0fdf4',
    borderColor: '#86efac',
  },
  partsSupplierSection: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(15,23,42,0.12)',
  },
  partsSupplierHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  doneCollapsibleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  labelSmall: {
    color: COLORS.TEXT_MUTED,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 4,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  offerCard: {
    marginHorizontal: 0,
    marginVertical: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.08)',
  },
  offerEmptyText: {
    textAlign: 'center',
    marginTop: 10,
    color: COLORS.TEXT_MUTED,
  },
  offerEmptyHint: {
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 10,
    color: COLORS.TEXT_MUTED,
    fontSize: 13,
  },
  offerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
    gap: 10,
  },
  offerShopName: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.TEXT_DARK,
    marginBottom: 6,
  },
  offerBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  offerBadgeSoft: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(15,23,42,0.07)',
  },
  offerBadgeSoftText: {
    color: COLORS.TEXT_MUTED,
    fontSize: 12,
    fontWeight: '600',
  },
  offerBadgeBooked: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(16,185,129,0.15)',
  },
  offerBadgeBookedText: {
    color: '#047857',
    fontSize: 12,
    fontWeight: '700',
  },
  offerPrice: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.TEXT_DARK,
  },
  offerDescription: {
    color: COLORS.TEXT_DARK,
    marginBottom: 8,
  },
  offerMetaText: {
    color: COLORS.TEXT_MUTED,
    marginBottom: 4,
  },
  offerActionsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
    width: '100%',
    alignSelf: 'stretch',
  },
  partsSectionLabel: {
    fontWeight: '700',
    color: COLORS.TEXT_DARK,
    marginTop: 6,
    marginBottom: 6,
  },
  progressButton: {
    marginTop: 8,
  },
  dashboardPhotoBtn: {
    marginTop: 4,
    marginBottom: 4,
  },
  serviceStateChip: {
    alignSelf: 'flex-start',
    marginTop: 8,
    marginBottom: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(15,76,129,0.12)',
  },
  serviceStateChipText: {
    color: '#1e3a8a',
    fontSize: 12,
    fontWeight: '700',
  },
  serviceStateChipDone: {
    alignSelf: 'flex-start',
    marginTop: 8,
    marginBottom: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(16,185,129,0.15)',
  },
  serviceStateChipDoneText: {
    color: '#047857',
    fontSize: 12,
    fontWeight: '700',
  },
  summaryValueEmphasis: {
    fontWeight: '800',
    fontSize: 15,
  },
  historyRecordCard: {
    marginHorizontal: 0,
    marginVertical: 8,
  },
  historyHelperText: {
    color: COLORS.TEXT_MUTED,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 10,
  },
  trustHint: {
    color: COLORS.TEXT_MUTED,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 10,
    fontStyle: 'italic',
  },
  confirmationCard: {
    marginBottom: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(15,76,129,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(15,76,129,0.2)',
    gap: 6,
  },
  confirmationTitle: {
    color: COLORS.TEXT_DARK,
    fontSize: 13,
    fontWeight: '700',
  },
  confirmationBody: {
    color: COLORS.TEXT_MUTED,
    fontSize: 13,
    lineHeight: 18,
  },
  confirmationActionBtn: {
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  confirmationShopActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  evidenceChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  evidenceChip: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: 'rgba(15,23,42,0.08)',
  },
  evidenceChipText: {
    color: COLORS.TEXT_DARK,
    fontSize: 12,
    fontWeight: '600',
  },
  completedPillRow: {
    marginBottom: 12,
  },
  completedPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(16,185,129,0.18)',
  },
  completedPillText: {
    color: '#047857',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  summarySectionTitle: {
    marginTop: 10,
    marginBottom: 6,
    color: COLORS.TEXT_DARK,
    fontWeight: '800',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.45,
    opacity: 0.88,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 5,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(15,23,42,0.06)',
  },
  summaryLabel: {
    color: COLORS.TEXT_MUTED,
    fontSize: 13,
    flexShrink: 0,
    maxWidth: '42%',
    paddingRight: 8,
  },
  summaryValue: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    textAlign: 'right',
    color: COLORS.TEXT_DARK,
    fontSize: 14,
    fontWeight: '600',
  },
  summaryValueCol: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    alignItems: 'flex-end',
  },
  shopNameLink: {
    color: COLORS.PRIMARY,
    fontWeight: '700',
    flexShrink: 1,
    minWidth: 0,
  },
  shopTapHint: {
    color: COLORS.TEXT_MUTED,
    fontSize: 11,
    marginTop: 2,
    textAlign: 'right',
  },
  shopTapHintLeft: {
    textAlign: 'left',
  },
});