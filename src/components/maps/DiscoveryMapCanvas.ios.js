/**
 * iOS discovery map — Apple MapKit (default provider).
 * Do not set PROVIDER_GOOGLE here; iOS Google tiles need a separate Maps SDK key.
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
      showsUserLocation={false}
      showsMyLocationButton={false}
    >
      {children}
    </MapView>
  );
});

export default DiscoveryMapCanvas;
