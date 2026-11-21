import React from 'react';
import { View } from 'react-native';
import type { NavigationPoint } from '@baser/types';
import { AppText } from './Typography';
import { getInterfaceTheme } from './BlindInterface';
import { useNavigationStore } from '../store/useNavigationStore';

export default function MapWrapper({ destination }: { destination: NavigationPoint }) {
  const { language, isHighContrast } = useNavigationStore();
  const theme = getInterfaceTheme(isHighContrast);
  const { latitude, longitude } = destination;
  const hasCoordinates = latitude != null && longitude != null && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  return <View style={{ padding: 16, backgroundColor: theme.backgroundRaised }}>
    <AppText style={{ color: theme.text, textAlign: 'center' }}>{hasCoordinates
      ? (language === 'ar' ? 'إحداثيات الوجهة' : 'Destination coordinates')
      : (language === 'ar' ? 'إحداثيات الوجهة غير متاحة.' : 'Destination coordinates unavailable.')}</AppText>
    {hasCoordinates && <AppText style={{ color: theme.textMuted, textAlign: 'center', writingDirection: 'ltr' }}>
      {latitude.toFixed(5)}, {longitude.toFixed(5)}
    </AppText>}
  </View>;
}
