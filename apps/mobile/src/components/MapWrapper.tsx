import { fieldReadOnly } from '../lib/field-mode';
import { Platform, View } from 'react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import MapView, { Marker, Polyline } from 'react-native-maps';
import type { Position } from '@baser/navigation';
import type { LocationObject } from 'expo-location';
import type { NavigationPoint } from '@baser/types';
import { useNavigationStore } from '../store/useNavigationStore';
import { AppText } from './Typography';

type Props = { location: LocationObject | null; destination: NavigationPoint; segments?: Position[][] };

export default function MapWrapper({ location, destination, segments }: Props) {
  const ar = useNavigationStore(state => state.language === 'ar');
  const map = useRef<MapView>(null);
  const [ready, setReady] = useState(false);
  const lines = useMemo(() => (segments ?? []).map(line => line.map(([longitude, latitude]) => ({ latitude, longitude }))), [segments]);
  useEffect(() => {
    if (ready && lines.length) map.current?.fitToCoordinates(lines.flat(), {
      edgePadding: { top: 36, bottom: 36, left: 30, right: 30 }, animated: false,
    });
  }, [ready, lines]);
  const { latitude, longitude } = destination;
  const target = latitude != null && Number.isFinite(latitude) && Math.abs(latitude) <= 90
    && longitude != null && Number.isFinite(longitude) && Math.abs(longitude) <= 180 ? { latitude, longitude } : null;
  // This Android build has no Google Maps key. Avoid mounting the native map.
  if (fieldReadOnly && Platform.OS === 'android') {
    return <View style={{ flex: 1, justifyContent: 'center', padding: 18, backgroundColor: '#102729' }}>
      <AppText style={{ color: '#fff', textAlign: 'center', fontWeight: '700', fontSize: 20 }}>
        {ar ? destination.name_ar : destination.name_en}
      </AppText>
      <AppText style={{ color: '#d6efeb', textAlign: 'center', fontSize: 16, marginVertical: 8 }}>
        {ar ? 'الخريطة المرئية غير متاحة في نسخة الاختبار. تابع التعليمات الصوتية والنصية.' :
          'Map unavailable in this test build. Follow the spoken and written instructions.'}
      </AppText>
      {target && <AppText style={{ color: '#fff', textAlign: 'center', writingDirection: 'ltr' }}>
        {target.latitude.toFixed(5)}, {target.longitude.toFixed(5)}
      </AppText>}
    </View>;
  }
  const center = lines[0]?.[0] ?? location?.coords ?? target;
  if (!center) return <AppText style={{ color: '#fff', padding: 16 }}>{ar ? 'إحداثيات الخريطة غير متاحة.' : 'Map coordinates unavailable.'}</AppText>;
  return <MapView ref={map} onMapReady={() => setReady(true)} style={{ width: '100%', height: '100%' }}
    initialRegion={{ latitude: center.latitude, longitude: center.longitude, latitudeDelta: 0.005, longitudeDelta: 0.005 }}
    showsUserLocation={!!location} showsMyLocationButton={!!location}>
    {lines.map((line, i) => <Polyline key={i} coordinates={line} strokeWidth={5} strokeColor="#0b766c" />)}
    {lines[0] && <Marker coordinate={lines[0][0]} title={ar ? 'بداية الممر' : 'Walkway start'} pinColor="#11675f" />}
    {target && <Marker coordinate={target} title={ar ? destination.name_ar : destination.name_en} />}
  </MapView>;
}
