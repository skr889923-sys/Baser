import { fieldReadOnly } from '../lib/field-mode';
import { randomUUID } from 'expo-crypto';
import { supabase } from '../lib/supabase';
import { useNavigationStore } from '../store/useNavigationStore';
import { observeJourney, type Outcome } from './journey-outcomes';

async function send(outcome: Outcome) {
  for (let attempt = 0; attempt < 2 && useNavigationStore.getState().analyticsEnabled; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const { error } = await supabase.rpc('record_journey', outcome).abortSignal(controller.signal);
      if (!error || error.code === 'PGRST202') return;
    } catch { /* One retry uses the same receipt. */ }
    finally { clearTimeout(timer); }
  }
}

export function subscribeToJourneys() {
  if (fieldReadOnly || __DEV__ || process.env.EXPO_PUBLIC_WALKING_PILOT === '1') return;
  return useNavigationStore.subscribe(observeJourney(result => { void send(result); }, randomUUID));
}
