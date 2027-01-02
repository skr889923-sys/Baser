import { captureWindow, recognitionError, recognitionLocale, finalInput, type Hypothesis, type ListenOptions, type VoiceInput } from './recognition';
export type { VoiceInput } from './recognition';

type Recognition = {
  lang: string;
  continuous: boolean;
  maxAlternatives: number;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<{ isFinal: boolean } & ArrayLike<Hypothesis>> }) => void) | null;
  onstart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onnomatch: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start(): void;
  stop?(): void;
  abort(): void;
};

function recognizer() {
  const host = globalThis as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return host.SpeechRecognition ?? host.webkitSpeechRecognition;
}

export function supportsVoiceInput() {
  return typeof recognizer() === 'function';
}

export function listenOnce(language: 'ar' | 'en', signal: AbortSignal, deliver: (result: VoiceInput) => void,
  onStart?: () => void, search = false, options: ListenOptions = {}) {
  if (signal.aborted) return;
  const Engine = recognizer();
  if (!Engine) {
    deliver({ error: 'unavailable' });
    return;
  }

  let engine: Recognition;
  let done = false;
  const cancel = () => finish();
  const capture = captureWindow(options, finish);
  const timeout = setTimeout(() => finish({ error: 'empty' }), 20000);
  function finish(result?: VoiceInput) {
    if (done) return;
    done = true;
    capture.close();
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
    if (engine) {
      engine.onstart = engine.onresult = engine.onerror = engine.onend = null;
      engine.onspeechstart = engine.onspeechend = engine.onnomatch = null;
      try { engine.abort(); } catch { /* The browser may have ended the session. */ }
    }
    if (result && !signal.aborted) deliver(result);
  }
  signal.addEventListener('abort', cancel);
  try {
    engine = new Engine();
    engine.lang = recognitionLocale(language, options.dialect);
    engine.maxAlternatives = search ? 3 : 1;
    engine.continuous = false;
    engine.interimResults = !!options.onPreview;
    engine.onresult = ({ results }) => {
      if (done || signal.aborted) return;
      const parts = Array.from(results);
      const words = parts.map(p => p?.[0]?.transcript?.trim());
      if (!parts.length || parts.some(p => !p?.isFinal)) {
        capture.preview(words.every(Boolean) ? words.join(' ') : '');
        return;
      }
      // Never drop a segment: a missing word could have been a negation.
      if (words.some(word=>!word)) return finish({error:'empty'});
      finish(finalInput(words.join(' '), search && parts.length===1 ? parts[0] : undefined));
    };
    engine.onspeechstart = capture.speech;
    engine.onspeechend = capture.processing;
    engine.onnomatch = () => finish({error:'unclear'});
    engine.onerror = ({ error }) => finish(recognitionError(error));
    engine.onend = () => finish(capture.miss());
    engine.onstart = () => {
      if (done || signal.aborted || !capture.start()) return;
      clearTimeout(timeout);
      onStart?.();
    };
    engine.start();
    if (engine.stop) return () => {
      if (!capture.processing() || signal.aborted) return;
      try { engine.stop!(); } catch { finish(capture.miss()); }
    };
  } catch (error) {
    const reason=(error as {name?:string})?.name;
    finish(recognitionError(reason ?? ''));
  }
}
