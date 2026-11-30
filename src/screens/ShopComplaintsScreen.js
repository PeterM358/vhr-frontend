import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { ActivityIndicator, Button, Text, TextInput } from 'react-native-paper';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import ScreenBackground from '../components/ScreenBackground';
import AppCard from '../components/ui/AppCard';
import EmptyStateCard from '../components/ui/EmptyStateCard';
import PartnerAppHeader from '../components/partner/PartnerAppHeader';
import ErpAccessGate from '../components/erp/ErpAccessGate';
import useShopErpContext from '../hooks/useShopErpContext';
import { usePartnerDashboardBack } from '../navigation/appNavBarBack';
import { listShopComplaints, updateShopComplaint } from '../api/erp';
import { complaintStatusLabelKey } from '../utils/shopErpAccess';
import { useTranslation } from '../i18n';
import { COLORS } from '../constants/colors';

export default function ShopComplaintsScreen() {
  const navigation = useNavigation();
  const onBack = usePartnerDashboardBack(navigation);
  const { t } = useTranslation();
  const { loading, shopProfile, membership, shopId, error } = useShopErpContext();
  const [rows, setRows] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [notes, setNotes] = useState({});

  const load = useCallback(async () => {
    if (!shopId) return;
    setLoadError('');
    try {
      const token = await AsyncStorage.getItem('@access_token');
      const data = await listShopComplaints(token, shopId);
      setRows(Array.isArray(data) ? data : data.results || []);
    } catch (e) {
      setRows([]);
      setLoadError(e.message || t('erp.common.error'));
    }
  }, [shopId, t]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const resolve = async (complaintId) => {
    const token = await AsyncStorage.getItem('@access_token');
    await updateShopComplaint(token, shopId, complaintId, {
      status: 'resolved',
      resolution_notes: notes[complaintId] || t('erp.complaints.markResolved'),
    });
    load();
  };

  return (
    <ErpAccessGate
      routeName="ShopComplaints"
      shopProfile={shopProfile}
      membership={membership}
      loading={loading}
      error={error}
      onBack={onBack}
      title={t('erp.complaints.title')}
    >
      <ScreenBackground>
        <PartnerAppHeader
          title={t('erp.complaints.title')}
          mode="nested"
          onBack={onBack}
        />
        <ScrollView contentContainerStyle={styles.content}>
          {loading ? <ActivityIndicator color={COLORS.PRIMARY} /> : null}
          {loadError ? <Text style={styles.error}>{loadError}</Text> : null}
          {!loading && !rows.length && !loadError ? (
            <EmptyStateCard
              icon="message-alert-outline"
              title={t('erp.complaints.emptyTitle')}
              subtitle={t('erp.complaints.emptySubtitle')}
            />
          ) : null}
          {rows.map((row) => (
            <AppCard key={row.id}>
              <Text variant="titleMedium" style={styles.cardTitle}>
                {row.subject || t('erp.complaints.untitled')}
              </Text>
              {row.description ? <Text style={styles.cardBody}>{row.description}</Text> : null}
              <Text style={styles.cardMeta}>
                {t('erp.documentImports.status')}: {t(complaintStatusLabelKey(row.status))}
              </Text>
              {row.status !== 'resolved' ? (
                <>
                  <TextInput
                    label={t('erp.complaints.resolutionNotes')}
                    value={notes[row.id] || ''}
                    onChangeText={(value) => setNotes((prev) => ({ ...prev, [row.id]: value }))}
                    style={styles.notesInput}
                  />
                  <Button mode="outlined" onPress={() => resolve(row.id)}>
                    {t('erp.complaints.markResolved')}
                  </Button>
                </>
              ) : null}
            </AppCard>
          ))}
        </ScrollView>
      </ScreenBackground>
    </ErpAccessGate>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  error: { color: '#b00020', fontSize: 14, fontWeight: '600' },
  cardTitle: { color: COLORS.TEXT_DARK, fontWeight: '700' },
  cardBody: { color: COLORS.TEXT_DARK, marginTop: 4, lineHeight: 20 },
  cardMeta: { color: COLORS.TEXT_MUTED, marginTop: 8, marginBottom: 8 },
  notesInput: { marginBottom: 8, backgroundColor: '#fff' },
});
