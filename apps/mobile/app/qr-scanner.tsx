import { campusWeb } from '../src/lib/field-mode';
import { guidanceAr } from '@baser/navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../src/components/Typography';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import type { NavigationPoint } from '@baser/types';
import { useNavigationStore } from '../src/store/useNavigationStore';
import SupabaseService from '../src/services/SupabaseService';
import VoiceService from '../src/services/VoiceService';
import HapticsService from '../src/services/HapticsService';
import ScannerCamera from '../src/components/ScannerCamera';
import type { ActiveCamera, CameraChoice, CameraFailure } from '../src/components/ScannerCamera.types';
import { getInterfaceTheme, PrimaryButton, ScreenShell, SignalGlyph, StatusPill, surfaceStyle } from '../src/components/BlindInterface';

const cameraMessages: Record<CameraFailure, [string, string]> = {
  permission: ['اسمح باستخدام الكاميرا من إعدادات الأذونات، ثم أعد المحاولة.', 'Allow camera access in your permission settings, then try again.'],
  blocked: ['افتح إعدادات التطبيق واسمح باستخدام الكاميرا.', 'Open app settings and allow camera access.'],
  unavailable: ['تعذّر العثور على الكاميرا المطلوبة. تحقّق من الكاميرات المتاحة.', 'The requested camera is unavailable. Check your connected cameras.'],
  insecure: ['افتح التطبيق عبر اتصال آمن (HTTPS) لتشغيل الكاميرا.', 'Open the app over HTTPS to use the camera.'],
  busy: ['تعذّر تشغيل الكاميرا. أغلق أي تطبيق يستخدمها ثم أعد المحاولة.', 'Could not use the camera. Close any other app using it and try again.'],
};

type ScanResult = { state: 'scanning' | 'lookingUp' | 'unknown' | 'offline' | 'mismatch' } | { state: 'found'; point: NavigationPoint };

export default function QRScannerScreen() {
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  return focused ? <ScannerSession /> : null;
}

function ScannerSession() {
  const router = useRouter();
  const { destinationId, expectedEntry } = useLocalSearchParams<{ destinationId?: string; expectedEntry?: string }>();
  const { language, isHighContrast } = useNavigationStore();
  const ar = language === 'ar';
  const mismatch = ar ? 'الرمز لا يطابق المدخل المحدد. تحقّق من موقعك وأعد المسح.' : 'This tag does not match the selected entrance. Check your position and scan again.';
  const theme = getInterfaceTheme(isHighContrast);
  const [result, setResult] = useState<ScanResult>({ state: 'scanning' });
  const [choice, setChoice] = useState<CameraChoice>({});
  const [camera, setCamera] = useState<ActiveCamera | null>(null);
  const [failure, setFailure] = useState<CameraFailure | null>(null);
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  const previousCamera = useRef<CameraChoice | null>(null);
  const announceSwitch = useRef(false);
  const reading = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const subscription = AppState.addEventListener('change', state => {
      // A system permission dialog can temporarily put iOS in the inactive state.
      if (state === 'inactive') return;
      setForeground(state === 'active');
      if (state === 'background') setCamera(null);
    });
    return () => { mounted.current = false; subscription.remove(); };
  }, []);

  useEffect(() => {
    void VoiceService.speak(ar ? guidanceAr.scan
      : 'Point the camera at a location tag. Its location will be spoken when recognized.', language, 'qr.intro');
  }, [ar, language]);

  const cameraReady = useCallback((active: ActiveCamera) => {
    setCamera(active);
    if (!announceSwitch.current) return;
    announceSwitch.current = false;
    const side = active.current.facing;
    const message = side === 'front' ? (ar ? 'الكاميرا الأمامية جاهزة.' : 'Front camera ready.')
      : side === 'back' ? (ar ? 'الكاميرا الخلفية جاهزة.' : 'Rear camera ready.')
      : (ar ? 'الكاميرا جاهزة للمسح.' : 'Camera ready to scan.');
    void VoiceService.speak(message);
  }, [ar, language]);

  const cameraFailed = useCallback((reason: CameraFailure) => {
    setFailure(reason);
    void VoiceService.speak(cameraMessages[reason][ar ? 0 : 1]);
  }, [ar, language]);

  const onRead = useCallback(async (content: string) => {
    if (reading.current || !mounted.current || !content) return;
    reading.current = true;
    setResult({ state: 'lookingUp' });
    try {
      const tag = await SupabaseService.getQRCodeByContent(content);
      if (!mounted.current) return;
      const point = tag?.navigation_point_id && await SupabaseService.getNavigationPointById(tag.navigation_point_id);
      if (!mounted.current) return;
      if (!point || !point.is_active) {
        setResult({ state: 'unknown' });
        void VoiceService.speak(ar ? guidanceAr.unknownCode : 'Code read. It has no available location.', language, 'qr.unknown_code');
        return;
      }
      if (expectedEntry && (point.id !== expectedEntry || point.type !== 'entrance' || !point.building_id)) {
        setResult({ state: 'mismatch' });
        void VoiceService.speak(mismatch, language);
        return;
      }
      setResult({ state: 'found', point });
      HapticsService.trigger('arrived');
      void SupabaseService.logQRScan(content).catch(() => {});
      if (campusWeb) {
        void VoiceService.speak(ar ? 'اسم البطاقة ' + point.name_ar : 'Card name ' + point.name_en, language);
      } else if (ar) {
        void VoiceService.speakParts([
          { key: 'qr.success_template', text: 'تم تحديد موقعك.' },
          { key: `point.${point.id}.name`, text: point.name_ar },
          { key: `point.${point.id}.instruction`, text: point.audio_instruction_ar || '' },
        ], language);
      } else void VoiceService.speak(`You are at ${point.name_en}. ${point.audio_instruction_en || ''}`, language);
    } catch {
      if (!mounted.current) return;
      setResult({ state: 'offline' });
      void VoiceService.speak(ar ? guidanceAr.scanError : 'Code read. Could not verify the location.', language, 'qr.scan_error');
    }
  }, [ar, language, expectedEntry, mismatch]);

  function openCamera(next: CameraChoice) {
    setCamera(null);
    setFailure(null);
    setChoice(next);
  }

  function reset() {
    void VoiceService.speak(ar ? 'جاهز للمسح مجددًا.' : 'Ready to scan again.', language, 'qr.ready_again');
    reading.current = false;
    openCamera(choice);
    setResult({ state: 'scanning' });
  }

  function switchCamera() {
    if (!camera?.next) return;
    previousCamera.current = camera.current;
    announceSwitch.current = true;
    openCamera(camera.next);
  }

  const retry = ar ? 'إعادة المحاولة' : 'Try again';
  const scanAgain = ar ? 'مسح رمز آخر' : 'Scan another tag';
  const side = camera?.current.facing;
  const cameraLabel = side === 'front' ? (ar ? 'الكاميرا الأمامية' : 'Front camera')
    : side === 'back' ? (ar ? 'الكاميرا الخلفية' : 'Rear camera') : (ar ? 'الكاميرا مفعّلة' : 'Camera active');
  const nextSide = camera?.next?.facing;
  const switchLabel = nextSide === 'front' ? (ar ? 'التبديل إلى الكاميرا الأمامية' : 'Switch to front camera')
    : nextSide === 'back' ? (ar ? 'التبديل إلى الكاميرا الخلفية' : 'Switch to rear camera')
    : (ar ? 'تبديل الكاميرا' : 'Switch camera');
  const cameraMessage = failure && cameraMessages[failure][ar ? 0 : 1];
  const fallbackCamera = previousCamera.current ?? (failure === 'unavailable' && !choice.facing ? { facing: 'front' as const } : null);
  const fallbackLabel = previousCamera.current
    ? (ar ? 'العودة إلى الكاميرا السابقة' : 'Return to previous camera')
    : (ar ? 'تجربة الكاميرا الأمامية' : 'Try the front camera');
  const scanning = result.state === 'scanning';

  return (
    <ScreenShell highContrast={isHighContrast}>
      {scanning ? <>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
          {ar ? 'وجّه الكاميرا نحو الملصق' : 'Point the camera at the tag'}
        </Text>
        <Text style={[styles.intro, { color: theme.textMuted }]}>
          {ar ? 'ضع الرمز داخل الإطار وثبّت الهاتف حتى تسمع اسم الموقع.' : 'Keep the code inside the frame and hold still until you hear the location.'}
        </Text>
        <View style={[styles.panel, surfaceStyle(theme)]}>
          <View style={[styles.preview, { backgroundColor: theme.backgroundRaised }]}>
            {foreground && !failure && <ScannerCamera key={choice.deviceId || choice.facing || 'default'}
              choice={choice} onReady={cameraReady} onError={cameraFailed} onRead={onRead} />}
            {failure ? <View style={styles.message}>
              <SignalGlyph label="QR" theme={theme} />
              <Text accessibilityRole="alert" style={[styles.messageText, { color: theme.text }]}>{cameraMessage}</Text>
            </View> : camera ? <View pointerEvents="none" accessible={false} aria-hidden style={StyleSheet.absoluteFill}>
              <View style={styles.shade} />
              <View style={styles.finderRow}>
                <View style={styles.shade} />
                <View style={styles.frame}>
                  {cornerStyles.map((corner, i) => <View key={i} style={[styles.corner, corner, { borderColor: theme.accent }]} />)}
                </View>
                <View style={styles.shade} />
              </View>
              <View style={styles.shade} />
            </View> : <View style={styles.message}>
              <ActivityIndicator color={theme.accent} />
              <Text style={[styles.messageText, { color: theme.textMuted }]}>{ar ? 'جارٍ فتح الكاميرا…' : 'Opening camera…'}</Text>
            </View>}
          </View>
          <View style={styles.controls}>
            {failure ? <>
              {failure === 'blocked' && <PrimaryButton theme={theme} title={ar ? 'فتح الإعدادات' : 'Open settings'}
                accessibilityLabel={ar ? 'فتح إعدادات التطبيق' : 'Open app settings'} onPress={() => void Linking.openSettings()} />}
              <PrimaryButton theme={theme} title={retry} accessibilityLabel={retry} onPress={() => openCamera({ ...choice })} />
              {fallbackCamera && <PrimaryButton theme={theme} variant="secondary"
                title={fallbackLabel} accessibilityLabel={fallbackLabel}
                onPress={() => openCamera(fallbackCamera)} />}
            </> : <View accessibilityLiveRegion="polite">
              <View style={styles.status}>
                <StatusPill theme={theme} tone={camera ? 'success' : 'normal'} text={camera ? (ar ? 'جاهز للمسح' : 'Ready to scan') : (ar ? 'تهيئة الكاميرا' : 'Starting camera')} />
                {camera && <Text style={[styles.cameraName, { color: theme.textMuted }]}>{cameraLabel}</Text>}
              </View>
              {camera?.next && <PrimaryButton theme={theme} variant="secondary" title={switchLabel} accessibilityLabel={switchLabel}
                onPress={switchCamera} />}
            </View>}
          </View>
        </View>
      </> : <View style={[styles.result, surfaceStyle(theme)]}>
        {result.state === 'lookingUp' ? <>
          <ActivityIndicator color={theme.accent} size="large" />
          <Text accessibilityLiveRegion="polite" style={[styles.messageText, { color: theme.text }]}>
            {ar ? 'تمت قراءة الرمز. جارٍ تحديد الموقع…' : 'Code read. Looking up the location…'}
          </Text>
        </> : result.state === 'found' ? <>
          <StatusPill theme={theme} tone="success" text={campusWeb ? (ar ? 'اسم البطاقة فقط' : 'Card name only') : ar ? 'تم تحديد موقعك' : 'Location identified'} />
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{ar ? result.point.name_ar : result.point.name_en}</Text>
          {campusWeb ? <PrimaryButton theme={theme} title={ar ? 'العودة إلى السجل' : 'Return to checklist'}
            accessibilityLabel={ar ? 'العودة إلى السجل' : 'Return to checklist'} onPress={() => router.navigate('/')} /> : <>
          <Text style={[styles.intro, { color: theme.textMuted }]}>{ar ? result.point.audio_instruction_ar : result.point.audio_instruction_en}</Text>
          <PrimaryButton theme={theme} title={destinationId ? (ar ? 'اعرض المسار من هنا' : 'Preview route from here') : (ar ? 'اختر وجهتك' : 'Choose a destination')}
            accessibilityLabel={destinationId ? (ar ? 'اعرض المسار من هنا' : 'Preview route from here') : (ar ? 'اختر وجهتك' : 'Choose a destination')}
            onPress={() => router.replace(destinationId
              ? { pathname: '/details', params: { pointId: destinationId, startPointId: result.point.id } }
              : { pathname: '/destination', params: { startPointId: result.point.id } })} />
          {destinationId && <PrimaryButton theme={theme} variant="secondary" title={ar ? 'اختر وجهة أخرى' : 'Choose another destination'}
            accessibilityLabel={ar ? 'اختر وجهة أخرى' : 'Choose another destination'} onPress={() => router.push({ pathname: '/destination', params: { startPointId: result.point.id } })} />}
          </>}
          <PrimaryButton theme={theme} variant="ghost" title={scanAgain} accessibilityLabel={scanAgain} onPress={reset} />
        </> : <>
          <SignalGlyph label="QR" theme={theme} />
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
            {result.state === 'mismatch' ? mismatch : result.state === 'unknown' ? (ar ? 'الرمز غير مرتبط بموقع متاح' : 'No location linked to this code')
              : (ar ? 'تعذّر التحقق من الموقع' : 'Could not verify this location')}
          </Text>
          <Text style={[styles.intro, { color: theme.textMuted }]}>
            {result.state !== 'offline' ? (ar ? 'امسح ملصقًا مسجّلًا في تطبيق بصير لتحديد نقطة البداية.' : 'Scan a registered Baser tag to set your starting point.')
              : (ar ? 'تمت قراءة الرمز. تحقّق من الاتصال ثم أعد المسح.' : 'The code was read. Check your connection and scan again.')}
          </Text>
          <PrimaryButton theme={theme} title={ar ? 'إعادة المسح' : 'Scan again'} accessibilityLabel={ar ? 'إعادة المسح' : 'Scan again'} onPress={reset} />
        </>}
      </View>}
    </ScreenShell>
  );
}

const corners = StyleSheet.create({
  topLeft: { top: 0, left: 0, borderLeftWidth: 4, borderTopWidth: 4, borderTopLeftRadius: 12 },
  topRight: { top: 0, right: 0, borderRightWidth: 4, borderTopWidth: 4, borderTopRightRadius: 12 },
  bottomLeft: { bottom: 0, left: 0, borderLeftWidth: 4, borderBottomWidth: 4, borderBottomLeftRadius: 12 },
  bottomRight: { bottom: 0, right: 0, borderRightWidth: 4, borderBottomWidth: 4, borderBottomRightRadius: 12 },
});
const cornerStyles = Object.values(corners);
const styles = StyleSheet.create({
  title: { fontSize: 30, lineHeight: 43, fontWeight: '800' },
  intro: { fontSize: 17, lineHeight: 28, marginTop: 4, marginBottom: 18 },
  panel: { borderRadius: 24, borderWidth: 1, overflow: 'hidden' },
  preview: { aspectRatio: 1.18, maxHeight: 420, width: '100%', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  finderRow: { flexDirection: 'row' },
  shade: { flex: 1, backgroundColor: 'rgba(4, 16, 12, 0.48)' },
  frame: { width: '66%', maxWidth: 280, aspectRatio: 1.15 },
  corner: { position: 'absolute', width: 36, height: 36, backgroundColor: 'transparent' },
  message: { gap: 16, padding: 22, alignItems: 'center' },
  messageText: { fontSize: 18, lineHeight: 28, textAlign: 'center', fontWeight: '600' },
  controls: { padding: 16, paddingBottom: 4 },
  status: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, marginBottom: 14 },
  cameraName: { fontSize: 16, fontWeight: '600' },
  result: { padding: 22, borderRadius: 24, borderWidth: 1, gap: 8 },
});
