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
          const text = language === 'ar' ? 'نحتاج صلاحية الموقع لتحديد مكانك.' : 'Location permission is required.';
          setError(text);
          VoiceService.speak(text);
          return;
        }

        const location = await Location.getCurrentPositionAsync({});
        if (!current) return;
        const coords = location.coords;
        const point = await NavigationService.getNearestPoint(coords.latitude, coords.longitude);

        if (!current) return;
        if (!point || point.latitude == null || point.longitude == null) {
          const text = language === 'ar' ? 'تعذر تحديد أقرب نقطة ملاحية.' : 'Could not identify the nearest navigation point.';
          setError(text);
          VoiceService.speak(text);
          return;
        }

        setNearestPoint(point);

        const computedDistance = Math.round(NavigationService.getDistance(coords.latitude, coords.longitude, point.latitude, point.longitude));
        setDistance(computedDistance);

        const name = language === 'ar' ? point.name_ar : point.name_en;
        const desc = language === 'ar' ? point.description_ar : point.description_en;
        VoiceService.speak(
          language === 'ar'
            ? `أقرب نقطة مسجّلة هي ${name}. ${desc}. على بعد حوالي ${computedDistance} متر.`
            : `The nearest recorded point is ${name}. ${desc}. Approximately ${computedDistance} meters away.`
        );
      } catch (err) {
        if (!current) return;
        const text = language === 'ar' ? 'تعذر جلب موقعك الحالي.' : 'Failed to retrieve your current location.';
        setError(text);
        VoiceService.speak(text);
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
      const name = language === 'ar' ? nearestPoint.name_ar : nearestPoint.name_en;
      VoiceService.speak(language === 'ar' ? `أقرب نقطة مسجّلة هي ${name}` : `The nearest recorded point is ${name}`);
    }
  };

  if (loading) {
    return (
      <View style={[styles.centerContainer, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.accent} />
        <Text style={[styles.loadingText, { color: theme.textMuted }]}>
          {language === 'ar' ? 'جاري تحديد أقرب نقطة...' : 'Finding nearest point...'}
        </Text>
      </View>
    );
  }

  return (
    <ScreenShell highContrast={isHighContrast}>
      <HeroPanel
        theme={theme}
        eyebrow={language === 'ar' ? 'أقرب نقطة مسجّلة' : 'Nearest recorded point'}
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
              value={nearestPoint.is_accessible ? 'OK' : 'STD'}
              label={language === 'ar' ? 'تهيئة الوصول' : 'Access status'}
              tone={nearestPoint.is_accessible ? 'success' : 'warning'}
            />
          </View>

          <View style={[styles.panel, surfaceStyle(theme)]}>
            <View style={styles.statusRow}>
              <StatusPill
                theme={theme}
                tone={nearestPoint.is_accessible ? 'success' : 'warning'}
                text={nearestPoint.is_accessible ? (language === 'ar' ? 'نقطة مهيأة' : 'Accessible point') : (language === 'ar' ? 'نقطة عادية' : 'Standard point')}
              />
              <StatusPill theme={theme} text={nearestPoint.type.toUpperCase()} />
            </View>
            <Text style={[styles.panelText, { color: theme.textMuted }]}>
              {language === 'ar'
                ? 'استخدم زر تكرار الصوت إذا احتجت سماع الموقع مرة أخرى، أو امسح ملصق موقعك لتأكيد نقطة البداية.'
                : 'Use repeat audio to hear this location again, or scan your tag to confirm the starting point.'}
            </Text>
          </View>

          <PrimaryButton
            theme={theme}
            title={language === 'ar' ? 'أعد نطق الموقع' : 'Repeat location audio'}
            onPress={repeatLocation}
            variant="secondary"
            accessibilityLabel={language === 'ar' ? 'كرر قراءة الموقع الحالي صوتياً' : 'Repeat current location audio'}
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
        title={language === 'ar' ? 'طلب مساعدة طوارئ' : 'Request SOS help'}
        onPress={() => router.push('/emergency')}
        variant="danger"
        accessibilityLabel={language === 'ar' ? 'طوارئ عاجلة' : 'Emergency SOS'}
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
