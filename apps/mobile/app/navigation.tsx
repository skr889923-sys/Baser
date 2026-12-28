import { campusWeb } from '../src/lib/field-mode';
import { metersAr } from '@baser/navigation';
import { VoiceCommands } from '../src/components/VoiceCommands';
import React, { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../src/components/Typography';
import { useNavigation, useRouter } from 'expo-router';
import { useNavigationStore } from '../src/store/useNavigationStore';
import NavigationService from '../src/services/NavigationService';
import VoiceService from '../src/services/VoiceService';
import HapticsService from '../src/services/HapticsService';
import { useJourneyMonitor, pilotEnabled } from '../src/services/useJourneyMonitor';
import MapWrapper from '../src/components/MapWrapper';
import {
  getInterfaceTheme,
  MetricCard,
  PrimaryButton,
  ScreenShell,
  SignalGlyph,
  StatusPill,
  surfaceStyle,
} from '../src/components/BlindInterface';

function directionCode(direction: string) {
  if (direction === 'left' || direction === 'slight_left') return 'LEFT';
  if (direction === 'right' || direction === 'slight_right') return 'RGHT';
  if (direction === 'stairs_up') return 'STUP';
  if (direction === 'stairs_down') return 'STDN';
  if (direction === 'elevator_up') return 'ELUP';
  if (direction === 'elevator_down') return 'ELDN';
  if (direction === 'u_turn') return 'UTURN';
  return 'FWD';
}

import { FieldNotice } from '../src/components/FieldNotice';
export default campusWeb ? FieldNotice : NavigationScreen;

function NavigationScreen() {
  const router = useRouter();
  const {
    activeRoute,
    activeNetwork,
    routeSteps,
    currentStepIndex,
    isGuiding,
    destinationPoint,
    language,
    nextStep,
    prevStep,
    stopNavigation,
    isHighContrast,
    isCheckingRoute,
    routeError,
    pauseForLocation,
  } = useNavigationStore();

  const navigation = useNavigation();
  useEffect(() => navigation.addListener('beforeRemove', () => {
    const current = useNavigationStore.getState();
    if (activeRoute && current.activeRoute === activeRoute && current.isGuiding) {
      VoiceService.stop();
      current.stopNavigation();
    }
  }), [activeRoute, navigation]);

  const theme = getInterfaceTheme(isHighContrast);
  const { location, mapError, status, automatic, setAutomatic } = useJourneyMonitor();
  const ar = language === 'ar';
  const report = () => {
    VoiceService.stop();
    router.push({ pathname: '/report', params: { journey: '1' } });
  };
  const restart = () => {
    VoiceService.stop();
    stopNavigation();
    if (activeNetwork) {
      router.replace({ pathname: '/campus', params: { networkId: activeNetwork.id, goal: activeNetwork.destinationKey, roomId: activeNetwork.indoorDestination ?? '' } });
    } else if (destinationPoint) {
      router.replace({ pathname: '/qr-scanner', params: { destinationId: destinationPoint.id } });
    }
  };

  useEffect(() => {
    if (!isGuiding && !routeError && !activeRoute) {
      void VoiceService.speak(language === 'ar' ? 'لا توجد رحلة نشطة حاليًا.' : 'No active navigation session.',
        language, 'navigation.no_active_session');
    }
  }, []);

  const handleCancel = () => {
    HapticsService.trigger('continue');
    VoiceService.stop();
    stopNavigation();
    router.replace({ pathname: '/home', params: { cancelled: '1' } });
  };

  const handleRepeat = () => {
    HapticsService.trigger('continue');
    const step = routeSteps[currentStepIndex];
    if (step) return NavigationService.speakStep(step, language === 'ar');
  };

  const handleSOS = () => {
    HapticsService.trigger('emergency');
    VoiceService.stop();
    router.push('/emergency');
  };

  if (!isGuiding || !activeRoute || routeSteps.length === 0 || !destinationPoint) {
    const arrived = !isGuiding && !routeError && destinationPoint && activeRoute && routeSteps.length > 0 && currentStepIndex === routeSteps.length - 1;
    return (
      <ScreenShell highContrast={isHighContrast}>
        <Text style={[styles.errorText, { color: theme.text }]}>
          {arrived ? (language === 'ar' ? `وصلت إلى ${destinationPoint.name_ar}.` : `You have arrived at ${destinationPoint.name_en}.`)
            : routeError || (language === 'ar' ? 'لا توجد رحلة نشطة حاليًا.' : 'No active navigation session.')}
        </Text>
        {arrived && activeNetwork?.destinationKey.startsWith('building:') && <PrimaryButton theme={theme}
          title={ar ? 'تابع داخل المبنى عبر QR' : 'Continue indoors with QR'}
          accessibilityLabel={ar ? 'امسح رمز المدخل لاختيار وجهتك الداخلية' : 'Scan the entrance tag to choose an indoor destination'}
          onPress={() => {
            stopNavigation();
            router.replace({ pathname: '/qr-scanner', params: {
              expectedEntry: activeNetwork.indoorEntry ?? '', destinationId: activeNetwork.indoorDestination ?? '',
            } });
          }} />}
        {!!routeError && <>
          <PrimaryButton theme={theme}
            title={activeNetwork ? (ar ? 'حدّد موقعك وأعد حساب المسار' : 'Select position and replan') : (ar ? 'أعد تحديد موقعك عبر QR' : 'Rescan location tag')}
            accessibilityLabel={ar ? 'إعادة حساب المسار من موقع مؤكد' : 'Replan from a confirmed location'} onPress={restart} />
          <PrimaryButton theme={theme} variant="danger" title={ar ? 'طلب مساعدة' : 'Request help'}
            accessibilityLabel={ar ? 'طلب مساعدة' : 'Request help'} onPress={handleSOS} />
          <PrimaryButton theme={theme} variant="secondary" title={ar ? 'الإبلاغ عن عائق' : 'Report obstacle'}
            accessibilityLabel={ar ? 'الإبلاغ عن عائق' : 'Report obstacle'} onPress={report} />
        </>}
        <PrimaryButton
          theme={theme}
          title={language === 'ar' ? 'العودة إلى الرئيسية' : 'Return home'}
          onPress={() => { stopNavigation(); router.replace('/home'); }}
          accessibilityLabel={language === 'ar' ? 'العودة إلى الرئيسية' : 'Return home'}
        />
      </ScreenShell>
    );
  }

  const currentStep = routeSteps[currentStepIndex];
  const isFloorTransition = ['elevator_up', 'elevator_down', 'stairs_up', 'stairs_down'].includes(currentStep.direction);
  const progressText = `${currentStepIndex + 1}/${routeSteps.length}`;

  return (
    <ScreenShell highContrast={isHighContrast}>
      <View style={[styles.hudHeader, surfaceStyle(theme)]}>
        <View style={styles.headerTop}>
          <StatusPill theme={theme} tone="success" text={isCheckingRoute ? (language === 'ar' ? 'نتحقق من إتاحة المسار' : 'Checking route availability') : (language === 'ar' ? 'إرشاد نشط' : 'Guidance active')} />
          <SignalGlyph label={directionCode(currentStep.direction)} theme={theme} danger={currentStep.warning_level !== 'none'} />
        </View>
        <Text style={[styles.destination, { color: theme.text }]}>
          {language === 'ar' ? destinationPoint.name_ar : destinationPoint.name_en}
        </Text>
        <Text style={[styles.stepCounter, { color: theme.textMuted }]}>
          {language === 'ar' ? `الخطوة ${currentStepIndex + 1} من ${routeSteps.length}` : `Step ${currentStepIndex + 1} of ${routeSteps.length}`}
        </Text>
      </View>

      <View style={[styles.instructionCard, surfaceStyle(theme), currentStep.warning_level !== 'none' && { borderColor: theme.danger }]}>
        <Text style={[styles.instructionLabel, { color: currentStep.warning_level !== 'none' ? theme.danger : theme.accent }]}>
          {currentStep.warning_level !== 'none'
            ? (language === 'ar' ? 'تنبيه قبل الحركة' : 'Caution before moving')
            : (language === 'ar' ? 'تعليمات الخطوة الحالية' : 'Current instruction')}
        </Text>
        <Text style={[styles.instructionText, { color: theme.text }]} accessibilityRole="alert" accessibilityLiveRegion="assertive">
          {language === 'ar' ? currentStep.instruction_ar : currentStep.instruction_en}
        </Text>
      </View>

      <VoiceCommands screen="navigation" lost={pauseForLocation} report={report}
        stairs={() => activeRoute.has_stairs || routeSteps.some(step => step.direction.startsWith('stairs_'))
          ? (ar ? 'يتضمن هذا المسار درجًا.' : 'This route includes stairs.')
          : (ar ? 'لا يظهر درج في بيانات هذا المسار.' : 'No stairs are recorded for this route.')} repeat={handleRepeat} stop={handleCancel} help={handleSOS}
        remaining={() => {
          const steps = routeSteps.slice(currentStepIndex);
          const distance = Math.round(steps.reduce((total, step) => total + step.distance_meters, 0));
          if (!Number.isFinite(distance) || distance <= 0) {
            return language === 'ar' ? 'تقدير المسافة غير متاح.' : 'Distance estimate unavailable.';
          }
          return language === 'ar'
            ? `المسافة التقريبية من بداية الخطوة الحالية إلى الوجهة هي ${metersAr(distance)}.`
            : `About ${distance} ${distance === 1 ? 'meter' : 'meters'} from the start of this step to the destination.`;
        }} />

      {activeNetwork && Platform.OS !== 'web' && <>
        <Text style={[styles.stepCounter, { color: status==='uncertain' ? theme.warning : theme.text, marginBottom: 12 }]}>
          {status === 'uncertain' ? (ar ? 'دقة الموقع غير كافية. تحقّق يدويًا.' : 'Location uncertain. Check manually.')
            : status === 'tracking' ? (ar ? 'متابعة الموقع أثناء المشي' : 'Tracking position')
            : (ar ? 'قد تكون قريبًا من نهاية الخطوة. تحقّق من موقعك.' : 'You may be near the end of the step. Check your position.')}
        </Text>
        {pilotEnabled && <PrimaryButton theme={theme} variant="secondary" disabled={isCheckingRoute}
          title={automatic ? (ar ? 'العودة للتقدّم اليدوي' : 'Use manual steps') : (ar ? 'تجربة التقدّم التلقائي مع مرافق' : 'Test automatic steps with a companion')}
          accessibilityLabel={automatic ? (ar ? 'إيقاف التقدم التلقائي' : 'Disable automatic steps') : (ar ? 'تفعيل التقدم التجريبي مع مرافق' : 'Test automatic steps with a companion')}
          onPress={() => setAutomatic(!automatic)} />}
      </>}
      <View style={styles.metricsRow}>
        <MetricCard
          theme={theme}
          value={`${currentStep.distance_meters} ${language === 'ar' ? 'م' : 'm'}`}
          label={language === 'ar' ? 'مسافة الخطوة' : 'Step distance'}
        />
        <MetricCard
          theme={theme}
          value={progressText}
          label={language === 'ar' ? 'التقدم' : 'Progress'}
          tone="success"
        />
      </View>

      <View style={[styles.mapContainer, Platform.OS === 'web' && { height: 'auto' }, { borderColor: mapError ? theme.danger : theme.borderSoft }]}>
        <MapWrapper
          location={location}
          destination={destinationPoint}
          segments={activeNetwork?.segments}
        />
      </View>
      {mapError ? <Text style={[styles.mapError, { color: theme.warning }]}>{mapError}</Text> : null}

      <PrimaryButton
        theme={theme}
        title={language === 'ar' ? 'أعد التعليمات الصوتية' : 'Repeat voice instruction'}
        onPress={handleRepeat}
        variant="secondary"
        accessibilityLabel={language === 'ar' ? 'إعادة قراءة التعليمات صوتيًا' : 'Repeat audio instruction'}
      />

      {isFloorTransition ? (
        <PrimaryButton
          theme={theme}
          title={language === 'ar' ? 'وصلت إلى الطابق المطلوب' : 'Arrived at new floor'}
          onPress={nextStep}
          disabled={isCheckingRoute}
          accessibilityLabel={language === 'ar' ? 'تأكيد الوصول إلى الطابق المطلوب' : 'Confirm arrival at new floor'}
        />
      ) : (
        <View style={styles.stepButtons}>
          <View style={styles.stepButtonWrap}>
            <PrimaryButton
              theme={theme}
              title={language === 'ar' ? 'السابق' : 'Previous'}
              onPress={prevStep}
              variant="secondary"
              disabled={currentStepIndex === 0 || isCheckingRoute}
              accessibilityLabel={language === 'ar' ? 'الخطوة السابقة' : 'Previous step'}
            />
          </View>
          <View style={styles.stepButtonWrap}>
            <PrimaryButton
              theme={theme}
              title={currentStepIndex === routeSteps.length - 1 ? (language === 'ar' ? 'وصلت' : 'Arrived') : (language === 'ar' ? 'التالي' : 'Next')}
              onPress={nextStep}
              disabled={isCheckingRoute}
              accessibilityLabel={currentStepIndex === routeSteps.length - 1 ? (language === 'ar' ? 'تأكيد الوصول إلى الوجهة' : 'Confirm arrival at destination') : (language === 'ar' ? 'الخطوة التالية' : 'Next step')}
            />
          </View>
        </View>
      )}

      <PrimaryButton
        theme={theme}
        title={language === 'ar' ? 'طلب مساعدة طارئة' : 'Emergency SOS'}
        onPress={handleSOS}
        variant="danger"
        accessibilityLabel={language === 'ar' ? 'طلب مساعدة طارئة' : 'Request emergency help'}
      />

      <PrimaryButton theme={theme} variant="secondary" title={ar ? 'ضعت، أعد تحديد موقعي' : 'I am lost'}
        accessibilityLabel={ar ? 'توقيف الإرشاد للتحقق من موقعي' : 'Pause to confirm my position'} onPress={pauseForLocation} />
      <PrimaryButton theme={theme} variant="secondary" title={ar ? 'الإبلاغ عن عائق' : 'Report obstacle'}
        accessibilityLabel={ar ? 'الإبلاغ عن عائق' : 'Report obstacle'} onPress={report} />
      <PrimaryButton
        theme={theme}
        title={language === 'ar' ? 'إلغاء الرحلة' : 'Stop navigation'}
        onPress={handleCancel}
        variant="ghost"
        accessibilityLabel={language === 'ar' ? 'إلغاء الرحلة' : 'Stop and cancel navigation'}
      />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  errorText: {
    fontSize: 18,
    lineHeight: 26,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 18,
  },
  hudHeader: {
    borderWidth: 1.5,
    borderRadius: 28,
    padding: 20,
    marginBottom: 14,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  destination: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '900',
  },
  stepCounter: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 8,
  },
  instructionCard: {
    borderWidth: 1.5,
    borderRadius: 28,
    padding: 22,
    marginBottom: 14,
  },
  instructionLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '900',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 12,
  },
  instructionText: {
    fontSize: 28,
    lineHeight: 39,
    fontWeight: '900',
    textAlign: 'center',
  },
  metricsRow: {
    flexDirection: 'row',
    marginHorizontal: -5,
    marginBottom: 14,
  },
  mapContainer: {
    width: '100%',
    height: 240,
    borderRadius: 24,
    overflow: 'hidden',
    marginBottom: 12,
    borderWidth: 1.5,
  },
  mapError: {
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 12,
  },
  stepButtons: {
    flexDirection: 'row',
    gap: 10,
  },
  stepButtonWrap: {
    flex: 1,
  },
});
