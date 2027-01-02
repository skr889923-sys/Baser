import { AppState } from 'react-native';
import { recognitionError, recognitionLocale, finalInput, type VoiceInput } from './recognition';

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
let shutdown: Promise<void> | undefined;

// Native abort returns before its final events. Drain them before registering
// listeners for another press, even when recognition reports inactive early.
function drain(native: Speech, abort: boolean) {
  return new Promise<void>(resolve => {
    const listener = native.ExpoSpeechRecognitionModuleEmitter.addListener('end',release);
    const timer = setTimeout(release,1500);
    function release() {
      clearTimeout(timer);
      listener.remove();
      resolve();
    }
    if (abort) {
      try { native.ExpoSpeechRecognitionModule.abort(); } catch { release(); }
    }
  });
}
export function listenOnce(language: 'ar' | 'en', signal: AbortSignal, deliver: (result: VoiceInput) => void, onStart?: () => void, search = false) {
  if (signal.aborted) return;
  if (owner) return deliver({error:'busy'});
  if (!speech || !supportsVoiceInput()) return deliver({ error: 'unavailable' });
  const native = speech;
  const { ExpoSpeechRecognitionModule: engine, ExpoSpeechRecognitionModuleEmitter: events } = native;
  owner = signal;
  const subscriptions: { remove(): void }[] = [];
  let started = false, armed = false, finished = false;
  let timeout = setTimeout(() => finish({error:'unavailable'}),30000);
  const cancel = () => finish();
  function finish(result?: VoiceInput, ended = false) {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
    subscriptions.forEach(sub => sub.remove());
    if (started && !ended) shutdown = drain(native, !result || 'error' in result);
    owner = undefined;
    if (result && !signal.aborted && AppState.currentState === 'active') deliver(result);
    else if (!signal.aborted && result) deliver({error: 'unavailable'});
  }
  signal.addEventListener('abort', cancel, { once: true });
  async function begin() {
    if (shutdown) await shutdown;
    if (finished) return;
    const permission = await engine.requestPermissionsAsync();
    if (finished) return;
    if (!permission.granted) return finish({ error: 'denied' });
    const state = await engine.getStateAsync();
    if (finished) return;
    if (state !== 'inactive' || AppState.currentState !== 'active') return finish({ error: 'unavailable' });
    subscriptions.push(events.addListener('start', () => {
      if (finished || armed) return;
      armed = true;
      clearTimeout(timeout);
      timeout = setTimeout(() => finish({error:'empty'}), 12000);
      onStart?.();
    }));
    subscriptions.push(events.addListener('result', (event: {isFinal: boolean; results: { transcript: string }[]}) => {
      if (!armed || !event.isFinal || finished) return;
      finish(finalInput(event.results[0]?.transcript?.trim() ?? '', search ? event.results : undefined));
    }));
    subscriptions.push(events.addListener('error', ({error}: {error: string}) => {
      finish(recognitionError(error));
    }));
    subscriptions.push(events.addListener('end', () => finish({ error: 'empty' }, true)));
    clearTimeout(timeout);
    timeout = setTimeout(() => finish({error:'unavailable'}), 20000);
    started = true;
    engine.start({
      lang: recognitionLocale(language), continuous: false, interimResults: false,
      maxAlternatives: search ? 3 : 1, requiresOnDeviceRecognition: false,
    });
  }
  void begin().catch(error => finish(recognitionError(error?.name)));
}
