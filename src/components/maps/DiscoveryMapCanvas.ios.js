/**
 * iOS discovery map — Apple MapKit (default provider).
 * Do not set PROVIDER_GOOGLE here; iOS Google tiles need a separate Maps SDK key.
 * showsUserLocation = Apple's native blue pulse (reliable after Locate / GPS).
 */
import React, { forwardRef } from 'react';
import MapView from 'react-native-maps';

const DiscoveryMapCanvas = forwardRef(function DiscoveryMapCanvas(
  {
    style,
    initialRegion,
    onMapReady,
    onRegionChangeComplete,
    onPress,
    mapPadding,
    showsUserLocation = false,
    children,
  },
  ref
) {
  return (
    <MapView
      ref={ref}
      style={style}
      initialRegion={initialRegion}
      onMapReady={onMapReady}
      onRegionChangeComplete={onRegionChangeComplete}
      onPress={onPress}
      mapPadding={mapPadding}
      loadingEnabled
      showsUserLocation={Boolean(showsUserLocation)}
      showsMyLocationButton={false}
    >
      {children}
    </MapView>
  );
});

export default DiscoveryMapCanvas;
