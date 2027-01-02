import { useCallback, useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as Location from 'expo-location';
import { watchLeg, type WalkState } from '@baser/navigation';
import { useNavigationStore } from '../store/useNavigationStore';
import VoiceService from './VoiceService';

export const pilotEnabled = Platform.OS !== 'web' && process.env.EXPO_PUBLIC_WALKING_PILOT === '1';

export function useJourneyMonitor() {
  const { activeNetwork, activeRoute, isGuiding, currentStepIndex, language,
    pauseForLocation, checkRoute, suspendChecks } = useNavigationStore();
  const [location, setLocation] = useState<Location.LocationObject | null>(null);
  const [mapError, setMapError] = useState('');
  const [status, setStatus] = useState<WalkState>('uncertain');
  const [automatic, setAutomatic] = useState(false);
  const [foreground, setForeground] = useState(false);
  const ar = language === 'ar';

  useFocusEffect(useCallback(() => {
    if (!isGuiding) return;
    function change(state: string) {
      setForeground(state === 'active');
      if (state === 'active') void checkRoute();
      else suspendChecks();
    }
    change(AppState.currentState ?? 'active');
    const listener = AppState.addEventListener('change', change);
    return () => {
      listener.remove();
      suspendChecks();
      setForeground(false);
    };
  }, [isGuiding, activeRoute, checkRoute, suspendChecks]));

  useEffect(() => {
    if (!foreground || !isGuiding) return;
    const poll = setInterval(() => void checkRoute(), 30000);
    return () => clearInterval(poll);
  }, [foreground, isGuiding, checkRoute]);

  useEffect(() => {
    if (!foreground || !isGuiding || Platform.OS === 'web') return;
    let active = true;
    let subscription: Location.LocationSubscription | undefined;
    let stale: ReturnType<typeof setTimeout> | undefined;
    const line = activeNetwork?.segments[currentStepIndex];
    const observe = line && watchLeg(line);
    let previous: WalkState = 'uncertain';
    let announced = false;
    setStatus('uncertain');
    setMapError('');
    setLocation(null);

    function update(next: WalkState) {
      const session = useNavigationStore.getState();
      if (!active || !session.isGuiding || session.activeRoute !== activeRoute ||
          session.currentStepIndex !== currentStepIndex || AppState.currentState !== 'active') return;
      setStatus(next);
      if (next === 'deviated') return pauseForLocation();
      if (next === 'uncertain' && previous !== 'uncertain') {
        void VoiceService.speak(ar ? 'دقة الموقع ضعيفة. تحقّق من موقعك يدويًا.' : 'Location uncertain. Check your position manually.', language);
      }
      if (next === 'approaching' && !announced && previous === 'tracking') {
        announced = true;
        const upcoming = session.routeSteps[currentStepIndex + 1];
        if (!upcoming) {
          void VoiceService.speak(ar ? 'اقتربت من الوجهة. تحقّق من الوصول.' : 'Near the destination. Verify arrival.', language);
        } else if (upcoming.warning_level !== 'none') {
          void VoiceService.speak(ar ? 'تنبيه. تحقّق من المسار قبل المتابعة.' : 'Caution. Check the route before continuing.', language);
        }
      }
      previous = next;
      if (next === 'checkpoint' && automatic && pilotEnabled && !session.isCheckingRoute) {
        void session.advancePilot(() => active && previous === 'checkpoint' && AppState.currentState === 'active');
      }
    }
    async function start() {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!active) return;
      if (permission.status !== 'granted') {
        setMapError(ar ? 'صلاحية الموقع مطلوبة لعرض موضعك.' : 'Location permission is needed to show your position.');
        return;
      }
      subscription = await Location.watchPositionAsync({
        accuracy: Location.Accuracy.High, timeInterval: 2000, distanceInterval: 1,
      }, fix => {
        if (!active) return;
        setLocation(fix);
        if (!observe) return;
        update(observe(fix));
        clearTimeout(stale);
        stale = setTimeout(() => {
          setLocation(null);
          update('uncertain');
        }, Math.max(0, Math.min(8000, fix.timestamp + 8000 - Date.now())));
      });
      if (!active) subscription.remove();
    }
    start().catch(() => { if (active) setMapError(ar ? 'تعذر تحديد موقعك الحالي.' : 'Could not locate your position.'); });
    return () => { active = false; clearTimeout(stale); subscription?.remove(); };
  }, [foreground, isGuiding, activeRoute, activeNetwork, currentStepIndex, automatic, ar, language, pauseForLocation]);
  return { location, mapError, status, automatic, setAutomatic };
}
