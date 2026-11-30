import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, FlatList, StyleSheet, Pressable, Modal, ScrollView } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { Text, ActivityIndicator, Searchbar, Chip, TextInput, Button } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';

import FloatingCard from '../ui/FloatingCard';
import EmptyStateCard from '../ui/EmptyStateCard';
import ProTabBar from '../ui/ProTabBar';
import { PRIMARY, TEXT_DARK, TEXT_MUTED } from '../../constants/colors';
import { listStockInventory, listStockMovements } from '../../api/warehouse';
import { updateShopPart } from '../../api/parts';
import { fetchUnits } from '../../api/partCatalog';
import { showMessage } from '../../utils/crossPlatformAlert';
import { useTranslation } from '../../i18n';

function StockStatusBadge({ status, qty, inStockLabel, outOfStockLabel }) {
  const inStock = status === 'in_stock' || Number(qty) > 0;
  return (
    <View style={[styles.badge, inStock ? styles.badgeIn : styles.badgeOut]}>
      <Text style={[styles.badgeText, inStock ? styles.badgeTextIn : styles.badgeTextOut]}>
        {inStock ? inStockLabel : outOfStockLabel}
      </Text>
    </View>
  );
}

function StockRow({ row, onSelect }) {
  const { t } = useTranslation();
  const qty = Number(row.stock_quantity);
  return (
    <Pressable onPress={() => onSelect(row)}>
      <FloatingCard style={styles.stockCard}>
        <View style={styles.row}>
          <MaterialCommunityIcons
            name={qty > 0 ? 'package-variant-closed' : 'package-variant-closed-remove'}
            size={22}
            color={qty > 0 ? PRIMARY : '#b45309'}
          />
          <View style={styles.body}>
            <Text style={styles.title} numberOfLines={1}>
              {row.part_name || 'Part'}
            </Text>
            <Text style={styles.meta}>
              {row.part_number || '—'}
              {row.brand ? ` · ${row.brand}` : ''}
              {row.shop_sku ? ` · SKU ${row.shop_sku}` : ''}
            </Text>
            {row.part_type ? <Text style={styles.meta}>{row.part_type}</Text> : null}
          </View>
          <View style={styles.qtyCol}>
            <StockStatusBadge
              status={row.stock_status}
              qty={qty}
              inStockLabel={t('partnerDashboard.warehouse.inStock', null, 'In stock')}
              outOfStockLabel={t('partnerDashboard.warehouse.outOfStock', null, 'Out of stock')}
            />
            <Text style={[styles.qty, qty <= 0 && styles.qtyLow]}>
              {row.stock_quantity}
              {row.stock_unit ? ` ${row.stock_unit}` : ''}
            </Text>
            <MaterialCommunityIcons name="pencil-outline" size={16} color={TEXT_MUTED} />
          </View>
        </View>
      </FloatingCard>
    </Pressable>
  );
}

function MovementRow({ mv, movementLabels }) {
  const delta = Number(mv.quantity_delta);
  const positive = delta > 0;
  const typeLabel = movementLabels[mv.movement_type] || mv.movement_type;
  const ref = mv.reference || mv.invoice_number || '';

  return (
    <FloatingCard style={styles.moveCard}>
      <View style={styles.row}>
        <MaterialCommunityIcons
          name={positive ? 'arrow-down-bold' : 'arrow-up-bold'}
          size={20}
          color={positive ? '#15803d' : '#dc2626'}
        />
        <View style={styles.body}>
          <Text style={styles.title} numberOfLines={1}>
            {typeLabel}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {mv.part_name || mv.part_number || 'Part'}
          </Text>
          {ref ? (
            <Text style={styles.refLine} numberOfLines={1}>
              {mv.movement_type === 'repair_usage' ? 'Repair: ' : 'Doc: '}
              {ref}
            </Text>
          ) : null}
          <Text style={styles.meta}>{mv.created_at?.slice(0, 10) || ''}</Text>
        </View>
        <Text style={[styles.delta, positive ? styles.deltaPos : styles.deltaNeg]}>
          {positive ? '+' : ''}
          {mv.quantity_delta}
          {mv.stock_unit ? ` ${mv.stock_unit}` : ''}
        </Text>
      </View>
    </FloatingCard>
  );
}

const PREFERRED_UNIT_CODES = ['piece', 'ml', 'L', 'g', 'kg'];

export default function ShopWarehouseStockPanel() {
  const { t } = useTranslation();
  const stockViewTabs = useMemo(
    () => [
      { value: 'stock', label: t('partnerDashboard.warehouse.stockTab'), icon: 'package-variant-closed' },
      { value: 'movements', label: t('partnerDashboard.warehouse.movementsTab'), icon: 'swap-horizontal' },
    ],
    [t]
  );
  const sortOptions = useMemo(
    () => [
      { value: 'name', label: t('partnerDashboard.warehouse.sortName') },
      { value: 'qty', label: t('partnerDashboard.warehouse.sortQty') },
      { value: 'part_number', label: t('partnerDashboard.warehouse.sortPartNumber') },
      { value: 'brand', label: t('partnerDashboard.warehouse.sortBrand') },
    ],
    [t]
  );
  const movementLabels = useMemo(
    () => ({
      purchase: t('partnerDashboard.warehouse.movementPurchase', null, 'Goods in'),
      repair_usage: t('partnerDashboard.warehouse.movementRepairUsage', null, 'Used on repair'),
      adjustment: t('partnerDashboard.warehouse.movementAdjustment', null, 'Adjustment'),
      supplier_return: t('partnerDashboard.warehouse.movementSupplierReturn', null, 'Return to supplier'),
      issue: t('partnerDashboard.warehouse.movementIssue', null, 'Issue'),
      reversal: t('partnerDashboard.warehouse.movementReversal', null, 'Reversal'),
    }),
    [t]
  );
  const [view, setView] = useState('stock');
  const [loading, setLoading] = useState(true);
  const [inventory, setInventory] = useState([]);
  const [movements, setMovements] = useState([]);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('name');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [showCatalogZeros, setShowCatalogZeros] = useState(false);
  const [selectedPartId, setSelectedPartId] = useState(null);
  const [units, setUnits] = useState([]);
  const [editRow, setEditRow] = useState(null);
  const [editName, setEditName] = useState('');
  const [editPartNumber, setEditPartNumber] = useState('');
  const [editSku, setEditSku] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editUnitId, setEditUnitId] = useState(null);
  const [editStockOnHand, setEditStockOnHand] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await AsyncStorage.getItem('@access_token');
      const [stockRows, movementRows, unitRows] = await Promise.all([
        listStockInventory(token, {
          search: search.trim(),
          sort,
          inStock: inStockOnly,
          hideOrphanZero: !showCatalogZeros,
        }),
        listStockMovements(token, {
          shopPartId: selectedPartId || undefined,
          limit: 150,
        }),
        units.length ? Promise.resolve(units) : fetchUnits(token).catch(() => []),
      ]);
      setInventory(Array.isArray(stockRows) ? stockRows : []);
      setMovements(Array.isArray(movementRows) ? movementRows : []);
      if (!units.length && Array.isArray(unitRows)) {
        const preferred = PREFERRED_UNIT_CODES.map((code) =>
          unitRows.find((u) => String(u.code).toLowerCase() === code.toLowerCase())
        ).filter(Boolean);
        const rest = unitRows.filter(
          (u) => !PREFERRED_UNIT_CODES.some((c) => c.toLowerCase() === String(u.code).toLowerCase())
        );
        setUnits([...preferred, ...rest]);
      }
    } catch (err) {
      showMessage('Stock', err.message || 'Could not load stock');
    } finally {
      setLoading(false);
    }
  }, [inStockOnly, search, selectedPartId, showCatalogZeros, sort, units.length]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useEffect(() => {
    if (view === 'movements') {
      load();
    }
  }, [selectedPartId, view]);

  const selectedPart = useMemo(
    () => inventory.find((r) => r.shop_part_id === selectedPartId),
    [inventory, selectedPartId]
  );

  const originalUnit = useMemo(() => {
    if (!editRow) return null;
    return (
      units.find((u) => Number(u.id) === Number(editRow.stock_unit_id)) ||
      units.find((u) => String(u.code).toLowerCase() === String(editRow.stock_unit_code || '').toLowerCase()) ||
      null
    );
  }, [editRow, units]);

  const selectedUnit = useMemo(
    () => units.find((u) => Number(u.id) === Number(editUnitId)) || null,
    [editUnitId, units]
  );

  const uomDimensionChanged = Boolean(
    originalUnit &&
      selectedUnit &&
      String(originalUnit.dimension) !== String(selectedUnit.dimension)
  );

  const openEdit = (row) => {
    setEditRow(row);
    setEditName(row.part_name || '');
    setEditPartNumber(row.part_number || '');
    setEditSku(row.shop_sku || '');
    setEditPrice(row.price != null ? String(row.price) : '');
    setEditUnitId(row.stock_unit_id || null);
    setEditStockOnHand(row.stock_quantity != null ? String(row.stock_quantity) : '');
  };

  const closeEdit = () => {
    if (saving) return;
    setEditRow(null);
  };

  const openMovementsFor = (row) => {
    setSelectedPartId(row.shop_part_id);
    setView('movements');
    // Keep editRow so we can reopen; only hide the modal.
    setEditRow(null);
  };

  const saveMaterial = async () => {
    if (!editRow?.shop_part_id) return;
    if (uomDimensionChanged && String(editStockOnHand).trim() === '') {
      showMessage(
        t('partnerDashboard.warehouse.stockOnHandRequiredTitle', null, 'On-hand required'),
        t(
          'partnerDashboard.warehouse.stockOnHandRequiredBody',
          null,
          'When switching unit type (e.g. ml → piece), set the correct on-hand quantity in the new unit.'
        )
      );
      return;
    }
    setSaving(true);
    try {
      const token = await AsyncStorage.getItem('@access_token');
      const payload = {
        shop_sku: String(editSku || '').trim(),
        part_name: String(editName || '').trim(),
        part_number: String(editPartNumber || '').trim(),
      };
      if (editPrice !== '' && Number.isFinite(Number(editPrice))) {
        payload.price = String(editPrice);
      }
      if (editUnitId) {
        payload.base_uom_id = Number(editUnitId);
      }
      if (uomDimensionChanged || String(editStockOnHand).trim() !== String(editRow.stock_quantity)) {
        const n = Number(editStockOnHand);
        if (Number.isFinite(n)) {
          payload.stock_on_hand = String(n);
        }
      }
      await updateShopPart(token, editRow.shop_part_id, payload);
      showMessage(
        t('partnerDashboard.warehouse.materialSavedTitle', null, 'Material updated'),
        t('partnerDashboard.warehouse.materialSavedBody', null, 'Your listing was saved.'),
        { variant: 'success' }
      );
      setEditRow(null);
      await load();
    } catch (err) {
      let message =
        err.responseText ||
        err.message ||
        t('partnerDashboard.warehouse.materialSaveFailedBody', null, 'Try again.');
      try {
        const parsed = JSON.parse(err.responseText || err.message || '');
        if (parsed?.stock_on_hand) {
          message = Array.isArray(parsed.stock_on_hand)
            ? parsed.stock_on_hand.join(' ')
            : String(parsed.stock_on_hand);
        } else if (parsed?.part_number) {
          message = Array.isArray(parsed.part_number)
            ? parsed.part_number.join(' ')
            : String(parsed.part_number);
        } else if (parsed?.detail) {
          message = Array.isArray(parsed.detail)
            ? parsed.detail.join(' ')
            : String(parsed.detail);
        } else if (typeof parsed === 'object' && parsed) {
          message = Object.values(parsed).flat().join(' ');
        }
      } catch {
        /* plain text */
      }
      showMessage(
        t('partnerDashboard.warehouse.materialSaveFailedTitle', null, 'Could not save'),
        message
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading && !inventory.length && !movements.length) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={PRIMARY} />
      </View>
    );
  }

  return (
    <View style={styles.panelRoot}>
      <ProTabBar tabs={stockViewTabs} value={view} onChange={setView} style={styles.viewTabs} />

      {view === 'stock' ? (
        <>
          <View style={styles.filters}>
            <Searchbar
              placeholder={t(
                'partnerDashboard.warehouse.searchPlaceholder',
                null,
                'Search part, number, SKU…'
              )}
              value={search}
              onChangeText={setSearch}
              onSubmitEditing={load}
              onClearIconPress={() => setSearch('')}
              style={styles.search}
              inputStyle={{ fontSize: 14 }}
            />
            <View style={styles.sortRow}>
              {sortOptions.map((opt) => (
                <Chip
                  key={opt.value}
                  compact
                  selected={sort === opt.value}
                  onPress={() => setSort(opt.value)}
                  style={styles.sortChip}
                >
                  {opt.label}
                </Chip>
              ))}
              <Chip
                compact
                selected={inStockOnly}
                onPress={() => setInStockOnly((v) => !v)}
                style={styles.sortChip}
              >
                {t('partnerDashboard.warehouse.inStockOnly', null, 'In stock only')}
              </Chip>
              <Chip
                compact
                selected={showCatalogZeros}
                onPress={() => setShowCatalogZeros((v) => !v)}
                style={styles.sortChip}
              >
                {t('partnerDashboard.warehouse.showZeroCatalog', null, 'Show 0-qty catalog')}
              </Chip>
            </View>
          </View>
          <FlatList
            data={inventory}
            keyExtractor={(item) => String(item.shop_part_id)}
            contentContainerStyle={styles.list}
            refreshing={loading}
            onRefresh={load}
            ListEmptyComponent={
              <EmptyStateCard
                icon="package-variant"
                title={t('partnerDashboard.warehouse.inventoryEmptyTitle')}
                subtitle={t('partnerDashboard.warehouse.inventoryEmptySubtitle')}
              />
            }
            renderItem={({ item }) => <StockRow row={item} onSelect={openEdit} />}
          />
        </>
      ) : (
        <FlatList
          data={movements}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          refreshing={loading}
          onRefresh={load}
          ListHeaderComponent={
            <View style={styles.moveHeader}>
              {selectedPart ? (
                <View style={styles.filterBanner}>
                  <Pressable
                    onPress={() => {
                      setSelectedPartId(null);
                      load();
                    }}
                  >
                    <Text style={styles.filterTitle}>{selectedPart.part_name}</Text>
                    <Text style={styles.filterText}>
                      {t(
                        'partnerDashboard.warehouse.movementsFilterHint',
                        null,
                        'Purchase docs and repair usage for this part — tap title to show all movements'
                      )}
                    </Text>
                  </Pressable>
                  <View style={styles.filterActions}>
                    <Button
                      mode="contained"
                      compact
                      onPress={() => openEdit(selectedPart)}
                    >
                      {t('partnerDashboard.warehouse.editMaterial', null, 'Edit material')}
                    </Button>
                    <Button
                      mode="outlined"
                      compact
                      onPress={() => {
                        setView('stock');
                        openEdit(selectedPart);
                      }}
                      textColor="#fff"
                      style={styles.filterOutlined}
                    >
                      {t('partnerDashboard.warehouse.backToInventory', null, 'Back to inventory')}
                    </Button>
                  </View>
                </View>
              ) : (
                <>
                  <Text style={styles.sectionTitle}>
                    {t('partnerDashboard.warehouse.movementsSectionTitle', null, 'Stock movements')}
                  </Text>
                  <Text style={styles.sectionHint}>
                    {t(
                      'partnerDashboard.warehouse.movementsSectionHint',
                      null,
                      'Goods in from supplier invoices, returns, and repair usage'
                    )}
                  </Text>
                </>
              )}
            </View>
          }
          ListEmptyComponent={
            <EmptyStateCard
              icon="swap-horizontal"
              title={t('partnerDashboard.warehouse.noMovementsTitle')}
              subtitle={
                selectedPart
                  ? t(
                      'partnerDashboard.warehouse.noMovementsForPart',
                      null,
                      'No ledger entries for this part — if you deleted documents from the database, movements may have been removed too.'
                    )
                  : t(
                      'partnerDashboard.warehouse.noMovementsHint',
                      null,
                      'Movements appear when you complete receiving (goods in) or use parts on repairs.'
                    )
              }
            />
          }
          renderItem={({ item }) => <MovementRow mv={item} movementLabels={movementLabels} />}
        />
      )}

      <Modal
        visible={Boolean(editRow)}
        transparent
        animationType="fade"
        onRequestClose={closeEdit}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={closeEdit} />
          <View style={styles.modalCard}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle}>
                {t('partnerDashboard.warehouse.editMaterialTitle', null, 'Edit material')}
              </Text>
              <Text style={styles.modalHint}>
                {t(
                  'partnerDashboard.warehouse.editMaterialLead',
                  null,
                  'This is your center listing — name, SKU, sell price, and stock unit.'
                )}
              </Text>
              <TextInput
                label={t('partnerDashboard.warehouse.materialNameLabel', null, 'Name')}
                value={editName}
                onChangeText={setEditName}
                mode="outlined"
                style={styles.field}
                disabled={saving}
              />
              <TextInput
                label={t('partnerDashboard.warehouse.materialNumberLabel', null, 'Material #')}
                value={editPartNumber}
                onChangeText={setEditPartNumber}
                mode="outlined"
                style={styles.field}
                autoCapitalize="characters"
                disabled={saving}
              />
              <TextInput
                label={t('partnerDashboard.warehouse.shopSkuLabel', null, 'Shop SKU')}
                value={editSku}
                onChangeText={setEditSku}
                mode="outlined"
                style={styles.field}
                autoCapitalize="characters"
                disabled={saving}
              />
              <TextInput
                label={t('partnerDashboard.warehouse.sellPriceLabel', null, 'Sell price')}
                value={editPrice}
                onChangeText={setEditPrice}
                mode="outlined"
                style={styles.field}
                keyboardType="decimal-pad"
                disabled={saving}
              />
              <Text style={styles.unitLabel}>
                {t('partnerDashboard.warehouse.stockUnitLabel', null, 'Stock unit')}
              </Text>
              <View style={styles.unitRow}>
                {units
                  .filter((u) =>
                    PREFERRED_UNIT_CODES.some(
                      (c) => c.toLowerCase() === String(u.code).toLowerCase()
                    )
                  )
                  .map((u) => (
                    <Chip
                      key={u.id}
                      compact
                      selected={Number(editUnitId) === Number(u.id)}
                      onPress={() => setEditUnitId(u.id)}
                      style={styles.unitChip}
                      disabled={saving}
                    >
                      {u.symbol || u.code}
                      {u.code === 'piece' ? ' (pcs)' : ''}
                    </Chip>
                  ))}
              </View>
              {uomDimensionChanged ? (
                <Text style={styles.warnHint}>
                  {t(
                    'partnerDashboard.warehouse.uomChangeHint',
                    null,
                    'Switching ml/L ↔ piece needs a new on-hand qty (e.g. 1 for one 5L tub, not 5000).'
                  )}
                </Text>
              ) : null}
              <TextInput
                label={t('partnerDashboard.warehouse.onHandLabel', null, 'On-hand qty')}
                value={editStockOnHand}
                onChangeText={setEditStockOnHand}
                mode="outlined"
                style={styles.field}
                keyboardType="decimal-pad"
                disabled={saving}
              />
              <View style={styles.modalActions}>
                <Button mode="text" onPress={closeEdit} disabled={saving}>
                  {t('common.cancel', null, 'Cancel')}
                </Button>
                <Button
                  mode="outlined"
                  onPress={() => openMovementsFor(editRow)}
                  disabled={saving}
                >
                  {t('partnerDashboard.warehouse.viewMovements', null, 'Movements')}
                </Button>
                <Button mode="contained" onPress={saveMaterial} loading={saving} disabled={saving}>
                  {t('common.save', null, 'Save')}
                </Button>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  panelRoot: { flex: 1, minHeight: 0 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  viewTabs: { marginHorizontal: 0 },
  filters: { paddingHorizontal: 12, paddingTop: 8 },
  search: { marginBottom: 8, backgroundColor: 'rgba(255,255,255,0.95)' },
  sortRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  sortChip: { backgroundColor: 'rgba(255,255,255,0.9)' },
  list: { padding: 12, paddingBottom: 40 },
  stockCard: { marginBottom: 8, padding: 12 },
  moveCard: { marginBottom: 6, padding: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  body: { flex: 1 },
  title: { fontSize: 15, fontWeight: '600', color: TEXT_DARK },
  meta: { fontSize: 12, color: TEXT_MUTED, marginTop: 2 },
  refLine: { fontSize: 12, color: TEXT_DARK, marginTop: 2, fontWeight: '500' },
  qtyCol: { alignItems: 'flex-end', gap: 4 },
  qty: { fontSize: 16, fontWeight: '700', color: TEXT_DARK },
  qtyLow: { color: '#b45309' },
  badge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  badgeIn: { backgroundColor: '#dcfce7' },
  badgeOut: { backgroundColor: '#fef3c7' },
  badgeText: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.3 },
  badgeTextIn: { color: '#15803d' },
  badgeTextOut: { color: '#b45309' },
  delta: { fontSize: 14, fontWeight: '700' },
  deltaPos: { color: '#15803d' },
  deltaNeg: { color: '#dc2626' },
  moveHeader: { marginBottom: 8 },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.95)',
  },
  sectionHint: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.65)',
    marginTop: 4,
    marginBottom: 4,
  },
  filterBanner: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 8,
    padding: 10,
    marginBottom: 4,
    gap: 8,
  },
  filterTitle: { fontSize: 14, fontWeight: '700', color: '#fff', marginBottom: 4 },
  filterText: { fontSize: 12, color: 'rgba(255,255,255,0.85)', lineHeight: 17 },
  filterActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterOutlined: { borderColor: 'rgba(255,255,255,0.45)' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    maxHeight: '88%',
    zIndex: 1,
  },
  modalTitle: { fontSize: 17, fontWeight: '700', color: TEXT_DARK, marginBottom: 4 },
  modalHint: { fontSize: 12, color: TEXT_MUTED, lineHeight: 17, marginBottom: 10 },
  field: { backgroundColor: '#fff', marginBottom: 8 },
  unitLabel: { fontSize: 13, fontWeight: '600', color: TEXT_DARK, marginBottom: 6 },
  unitRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  unitChip: { backgroundColor: '#f1f5f9' },
  warnHint: {
    fontSize: 12,
    color: '#b45309',
    lineHeight: 17,
    marginBottom: 8,
  },
  modalActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 8,
    marginBottom: 4,
  },
});
