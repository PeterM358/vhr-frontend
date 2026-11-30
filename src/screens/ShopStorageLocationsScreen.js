import React, { useCallback, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Chip, Text, TextInput } from 'react-native-paper';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import ScreenBackground from '../components/ScreenBackground';
import AppCard from '../components/ui/AppCard';
import PartnerAppHeader from '../components/partner/PartnerAppHeader';
import ErpAccessGate from '../components/erp/ErpAccessGate';
import useShopErpContext from '../hooks/useShopErpContext';
import { usePartnerDashboardBack } from '../navigation/appNavBarBack';
import {
  createStorageLocation,
  listStorageLocations,
  listWarehouses,
  setDefaultWarehouse,
  storageLocationLabelUrl,
} from '../api/erp';
import { shopHasPermission } from '../utils/shopErpAccess';
import { useTranslation } from '../i18n';
import { PRIMARY, TEXT_MUTED } from '../constants/colors';

export default function ShopStorageLocationsScreen({ embedded = false } = {}) {
  const navigation = useNavigation();
  const onBack = usePartnerDashboardBack(navigation);
  const { t } = useTranslation();
  const { loading, shopProfile, membership, shopId, error } = useShopErpContext();
  const [warehouses, setWarehouses] = useState([]);
  const [warehouseId, setWarehouseId] = useState('');
  const [locations, setLocations] = useState([]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [loadError, setLoadError] = useState('');
  const [settingDefault, setSettingDefault] = useState(false);

  const canManage = shopHasPermission(membership, 'manage_storage_locations');

  const load = useCallback(async () => {
    if (!shopId) return;
    setLoadError('');
    try {
      const token = await AsyncStorage.getItem('@access_token');
      const whs = await listWarehouses(token);
      setWarehouses(whs || []);
      const wh = (whs || []).find((row) => row.is_default) || whs?.[0];
      const whId = warehouseId || String(wh?.id || '');
      if (!warehouseId && whId) setWarehouseId(whId);
      if (whId) {
        const locs = await listStorageLocations(token, whId);
        setLocations(locs);
      }
    } catch (e) {
      setLoadError(e.message || t('erp.common.error'));
    }
  }, [shopId, warehouseId, t]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const addLocation = async () => {
    try {
      const token = await AsyncStorage.getItem('@access_token');
      await createStorageLocation(token, {
        warehouse_id: Number(warehouseId),
        code,
        name: name || code,
      });
      setCode('');
      setName('');
      load();
    } catch (e) {
      setLoadError(e.message || t('erp.common.error'));
    }
  };

  const makeDefault = async (id) => {
    if (!canManage || settingDefault) return;
    setSettingDefault(true);
    setLoadError('');
    try {
      const token = await AsyncStorage.getItem('@access_token');
      await setDefaultWarehouse(token, id);
      setWarehouseId(String(id));
      await load();
    } catch (e) {
      setLoadError(e.message || t('erp.common.error'));
    } finally {
      setSettingDefault(false);
    }
  };

  const printLabel = async (locationId) => {
    const token = await AsyncStorage.getItem('@access_token');
    const url = storageLocationLabelUrl(locationId);
    if (Platform.OS === 'web') {
      window.open(url, '_blank');
      return;
    }
    await Linking.openURL(url);
  };

  const body = (
    <ScrollView contentContainerStyle={styles.content}>
      {loading ? <ActivityIndicator /> : null}
      {loadError ? <Text style={styles.error}>{loadError}</Text> : null}

      <AppCard>
        <Text variant="titleMedium">{t('erp.procurement.warehouses')}</Text>
        <Text style={styles.hint}>{t('erp.procurement.defaultWarehouseHint')}</Text>
        {(warehouses || []).map((wh) => (
          <View key={wh.id} style={styles.warehouseRow}>
            <View style={styles.warehouseBody}>
              <Text style={styles.warehouseName}>{wh.name || wh.code}</Text>
              <Text style={styles.warehouseCode}>{wh.code}</Text>
            </View>
            {wh.is_default ? (
              <Chip compact style={styles.defaultChip} textStyle={styles.defaultChipText}>
                {t('erp.procurement.defaultWarehouse')}
              </Chip>
            ) : canManage ? (
              <Button
                mode="outlined"
                compact
                loading={settingDefault}
                disabled={settingDefault}
                onPress={() => makeDefault(wh.id)}
              >
                {t('erp.procurement.setDefaultWarehouse')}
              </Button>
            ) : null}
          </View>
        ))}
        {!warehouses.length ? <Text style={styles.hint}>{t('erp.common.empty')}</Text> : null}
      </AppCard>

      {canManage ? (
        <AppCard>
          <TextInput label={t('erp.procurement.locationCode')} value={code} onChangeText={setCode} />
          <TextInput label={t('erp.procurement.locationName')} value={name} onChangeText={setName} />
          <Button mode="contained" style={styles.bigButton} onPress={addLocation}>
            {t('erp.procurement.addLocation')}
          </Button>
        </AppCard>
      ) : null}
      {!locations.length ? <Text>{t('erp.common.empty')}</Text> : null}
      {locations.map((row) => (
        <AppCard key={row.id}>
          <Text variant="titleMedium">{row.full_code}</Text>
          <Text>
            {row.name} · {row.level}
          </Text>
          <Button mode="outlined" style={styles.bigButton} onPress={() => printLabel(row.id)}>
            {t('erp.procurement.printLabel')}
          </Button>
        </AppCard>
      ))}
    </ScrollView>
  );

  if (embedded) {
    return (
      <ErpAccessGate
        routeName="ShopStorageLocations"
        shopProfile={shopProfile}
        membership={membership}
        loading={loading}
        error={error}
        onBack={onBack}
        title={t('erp.procurement.storageLocations')}
        embedded
      >
        {body}
      </ErpAccessGate>
    );
  }

  return (
    <ErpAccessGate
      routeName="ShopStorageLocations"
      shopProfile={shopProfile}
      membership={membership}
      loading={loading}
      error={error}
      onBack={onBack}
      title={t('erp.procurement.storageLocations')}
    >
      <ScreenBackground>
        <PartnerAppHeader title={t('erp.procurement.storageLocations')} mode="nested" onBack={onBack} />
        {body}
      </ScreenBackground>
    </ErpAccessGate>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  bigButton: { minHeight: 52, justifyContent: 'center', marginTop: 8 },
  error: { color: '#b00020' },
  hint: { fontSize: 13, color: TEXT_MUTED, lineHeight: 18, marginTop: 4, marginBottom: 8 },
  warehouseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(15,23,42,0.12)',
  },
  warehouseBody: { flex: 1, gap: 2 },
  warehouseName: { fontSize: 15, fontWeight: '600', color: '#0f172a' },
  warehouseCode: { fontSize: 12, color: TEXT_MUTED },
  defaultChip: { backgroundColor: 'rgba(37,99,235,0.12)' },
  defaultChipText: { color: PRIMARY, fontSize: 12, fontWeight: '600' },
});
