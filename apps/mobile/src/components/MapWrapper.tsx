import React from 'react';
import MapView, { Marker } from 'react-native-maps';
import type { LocationObject } from 'expo-location';
import type { NavigationPoint } from '@baser/types';
import { useNavigationStore } from '../store/useNavigationStore';
import { AppText } from './Typography';

type Props = { location: LocationObject | null; destination: NavigationPoint };

export default function MapWrapper({ location, destination }: Props) {
  const ar = useNavigationStore(state => state.language === 'ar');
  const { latitude, longitude } = destination;
  const target = latitude != null && Number.isFinite(latitude) && Math.abs(latitude) <= 90
    && longitude != null && Number.isFinite(longitude) && Math.abs(longitude) <= 180 ? { latitude, longitude } : null;
  const center = location?.coords ?? target;
  if (!center) return <AppText style={{ color: '#fff', padding: 16 }}>{ar ? 'إحداثيات الخريطة غير متاحة.' : 'Map coordinates unavailable.'}</AppText>;
  return <MapView style={{ width: '100%', height: '100%' }}
    initialRegion={{ latitude: center.latitude, longitude: center.longitude, latitudeDelta: 0.005, longitudeDelta: 0.005 }}
    showsUserLocation={!!location} showsMyLocationButton={!!location}>
    {target && <Marker coordinate={target} title={ar ? destination.name_ar : destination.name_en} />}
  </MapView>;
}
