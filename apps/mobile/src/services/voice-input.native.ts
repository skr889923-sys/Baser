import { AppState } from 'react-native';
import type { VoiceInput } from './voice-input';

type Speech = typeof import('expo-speech-recognition');
let speech: Speech | undefined;
try {
  // Expo Go and older installed clients may not include the native module.
  speech = require('expo-speech-recognition') as Speech;
} catch { /* Touch controls remain available. */ }

export function supportsVoiceInput() {
  try { return speech?.ExpoSpeechRecognitionModule.isRecognitionAvailable() === true; }
  catch { return false; }
}

// The OS recognizer and its event stream are shared by all screens.
let owner: AbortSignal | undefined;
export function listenOnce(language: 'ar' | 'en', signal: AbortSignal, deliver: (result: VoiceInput) => void) {
  if (signal.aborted) return;
  if (!speech || owner || !supportsVoiceInput()) return deliver({ error: 'unavailable' });
  const { ExpoSpeechRecognitionModule: engine, ExpoSpeechRecognitionModuleEmitter: events } = speech;
  owner = signal;
  const subscriptions: { remove(): void }[] = [];
  let started = false, armed = false, finished = false;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => finish();
  function finish(result?: VoiceInput, ended = false) {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
    subscriptions.forEach(sub => sub.remove());
    if (started && !ended) {
      try { engine.abort(); } catch { /* The native session may already be closed. */ }
    }
    owner = undefined;
    if (result && !signal.aborted && AppState.currentState === 'active') deliver(result);
    else if (!signal.aborted && result) deliver({error: 'unavailable'});
  }
  signal.addEventListener('abort', cancel, { once: true });
  async function begin() {
    const permission = await engine.requestPermissionsAsync();
    if (finished) return;
    if (!permission.granted) return finish({ error: 'denied' });
    const state = await engine.getStateAsync();
    if (finished) return;
    if (state !== 'inactive' || AppState.currentState !== 'active') return finish({ error: 'unavailable' });
    subscriptions.push(events.addListener('start', () => { armed = true; }));
    subscriptions.push(events.addListener('result', (event: {isFinal: boolean; results: { transcript: string }[]}) => {
      if (!armed || !event.isFinal || finished) return;
      const text = event.results[0]?.transcript.trim();
      finish(text ? { text } : { error: 'empty' });
    }));
    subscriptions.push(events.addListener('error', ({error}: {error: string}) => {
      finish({error: error === 'not-allowed' ? 'denied' : error === 'no-speech' ? 'empty' : 'unavailable'});
    }));
    subscriptions.push(events.addListener('end', () => finish({ error: 'empty' }, true)));
    timeout = setTimeout(() => finish({error: 'empty'}), 12000);
    started = true;
    engine.start({
      lang: language === 'ar' ? 'ar-SA' : 'en-US', continuous: false, interimResults: false,
      maxAlternatives: 1, requiresOnDeviceRecognition: false,
    });
  }
  void begin().catch(() => finish({error: 'unavailable'}));
}
