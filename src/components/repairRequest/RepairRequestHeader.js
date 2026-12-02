import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Text, Button } from 'react-native-paper';
import FloatingCard from '../ui/FloatingCard';
import { COLORS } from '../../constants/colors';
import { formatShopDisplayName } from '../../utils/shopDisplayName';
import { useTranslation } from '../../i18n';

export default function RepairRequestHeader({
  serviceCenter,
  selectedVehicle,
  onChangeVehicle,
  onChangeServiceCenter,
  onChooseOnMap,
  showVehiclePicker,
  isEditMode,
}) {
  const { t } = useTranslation();
  const centerName = serviceCenter?.name
    ? formatShopDisplayName(serviceCenter.name)
    : null;

  const vehicleLine = selectedVehicle
    ? [
        selectedVehicle.license_plate,
        [selectedVehicle.make_name, selectedVehicle.model_name].filter(Boolean).join(' '),
      ]
        .filter(Boolean)
        .join(' ')
    : null;

  return (
    <FloatingCard>
      {centerName ? (
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>{t('requestService.requestingFrom')}</Text>
          <Text style={styles.summaryValue}>{centerName}</Text>
          {onChangeServiceCenter ? (
            <Button mode="text" compact onPress={onChangeServiceCenter} style={styles.changeBtn}>
              {t('requestService.change')}
            </Button>
          ) : null}
          {onChooseOnMap ? (
            <Button mode="text" compact onPress={onChooseOnMap} icon="map-marker-radius">
              {t('requestService.chooseOnMap', null, 'Choose on map')}
            </Button>
          ) : null}
        </View>
      ) : onChooseOnMap ? (
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>
            {t('requestService.pickCenter', null, 'Service center')}
          </Text>
          <Button mode="outlined" compact onPress={onChooseOnMap} icon="map-marker-radius">
            {t('requestService.chooseOnMap', null, 'Choose on map')}
          </Button>
        </View>
      ) : null}

      {vehicleLine ? (
        <View style={[styles.summaryRow, centerName && styles.summaryRowSpaced]}>
          <Text style={styles.summaryLabel}>{t('vehicles.vehicle')}:</Text>
          <Text style={styles.summaryValue}>{vehicleLine}</Text>
          {!isEditMode && onChangeVehicle ? (
            <Button mode="text" compact onPress={onChangeVehicle} style={styles.changeBtn}>
              {showVehiclePicker ? t('requestService.hideList') : t('requestService.changeVehicle')}
            </Button>
          ) : null}
        </View>
      ) : null}
    </FloatingCard>
  );
}

const styles = StyleSheet.create({
  summaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  summaryRowSpaced: {
    marginTop: 10,
  },
  summaryLabel: {
    fontSize: 14,
    color: COLORS.TEXT_MUTED,
    fontWeight: '600',
  },
  summaryValue: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.TEXT_DARK,
    flexShrink: 1,
  },
  changeBtn: {
    marginLeft: 'auto',
  },
});
