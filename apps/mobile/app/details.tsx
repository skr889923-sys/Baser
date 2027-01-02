import GpsWalk from '../src/components/GpsWalk';
import { campusWeb } from '../src/lib/field-mode';
import { guidanceAr, metersAr, isWaypoint } from '@baser/navigation';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import { AppText as Text } from '../src/components/Typography';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useNavigationStore } from '../src/store/useNavigationStore';
import SupabaseService from '../src/services/SupabaseService';
import NavigationService from '../src/services/NavigationService';
import { NavigationPoint, Route, RouteStep } from '@baser/types';
import VoiceService from '../src/services/VoiceService';
import {
  getInterfaceTheme,
  HeroPanel,
  MetricCard,
  PrimaryButton,
  ScreenShell,
  StatusPill,
  surfaceStyle,
} from '../src/components/BlindInterface';

export default function DetailsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const pointId = params.pointId as string;
  const startPointId = params.startPointId as string | undefined;

  const { language, routeTypePreference, setRoutePreference, startNavigation, isHighContrast } = useNavigationStore();
  const theme = getInterfaceTheme(isHighContrast);
  const [point, setPoint] = useState<NavigationPoint | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [steps, setSteps] = useState<RouteStep[]>([]);
  const [loading, setLoading] = useState(true);

  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const requestVersion = useRef(0);

  useEffect(() => {
    const version = ++requestVersion.current;
    let cancelled = false;
    const current = () => !cancelled && requestVersion.current === version;
    setRoute(null);
    setSteps([]);
    setPoint(null);
    setError('');
    const unavailable = (message: string, key?: string) => { setError(message); void VoiceService.speak(message, language, key); };
    const loadRouteData = async () => {
      setLoading(true);
      try {
        const points = await SupabaseService.getNavigationPoints();
        if (!current()) return;
        const dest = points.find(p => p.id === pointId && !isWaypoint(p));
        setPoint(dest ?? null);
        if (!dest) return unavailable(language === 'ar' ? 'الوجهة غير متاحة.' : 'Destination unavailable.');
        if (campusWeb) {
          void VoiceService.speak(language === 'ar' ? dest.name_ar : dest.name_en, language);
          return;
        }
        if (startPointId === dest.id) return unavailable(language === 'ar' ? 'أنت عند الوجهة التي اخترتها.' : 'You are already at the selected destination.');
        if (!startPointId || !points.some(p => p.id === startPointId)) {
          return unavailable(language === 'ar' ? guidanceAr.needStart : 'Scan a QR tag at your position to confirm the start for this destination.', 'destination.need_start_point');
        }
        const plan = await NavigationService.findGuidance(startPointId, dest.id, routeTypePreference, points);
        if (!current()) return;
        if (!plan) return unavailable(language === 'ar' ? guidanceAr.noRoute : 'No available route with complete guidance meets your needs.', 'destination.no_route');
        const bestRoute = plan.route;
        setRoute(bestRoute);
        setSteps(plan.steps);
        if (language === 'ar') {
          void VoiceService.speakParts([
            { key: `point.${dest.id}.name`, text: dest.name_ar },
            { text: `المسافة ${metersAr(bestRoute.distance_meters)}. اضغط على «ابدأ الإرشاد الصوتي» للمتابعة.` },
          ], language);
        } else void VoiceService.speak(`The distance to ${dest.name_en} is ${bestRoute.distance_meters} ${bestRoute.distance_meters === 1 ? 'meter' : 'meters'}. Select Start voice guidance to continue.`, language);
      } catch {
        if (current()) unavailable(language === 'ar' ? 'تعذر تحميل بيانات المسار. تحقق من الاتصال ثم أعد المحاولة.' : 'Could not load route data. Check your connection and try again.');
      } finally {
        if (current()) setLoading(false);
      }
    };
    loadRouteData();
    return () => { cancelled = true; requestVersion.current++; };
  }, [pointId, startPointId, routeTypePreference, language, attempt]);

  if (campusWeb && !loading) {
    if (point) return <GpsWalk key={point.id} point={point} />;
    const back = language === 'ar' ? 'العودة إلى البحث' : 'Back to search';
    return <ScreenShell highContrast={isHighContrast}>
      <HeroPanel theme={theme} title={error} eyebrow={language === 'ar' ? 'المشي بالصوت' : 'Voice walk'}
        subtitle={language === 'ar' ? 'عد إلى البحث لاختيار وجهة متاحة.' : 'Return to search for an available destination.'} />
      <PrimaryButton theme={theme} title={back} accessibilityLabel={back}
        onPress={() => router.canGoBack() ? router.back() : router.replace('/destination')} />
    </ScreenShell>;
  }

  const handleStartNav = async () => {
    if (!route || !point || !steps.length) return;
    const version = requestVersion.current;
    setLoading(true);
    try {
      // Recheck availability immediately before starting; a route may have closed since preview.
      const points = await SupabaseService.getNavigationPoints();
      const freshPoint = points.find(candidate => candidate.id === point.id && !isWaypoint(candidate));
      const fresh = (await SupabaseService.getRoutes(route.start_point_id, point.id)).find(candidate => candidate.id === route.id);
      const freshSteps = fresh ? await SupabaseService.getRouteSteps(fresh.id) : [];
      if (version !== requestVersion.current) return;
      const ids = new Set(points.map(candidate => candidate.id));
      if (!fresh || !freshPoint || !freshSteps.every(step => ids.has(step.from_point_id) && ids.has(step.to_point_id)) || !startNavigation(fresh, freshSteps, freshPoint)) {
        setRoute(null);
        const message = language === 'ar' ? 'تغيرت حالة المسار أو لم يعد مناسبًا. أعد اختيار الوجهة.' : 'The route changed or is no longer suitable. Select your destination again.';
        setError(message);
        VoiceService.speak(message);
        return;
      }
      router.push('/navigation');
    } catch {
      if (version !== requestVersion.current) return;
      setRoute(null);
      const message = language === 'ar' ? 'تعذر تأكيد إتاحة المسار. تحقق من الاتصال ثم أعد المحاولة.' : 'Could not confirm route availability. Check your connection and retry.';
      setError(message);
      VoiceService.speak(message);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.centerContainer, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.accent} />
        <Text style={[styles.loadingText, { color: theme.text }]}>
          {language === 'ar' ? 'جارٍ حساب أفضل مسار…' : 'Calculating optimal path...'}
        </Text>
      </View>
    );
  }

  if (!point || !route) {
    return (
      <View style={[styles.centerContainer, { backgroundColor: theme.background }]}>
        <Text style={[styles.errorText, { color: theme.danger }]}>
          {error || (language === 'ar' ? 'لا يوجد مسار جاهز لهذه الوجهة حاليًا.' : 'No ready route is available for this destination.')}
        </Text>
        <PrimaryButton theme={theme} title={language === 'ar' ? 'تحديد البداية عبر QR' : 'Set start with QR'}
          accessibilityLabel={language === 'ar' ? 'مسح رمز الموقع' : 'Scan location tag'} onPress={() => router.replace({ pathname: '/qr-scanner', params: point ? { destinationId: point.id } : {} })} />
        <PrimaryButton theme={theme} variant="secondary" title={language === 'ar' ? 'إعادة المحاولة' : 'Try again'}
          accessibilityLabel={language === 'ar' ? 'إعادة تحميل المسار' : 'Reload route'} onPress={() => setAttempt(value => value + 1)} />
        <PrimaryButton theme={theme} title={language === 'ar' ? 'الوجهات' : 'Destinations'}
          accessibilityLabel={language === 'ar' ? 'العودة إلى الوجهات' : 'Back to destinations'} onPress={() => router.replace({ pathname: '/destination', params: startPointId ? { startPointId } : {} })} />
      </View>
    );
  }

  const hasCaution = route.has_stairs || !route.visually_impaired_friendly;

  return (
    <ScreenShell highContrast={isHighContrast}>
      <HeroPanel
        theme={theme}
        eyebrow={language === 'ar' ? 'تأكيد المسار' : 'Route confirmation'}
        title={language === 'ar' ? point.name_ar : point.name_en}
        subtitle={language === 'ar' ? point.description_ar : point.description_en}
        code="PATH"
      />

      <View style={styles.metricsRow}>
        <MetricCard
          theme={theme}
          value={`${route.estimated_minutes} ${language === 'ar' ? 'د' : 'min'}`}
          label={language === 'ar' ? 'المدة المتوقعة' : 'Duration'}
        />
        <MetricCard
          theme={theme}
          value={`${route.distance_meters} ${language === 'ar' ? 'م' : 'm'}`}
          label={language === 'ar' ? 'المسافة' : 'Distance'}
        />
      </View>

      <PrimaryButton theme={theme} variant="secondary"
        title={language === 'ar' ? 'استمع إلى ملخص المسار' : 'Listen to route summary'}
        accessibilityLabel={language === 'ar' ? 'استمع إلى ملخص المسار' : 'Listen to route summary'}
        onPress={() => VoiceService.announceRouteSummary(
          (language === 'ar' ? route.name_ar : route.name_en) || (language === 'ar' ? point.name_ar : point.name_en),
          route.distance_meters, route.estimated_minutes, language === 'ar', route.id,
        )} />

      <View style={styles.statusRow}>
        <StatusPill
          theme={theme}
          tone={route.visually_impaired_friendly ? 'success' : 'warning'}
          text={route.visually_impaired_friendly ? (language === 'ar' ? 'مناسب للمكفوفين' : 'Blind-friendly') : (language === 'ar' ? 'يتطلّب الحذر' : 'Needs caution')}
        />
        <StatusPill
          theme={theme}
          tone={route.has_stairs ? 'warning' : 'success'}
          text={route.has_stairs ? (language === 'ar' ? 'به سلالم' : 'Has stairs') : (language === 'ar' ? 'بدون سلالم' : 'No stairs')}
        />
        <StatusPill
          theme={theme}
          tone={route.wheelchair_accessible ? 'success' : 'normal'}
          text={route.wheelchair_accessible ? (language === 'ar' ? 'مهيّأ للكراسي المتحركة' : 'Wheelchair ready') : (language === 'ar' ? 'غير مهيّأ للكراسي المتحركة' : 'Not wheelchair accessible')}
        />
      </View>

      <View style={[styles.panel, surfaceStyle(theme)]}>
        <Text style={[styles.panelTitle, { color: theme.text }]}>
          {language === 'ar' ? 'خصائص السلامة' : 'Safety profile'}
        </Text>
        <Text style={[styles.panelText, { color: theme.textMuted }]}>
          {route.visually_impaired_friendly
            ? (language === 'ar' ? 'هذا المسار مهيّأ للتنقّل باستخدام الإرشاد الصوتي.' : 'This route is preferred for voice guidance and indoor step navigation.')
            : (language === 'ar' ? 'المسار متاح، لكن يفضل طلب مساعدة إذا كنت غير معتاد على الموقع.' : 'The route is available, but assistance is recommended if the area is unfamiliar.')}
        </Text>
        {hasCaution ? (
          <Text style={[styles.warningText, { color: theme.warning }]}>
            {language === 'ar' ? 'تنبيه: استمع للتعليمات كاملة قبل الحركة.' : 'Caution: listen to each instruction fully before moving.'}
          </Text>
        ) : null}
      </View>

      <Text style={[styles.sectionTitle, { color: theme.text }]}>
        {language === 'ar' ? 'نوع المسار' : 'Route preference'}
      </Text>

      <View style={styles.preferenceRow}>
        <TouchableOpacity
          style={[
            styles.preferenceButton,
            {
              backgroundColor: routeTypePreference === 'safe_accessible' ? theme.accentDark : theme.surface,
              borderColor: routeTypePreference === 'safe_accessible' ? theme.accent : theme.borderSoft,
            },
          ]}
          onPress={() => setRoutePreference('safe_accessible')}
          accessible={true}
          accessibilityLabel={language === 'ar' ? 'تفضيل المسار المهيّأ' : 'Prefer accessible route'}
          accessibilityState={{ selected: routeTypePreference === 'safe_accessible' }}
        >
          <Text style={[styles.preferenceText, { color: theme.text }]}>{language === 'ar' ? 'مسار مهيّأ' : 'Accessible'}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.preferenceButton,
            {
              backgroundColor: routeTypePreference === 'fastest' ? theme.accentDark : theme.surface,
              borderColor: routeTypePreference === 'fastest' ? theme.accent : theme.borderSoft,
            },
          ]}
          onPress={() => setRoutePreference('fastest')}
          accessible={true}
          accessibilityLabel={language === 'ar' ? 'تفضيل أقصر مسار' : 'Prefer shortest route'}
          accessibilityState={{ selected: routeTypePreference === 'fastest' }}
        >
          <Text style={[styles.preferenceText, { color: theme.text }]}>{language === 'ar' ? 'أقصر مسار' : 'Shortest'}</Text>
        </TouchableOpacity>
      </View>

      <PrimaryButton
        theme={theme}
        title={language === 'ar' ? 'ابدأ الإرشاد الصوتي' : 'Start voice guidance'}
        onPress={handleStartNav}
        accessibilityLabel={language === 'ar' ? 'ابدأ الإرشاد الصوتي' : 'Start voice navigation now'}
        accessibilityHint={language === 'ar' ? 'اضغط مرتين لبدء التوجيه خطوة بخطوة بالصوت والاهتزاز' : 'Double tap to begin turn-by-turn speech and haptics'}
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
    fontSize: 18,
    fontWeight: '800',
    marginTop: 16,
  },
  errorText: {
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 26,
  },
  metricsRow: {
    flexDirection: 'row',
    marginHorizontal: -5,
    marginBottom: 14,
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  panel: {
    borderWidth: 1.5,
    borderRadius: 24,
    padding: 18,
    marginBottom: 18,
  },
  panelTitle: {
    fontSize: 19,
    fontWeight: '900',
    marginBottom: 10,
  },
  panelText: {
    fontSize: 15,
    lineHeight: 23,
    fontWeight: '600',
  },
  warningText: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '900',
    marginTop: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '900',
    marginBottom: 12,
  },
  preferenceRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 8,
  },
  preferenceButton: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 18,
    padding: 14,
    minHeight: 92,
    justifyContent: 'center',
  },
  preferenceText: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '900',
  },
});
