import { create } from 'zustand';
import { canStartNavigation } from '@baser/navigation';
import type { NetworkPlan } from '@baser/navigation';
import CampusNetworkService from '../services/CampusNetworkService';
import { Route, RouteStep, NavigationPoint } from '@baser/types';
import NavigationService from '../services/NavigationService';
import VoiceService from '../services/VoiceService';
import type { SpeechDialect } from '../services/recognition';

interface NavigationState {
  pendingDestination: string;
  analyticsEnabled: boolean;
  favorites: string[];
  toggleFavorite: (id: string) => void;
  activeNetwork: NetworkPlan['network'] | null;
  isCheckingRoute: boolean;
  routeError: string;
  currentLocation: { latitude: number; longitude: number } | null;
  activeRoute: Route | null;
  routeSteps: RouteStep[];
  currentStepIndex: number;
  isGuiding: boolean;
  destinationPoint: NavigationPoint | null;
  deviationCount: number;
  language: 'ar' | 'en';
  speechDialect: SpeechDialect;
  routeTypePreference: 'fastest' | 'safe_accessible' | 'wheelchair' | 'blind_friendly';
  isHighContrast: boolean;
  isMuted: boolean;

  setCurrentLocation: (lat: number, lon: number) => void;
  startNavigation: (route: Route, steps: RouteStep[], destination: NavigationPoint, network?: NetworkPlan['network']) => boolean;
  stopNavigation: () => void;
  nextStep: () => Promise<void>;
  prevStep: () => Promise<void>;
  checkRoute: () => Promise<void>;
  advancePilot: (stillNear: () => boolean) => Promise<void>;
  suspendChecks: () => void;
  pauseForLocation: () => void;
  setLanguage: (lang: 'ar' | 'en') => void;
  setRoutePreference: (pref: 'fastest' | 'safe_accessible' | 'wheelchair' | 'blind_friendly') => void;
  toggleHighContrast: () => void;
  toggleMute: () => void;
}

export const useNavigationStore = create<NavigationState>((set, get) => {
  let generation = 0;
  async function verifyAndMove(delta: -1 | 0 | 1, stillNear?: () => boolean) {
    const { activeRoute, activeNetwork, isGuiding, isCheckingRoute, currentStepIndex,
      routeSteps, routeTypePreference, language } = get();
    if (!activeRoute || !isGuiding || isCheckingRoute || currentStepIndex + delta < 0) return;
    if (stillNear && (!activeNetwork || delta !== 1 || routeSteps[currentStepIndex]?.warning_level !== 'none' ||
        routeSteps[currentStepIndex + 1]?.warning_level !== 'none' || !stillNear())) return;
    const token = ++generation;
    set({ isCheckingRoute: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const check = activeNetwork ? CampusNetworkService.checkActive(activeNetwork)
        : NavigationService.checkIndoor(activeRoute, routeSteps, routeTypePreference);
      await Promise.race([check, new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), 12000);
      })]);
    } catch {
      if (token !== generation) return;
      const message = language === 'ar'
        ? 'توقّف. تعذّر تأكيد إتاحة المسار. تحقّق من الاتصال وأعد حساب المسار أو اطلب المساعدة.'
        : 'Stop. Route availability could not be confirmed. Check your connection and recalculate or request assistance.';
      set({ isGuiding: false, routeError: message });
      void VoiceService.speak(message, language);
      return;
    } finally {
      clearTimeout(timer);
      if (token === generation) set({ isCheckingRoute: false });
    }
    if (token !== generation || !delta || !get().isGuiding || (stillNear && !stillNear())) return;
    const index = currentStepIndex + delta;
    if (index === routeSteps.length) {
      set({ isGuiding: false });
      void NavigationService.announceArrival(language === 'ar', get().destinationPoint ?? undefined);
    } else {
      set({ currentStepIndex: index });
      void NavigationService.speakStep(routeSteps[index], language === 'ar');
      void NavigationService.triggerHaptic(routeSteps[index]);
    }
  }

  return {
    pendingDestination: '',
    analyticsEnabled: false,
    favorites: [],
    toggleFavorite: id => set(state => ({
      favorites: state.favorites.includes(id) ? state.favorites.filter(item => item !== id)
        : state.favorites.length < 24 ? [...state.favorites, id] : state.favorites,
    })),
    activeNetwork: null,
    isCheckingRoute: false,
    routeError: '',
    currentLocation: null,
    activeRoute: null,
    routeSteps: [],
    currentStepIndex: 0,
    isGuiding: false,
    destinationPoint: null,
    deviationCount: 0,
    language: 'ar',
    speechDialect: 'auto',
    routeTypePreference: 'safe_accessible',
    isHighContrast: false,
    isMuted: false,

    setCurrentLocation: (latitude, longitude) => set({ currentLocation: { latitude, longitude } }),

    startNavigation: (route, steps, destination, network) => {
      if (route.id.startsWith('network:') && !network) return false;
      if (destination.id !== route.end_point_id || !canStartNavigation(route, steps, get().routeTypePreference)) return false;
      generation++;
      set({
        activeNetwork: network ?? null,
        isCheckingRoute: false,
        routeError: '',
        activeRoute: route,
        routeSteps: steps,
        currentStepIndex: 0,
        isGuiding: true,
        destinationPoint: destination,
        deviationCount: 0,
      });

      const isAr = get().language === 'ar';
      // Play audio/haptics
      NavigationService.speakStep(steps[0], isAr);
      NavigationService.triggerHaptic(steps[0]);
      return true;
    },

    stopNavigation: () => {
      generation++;
      set({
        activeNetwork: null,
        isCheckingRoute: false,
        routeError: '',
        activeRoute: null,
        routeSteps: [],
        currentStepIndex: 0,
        isGuiding: false,
        destinationPoint: null,
      });
    },

    nextStep: () => verifyAndMove(1),
    advancePilot: stillNear => verifyAndMove(1, stillNear),
    prevStep: () => verifyAndMove(-1),
    checkRoute: () => verifyAndMove(0),
    suspendChecks: () => {
      generation++;
      set({ isCheckingRoute: false });
    },
    pauseForLocation: () => {
      if (!get().isGuiding) return;
      generation++;
      const ar = get().language === 'ar';
      set(state => ({ deviationCount: state.deviationCount + 1, isGuiding: false, isCheckingRoute: false,
        routeError: ar ? 'قد تكون خارج المسار. توقّف وتحقّق من موقعك قبل المتابعة.' : 'You may be off route. Stop and check your location.' }));
      void NavigationService.announceDeviation(ar);
    },

    setLanguage: (language) => set({ language }),
    setRoutePreference: (routeTypePreference) => set({ routeTypePreference }),
    toggleHighContrast: () => set(state => ({ isHighContrast: !state.isHighContrast })),
    toggleMute: () => {
      const isMutedNow = VoiceService.toggleMute();
      set({ isMuted: isMutedNow });
    },
  };
});
