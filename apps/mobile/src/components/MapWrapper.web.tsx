import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import type { Position } from '@baser/navigation';
import type { NavigationPoint } from '@baser/types';
import type { Map as LeafletMap } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { AppText } from './Typography';
import { getInterfaceTheme } from './BlindInterface';
import { useNavigationStore } from '../store/useNavigationStore';

type Props = { destination: NavigationPoint; segments?: Position[][] };

export default function MapWrapper({ destination, segments }: Props) {
  const { language, isHighContrast } = useNavigationStore();
  const theme = getInterfaceTheme(isHighContrast);
  const container = useRef<HTMLDivElement>(null);
  const [failedSegments, setFailedSegments] = useState<Position[][] | null>(null);
  const ar = language === 'ar';
  const { latitude, longitude } = destination;
  const hasCoordinates = latitude != null && longitude != null && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  useEffect(() => {
    if (!segments?.length || !container.current) return;
    const element = container.current;
    let map: LeafletMap | undefined;
    let observer: ResizeObserver | undefined;
    let cancelled = false;
    // Expo also renders this component on the server, where Leaflet has no DOM.
    import('leaflet').then(L => {
      if (cancelled) return;
      map = L.map(element, { scrollWheelZoom: false });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxNativeZoom: 19, maxZoom: 21,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);
      const lines = segments.map(line => line.map(([lng, lat]): [number, number] => [lat, lng]));
      const path = L.polyline(lines, { color: '#0b766c', weight: 5, smoothFactor: 0 }).addTo(map);
      const lastLine = lines[lines.length - 1];
      for (const [index, point] of [lines[0][0], lastLine[lastLine.length - 1]].entries()) {
        L.circleMarker(point, { color: 'white', weight: 2, radius: 6, fillColor: index === 0 ? '#11675f' : '#b45309', fillOpacity: 1 }).addTo(map);
      }
      map.fitBounds(path.getBounds(), { padding: [24, 24], maxZoom: 19 });
      observer = new ResizeObserver(() => map?.invalidateSize());
      observer.observe(element);
    }).catch(() => { if (!cancelled) setFailedSegments(segments); });
    return () => { cancelled = true; observer?.disconnect(); map?.remove(); };
  }, [segments]);

  if (segments?.length && segments !== failedSegments) return <div ref={container} role="region"
    aria-label={ar ? 'خريطة ممر المشي إلى ' + destination.name_ar : 'Walking route to ' + destination.name_en}
    style={{ height: 240, width: '100%', isolation: 'isolate' }} />;
  return <View style={{ padding: 16, backgroundColor: theme.backgroundRaised }}>
    <AppText style={{ color: theme.text, textAlign: 'center' }}>{hasCoordinates
      ? (ar ? 'إحداثيات الوجهة' : 'Destination coordinates')
      : (ar ? 'إحداثيات الوجهة غير متاحة.' : 'Destination coordinates unavailable.')}</AppText>
    {hasCoordinates && <AppText style={{ color: theme.textMuted, textAlign: 'center', writingDirection: 'ltr' }}>
      {latitude.toFixed(5)}, {longitude.toFixed(5)}
    </AppText>}
  </View>;
}
