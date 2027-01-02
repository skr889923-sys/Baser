import { AppState, Platform } from 'react-native';
import { captureWindow, recognitionError, recognitionLocale, finalInput, type ListenOptions, type VoiceInput } from './recognition';
export type { VoiceInput } from './recognition';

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

// Hints go to the system recognizer. Only supply short public names and
// common phrases, never previous transcripts, personal data or confirmations.
function vocabulary(language: 'ar' | 'en', { screen, places }: ListenOptions) {
  const ar = language === 'ar';
  if (screen === 'navigation' || screen === 'walk') {
    return ar ? ['كم باقي', 'أعد التعليمات', 'كم المسافة المتبقية', 'كرر']
      : ['How far', 'Repeat instructions', 'Remaining distance'];
  }
  if (screen !== 'home' && screen !== 'destination') return;
  const hints = new Set(ar
    ? ['بصير', 'أين أنا', 'ابحث عن', 'البوابة الرئيسية', 'كلية الهندسة', 'كلية التربية', 'كلية الآداب', 'كلية العلوم']
    : ['Baser', 'Where am I', 'Search for', 'Main Gate', 'Engineering', 'Education', 'Faculty of Arts', 'Faculty of Science']);
  if (screen === 'destination') {
    for (const word of ar ? ['التالية', 'السابقة', 'النتيجة الأولى', 'النتيجة الثانية'] : ['Next', 'Previous', 'First result', 'Second result']) {
      hints.add(word);
    }
    for (const name of places ?? []) {
      const phrase = name.replace(/[·,،\s]+/g, ' ').trim();
      if (phrase && phrase.length <= 60) hints.add(phrase);
      if (hints.size >= 48) break;
    }
  }
  return [...hints];
}

// The OS recognizer and its event stream are shared by all screens.
let owner: AbortSignal | undefined;
let shutdown: Promise<void> | undefined;

// iOS may resolve the permission request while its sheet is still closing.
// Wait only for that transition. Never resume a press from the background.
function permissionSheetClosed(signal: AbortSignal) {
  return new Promise<boolean>(resolve => {
    const listener = AppState.addEventListener('change', state => finish(state === 'active'));
    const cancel = () => finish(false);
    const timer = setTimeout(cancel, 1000);
    function finish(active: boolean) {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      listener.remove();
      resolve(active);
    }
    signal.addEventListener('abort', cancel, {once:true});
  });
}

// Native abort returns before its final events. Drain them before registering
// listeners for another press, even when recognition reports inactive early.
function drain(native: Speech, abort: boolean) {
  return new Promise<void>(resolve => {
    const listener = native.ExpoSpeechRecognitionModuleEmitter.addListener('end', release);
    const timer = setTimeout(release, 1500);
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

export function listenOnce(language: 'ar' | 'en', signal: AbortSignal, deliver: (result: VoiceInput) => void,
  onStart?: () => void, search = false, options: ListenOptions = {}) {
  if (signal.aborted) return;
  if (owner || !speech || !supportsVoiceInput()) {
    deliver({error: owner ? 'busy' : 'unavailable'});
    return;
  }
  const native = speech;
  const { ExpoSpeechRecognitionModule: engine, ExpoSpeechRecognitionModuleEmitter: events } = native;
  owner = signal;
  const subscriptions: { remove(): void }[] = [];
  let started = false, armed = false, finished = false;
  const capture = captureWindow(options, finish);
  let timeout = setTimeout(() => finish({error:'unavailable'}), 30000);
  const cancel = () => finish();
  function finish(result?: VoiceInput, source: 'local' | 'terminal' | 'end' = 'local') {
    if (finished) return;
    finished = true;
    capture.close();
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
    subscriptions.forEach(sub => sub.remove());
    // Both native engines already shut down after final results, errors
    // and no-match. A second abort could end the next turn.
    if (started && source !== 'end') shutdown = drain(native, source === 'local');
    owner = undefined;
    if (result && !signal.aborted && AppState.currentState === 'active') deliver(result);
    else if (!signal.aborted && result) deliver({error: 'unavailable'});
  }
  signal.addEventListener('abort', cancel, { once: true });
  async function begin() {
    if (shutdown) await shutdown;
    if (finished) return;
    // Check the current grant on each press, without re-requesting on every turn.
    let permission = await engine.getPermissionsAsync?.();
    if (finished) return;
    if (!permission?.granted && permission?.canAskAgain !== false) {
      permission = await engine.requestPermissionsAsync();
      if (!finished && Platform.OS === 'ios' && AppState.currentState === 'inactive') {
        if (!await permissionSheetClosed(signal)) return finish({error:'unavailable'});
      }
    }
    if (finished) return;
    if (!permission?.granted) return finish({ error: 'denied' });
    // iOS enumerates local languages. Android may need a remote service
    // for this query, so keep it off the microphone startup path.
    const checkLocales = Platform.OS === 'ios' && language === 'ar' && (!options.dialect || options.dialect === 'auto');
    const [initialState, supported] = await Promise.all([
      engine.getStateAsync(),
      checkLocales ? engine.getSupportedLocales?.({}).then(data => data.locales).catch(() => undefined) : undefined,
    ]);
    if (finished) return;
    let state = initialState;
    if (state === 'stopping') {
      // Android can deliver the end event just before releasing the service.
      await new Promise(resolve => setTimeout(resolve, 60));
      if (finished) return;
      state = await engine.getStateAsync();
    }
    if (finished) return;
    if (state !== 'inactive') return finish({error:'busy'});
    if (AppState.currentState !== 'active') return finish({error:'unavailable'});
    subscriptions.push(events.addListener('start', () => {
      if (finished || !capture.start()) return;
      armed = true;
      clearTimeout(timeout);
      onStart?.();
    }));
    subscriptions.push(events.addListener('speechstart', capture.speech));
    subscriptions.push(events.addListener('speechend', capture.processing));
    subscriptions.push(events.addListener('result', (event: {isFinal: boolean; results: { transcript: string }[]}) => {
      if (!armed || finished) return;
      const text = event.results[0]?.transcript?.trim() ?? '';
      if (!event.isFinal) return capture.preview(text);
      finish(finalInput(text, search ? event.results : undefined), 'terminal');
    }));
    subscriptions.push(events.addListener('nomatch', () => finish({error:'unclear'}, 'terminal')));
    subscriptions.push(events.addListener('error', ({error}: {error: string}) => {
      if (Platform.OS === 'ios' && error === 'service-not-allowed') return finish({error:'unavailable'}, 'terminal');
      finish(recognitionError(error), 'terminal');
    }));
    subscriptions.push(events.addListener('end', () => finish(capture.miss(), 'end')));
    clearTimeout(timeout);
    timeout = setTimeout(() => finish({error:'unavailable'}), 20000);
    started = true;
    engine.start({
      lang: recognitionLocale(language, options.dialect, supported), continuous: false, interimResults: !!options.onPreview,
      maxAlternatives: search ? 3 : 1, requiresOnDeviceRecognition: false,
      contextualStrings: vocabulary(language, options),
      iosTaskHint: search ? 'search' : 'unspecified',
    });
  }
  void begin().catch(error => finish(recognitionError(error?.name)));
  return () => {
    if (!capture.processing() || signal.aborted) return;
    try { engine.stop(); } catch { finish(capture.miss()); }
  };
}
