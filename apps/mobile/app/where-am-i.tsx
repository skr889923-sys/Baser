import { guidanceAr, metersAr } from '@baser/navigation';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../src/components/Typography';
import { useRouter } from 'expo-router';
import { useNavigationStore } from '../src/store/useNavigationStore';
import NavigationService from '../src/services/NavigationService';
import VoiceService from '../src/services/VoiceService';
import HapticsService from '../src/services/HapticsService';
import * as Location from 'expo-location';
import { NavigationPoint } from '@baser/types';
import {
  getInterfaceTheme,
  HeroPanel,
  MetricCard,
  PrimaryButton,
  ScreenShell,
  StatusPill,
  surfaceStyle,
} from '../src/components/BlindInterface';

const pointTypes: Record<NavigationPoint['type'], { ar: string; en: string }> = {
  entrance: { ar: 'مدخل', en: 'Entrance' },
  exit: { ar: 'مخرج', en: 'Exit' },
  elevator: { ar: 'مصعد', en: 'Elevator' },
  stairs: { ar: 'سلالم', en: 'Stairs' },
  ramp: { ar: 'منحدر', en: 'Ramp' },
  corridor: { ar: 'ممر', en: 'Corridor' },
  intersection: { ar: 'تقاطع', en: 'Intersection' },
  restroom: { ar: 'دورة مياه', en: 'Restroom' },
  office: { ar: 'مكتب', en: 'Office' },
  hall: { ar: 'قاعة', en: 'Hall' },
  qr_spot: { ar: 'ملصق موقع', en: 'Location tag' },
  hazard: { ar: 'موضع خطر', en: 'Hazard' },
};

function describePoint(point: NavigationPoint, distance: number, language: 'ar' | 'en') {
  const ar = language === 'ar';
  const description = (ar ? point.description_ar : point.description_en)?.trim();
  const name = ar ? point.name_ar : point.name_en;
  return [
    { key: 'where.location_template', text: ar ? 'أقرب معلم مسجّل هو' : 'The nearest recorded landmark is' },
    { key: `point.${point.id}.name`, text: name },
    { text: ar ? `المسافة التقريبية ${metersAr(distance)}.` : `About ${distance} ${distance === 1 ? 'meter' : 'meters'} away.` },
    { key: `point.${point.id}.description`, text: description && description !== name ? description : '' },
  ];
}

export default function WhereAmIScreen() {
  const router = useRouter();
  const { language, isHighContrast } = useNavigationStore();
  const theme = getInterfaceTheme(isHighContrast);

  const [nearestPoint, setNearestPoint] = useState<NavigationPoint | null>(null);
  const [distance, setDistance] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    const locateUser = async () => {
      setLoading(true);
      setError('');
      setNearestPoint(null);
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (!current) return;
        if (status !== 'granted') {
          const text = language === 'ar' ? guidanceAr.locationPermission : 'Location permission is required.';
          setError(text);
          VoiceService.speak(text, language, 'where.location_permission_required');
          return;
        }

        const location = await Location.getCurrentPositionAsync({});
        if (!current) return;
        const coords = location.coords;
        const point = await NavigationService.getNearestPoint(coords.latitude, coords.longitude);

        if (!current) return;
        if (!point || point.latitude == null || point.longitude == null) {
          const text = language === 'ar' ? 'تعذر تحديد أقرب معلم مسجّل.' : 'Could not identify the nearest recorded landmark.';
          setError(text);
          VoiceService.speak(text);
          return;
        }

        setNearestPoint(point);

        const computedDistance = Math.round(NavigationService.getDistance(coords.latitude, coords.longitude, point.latitude, point.longitude));
        setDistance(computedDistance);

        VoiceService.speakParts(describePoint(point, computedDistance, language), language);
      } catch (err) {
        if (!current) return;
        const text = language === 'ar' ? guidanceAr.locationError : 'Failed to retrieve your current location.';
        setError(text);
        VoiceService.speak(text, language, 'where.gps_failed');
      } finally {
        if (current) setLoading(false);
      }
    };

    void locateUser();
    return () => { current = false; };
  }, [language, attempt]);

  const repeatLocation = () => {
    HapticsService.trigger('continue');
    if (nearestPoint) {
      VoiceService.speakParts(describePoint(nearestPoint, distance, language), language);
    }
  };

  if (loading) {
    return (
      <View style={[styles.centerContainer, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.accent} />
        <Text style={[styles.loadingText, { color: theme.textMuted }]}>
          {language === 'ar' ? 'جارٍ تحديد أقرب معلم…' : 'Finding nearest landmark...'}
        </Text>
      </View>
    );
  }

  return (
    <ScreenShell highContrast={isHighContrast}>
      <HeroPanel
        theme={theme}
        eyebrow={language === 'ar' ? 'أقرب معلم مسجّل' : 'Nearest recorded landmark'}
        title={nearestPoint ? (language === 'ar' ? nearestPoint.name_ar : nearestPoint.name_en) : (language === 'ar' ? 'لم يتم تحديد الموقع' : 'Location unavailable')}
        subtitle={
          nearestPoint
            ? (language === 'ar' ? nearestPoint.description_ar : nearestPoint.description_en)
            : error
        }
        code="GPS"
      />

      {nearestPoint ? (
        <>
          <View style={styles.metricsRow}>
            <MetricCard
              theme={theme}
              value={`${distance} ${language === 'ar' ? 'م' : 'm'}`}
              label={language === 'ar' ? 'المسافة التقريبية' : 'Estimated distance'}
            />
            <MetricCard
              theme={theme}
              value={nearestPoint.is_accessible ? (language === 'ar' ? 'نعم' : 'Yes') : (language === 'ar' ? 'لا' : 'No')}
              label={language === 'ar' ? 'مهيّأة للوصول؟' : 'Accessible?'}
              tone={nearestPoint.is_accessible ? 'success' : 'warning'}
            />
          </View>

          <View style={[styles.panel, surfaceStyle(theme)]}>
            <View style={styles.statusRow}>
              <StatusPill theme={theme} text={pointTypes[nearestPoint.type]?.[language] ?? (language === 'ar' ? 'نقطة ملاحية' : 'Navigation point')} />
            </View>
            <Text style={[styles.panelText, { color: theme.textMuted }]}>
              {language === 'ar'
                ? 'يمكنك سماع تفاصيل الموقع مرة أخرى أو مسح ملصق الموقع لتأكيد نقطة البداية.'
                : 'Use repeat audio to hear this location again, or scan your tag to confirm the starting point.'}
            </Text>
          </View>

          <PrimaryButton
            theme={theme}
            title={language === 'ar' ? 'أعِد قراءة تفاصيل الموقع' : 'Repeat location audio'}
            onPress={repeatLocation}
            variant="secondary"
            accessibilityLabel={language === 'ar' ? 'أعِد قراءة تفاصيل الموقع' : 'Repeat current location audio'}
          />

        </>
      ) : (
        <PrimaryButton theme={theme} variant="secondary" title={language === 'ar' ? 'إعادة تحديد الموقع' : 'Find my location again'}
          accessibilityLabel={language === 'ar' ? 'إعادة تحديد الموقع' : 'Find my location again'} onPress={() => setAttempt(value => value + 1)} />
      )}

          <PrimaryButton
            theme={theme}
            title={language === 'ar' ? 'أكّد نقطة البداية بالرمز' : 'Confirm start with a tag'}
            onPress={() => router.push('/qr-scanner')}
            accessibilityLabel={language === 'ar' ? 'امسح ملصق موقعك لبدء مسار' : 'Scan your location tag to start a route'}
          />
      <PrimaryButton
        theme={theme}
        title={language === 'ar' ? 'طلب مساعدة طارئة' : 'Request SOS help'}
        onPress={() => router.push('/emergency')}
        variant="danger"
        accessibilityLabel={language === 'ar' ? 'طلب مساعدة طارئة' : 'Emergency SOS'}
      />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  loadingText: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '800',
    marginTop: 16,
    textAlign: 'center',
  },
  metricsRow: {
    flexDirection: 'row',
    marginHorizontal: -5,
    marginBottom: 14,
  },
  panel: {
    borderWidth: 1.5,
    borderRadius: 24,
    padding: 18,
    marginBottom: 14,
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  panelText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
  },
  errorText: {
    fontSize: 17,
    lineHeight: 25,
    fontWeight: '900',
    textAlign: 'center',
    marginBottom: 18,
  },
});
