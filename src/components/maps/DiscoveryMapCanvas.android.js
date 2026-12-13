/**
 * Android discovery map — Google Maps (default Android provider).
 * System pins + hierarchical cluster bubbles; keep paint budget in
 * discoveryMapPlatform.js (do not share iOS MapKit caps/cull).
 * showsUserLocation = Google’s blue pulse after Locate / GPS grant.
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
