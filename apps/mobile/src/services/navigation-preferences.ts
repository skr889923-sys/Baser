import { campusWeb } from '../lib/field-mode';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useNavigationStore } from '../store/useNavigationStore';

const consentKey = 'baser.journey.consent.v1';
export async function saveAnalyticsConsent(enabled: boolean) {
  if (!enabled) useNavigationStore.setState({analyticsEnabled:false});
  const value = enabled ? '1' : '0';
  if (Platform.OS === 'web') window.localStorage.setItem(consentKey,value);
  else await SecureStore.setItemAsync(consentKey,value);
  if (enabled) useNavigationStore.setState({analyticsEnabled:true});
}

const key = campusWeb ? 'baser.field.settings.v1' : 'baser.navigation.settings.v1';
type Preferences = Pick<ReturnType<typeof useNavigationStore.getState>,
  'language' | 'speechDialect' | 'isHighContrast' | 'routeTypePreference' | 'favorites'>;

function encode({ language, speechDialect, isHighContrast, routeTypePreference, favorites }: Preferences) {
  return JSON.stringify({ language, speechDialect, isHighContrast, routeTypePreference, favorites });
}

let ready: Promise<void> | undefined;
export function loadNavigationPreferences() {
  return ready ??= initialize();
}

async function initialize() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const [raw, consent] = Platform.OS === 'web'
      ? [window.localStorage.getItem(key),window.localStorage.getItem(consentKey)]
      : await Promise.race([Promise.all([SecureStore.getItemAsync(key),SecureStore.getItemAsync(consentKey)]),
        new Promise<[null,null]>(resolve => { timer = setTimeout(() => resolve([null,null]),1500); })]);
    if (!campusWeb && consent === '1') useNavigationStore.setState({analyticsEnabled:true});
    if (raw) {
      const data = JSON.parse(raw);
      const saved: Partial<Preferences> = {};
      if (data.language === 'ar' || data.language === 'en') saved.language = data.language;
      if (['auto', 'ar-SA', 'ar-EG'].includes(data.speechDialect)) saved.speechDialect = data.speechDialect;
      if (typeof data.isHighContrast === 'boolean') saved.isHighContrast = data.isHighContrast;
      if (['safe_accessible','wheelchair','blind_friendly','fastest'].includes(data.routeTypePreference)) {
        saved.routeTypePreference = data.routeTypePreference;
      }
      if (Array.isArray(data.favorites)) {
        saved.favorites = data.favorites.filter((id: unknown) => typeof id === 'string' && id.length <= 64).slice(0, 24);
      }
      useNavigationStore.setState(saved);
    }
  } catch { /* Private browsing or unreadable storage: keep defaults. */ }
  finally { clearTimeout(timer); }
  let writes = Promise.resolve();
  useNavigationStore.subscribe((state, previous) => {
    const value = encode(state);
    if (value === encode(previous)) return;
    writes = writes.then(async () => {
      if (Platform.OS === 'web') window.localStorage.setItem(key, value);
      else await SecureStore.setItemAsync(key, value);
    }).catch(() => { /* Keep preferences in memory if storage is unavailable. */ });
  });
}
