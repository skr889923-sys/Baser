import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useNavigationStore } from '../store/useNavigationStore';

const key = 'baser.navigation.settings.v1';
type Preferences = Pick<ReturnType<typeof useNavigationStore.getState>,
  'language' | 'isHighContrast' | 'routeTypePreference' | 'favorites' | 'analyticsEnabled'>;

function encode({ language, isHighContrast, routeTypePreference, favorites, analyticsEnabled }: Preferences) {
  return JSON.stringify({ language, isHighContrast, routeTypePreference, favorites, analyticsEnabled });
}

let ready: Promise<void> | undefined;
export function loadNavigationPreferences() {
  return ready ??= initialize();
}

async function initialize() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const raw = Platform.OS === 'web' ? window.localStorage.getItem(key)
      : await Promise.race([SecureStore.getItemAsync(key), new Promise<null>(resolve => {
        timer = setTimeout(() => resolve(null), 1500);
      })]);
    if (raw) {
      const data = JSON.parse(raw);
      const saved: Partial<Preferences> = {};
      if (data.language === 'ar' || data.language === 'en') saved.language = data.language;
      if (data.analyticsEnabled === true) saved.analyticsEnabled = true;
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
