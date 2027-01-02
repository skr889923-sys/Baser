import { recognitionError, recognitionLocale, finalInput, type Hypothesis, type VoiceInput } from './recognition';
export type { VoiceInput } from './recognition';

type Recognition = {
  lang: string;
  continuous: boolean;
  maxAlternatives: number;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<{ isFinal: boolean } & ArrayLike<Hypothesis>> }) => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start(): void;
  abort(): void;
};

function recognizer() {
  const host = globalThis as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return host.SpeechRecognition ?? host.webkitSpeechRecognition;
}

export function supportsVoiceInput() {
  return typeof recognizer() === 'function';
}

export function listenOnce(language: 'ar' | 'en', signal: AbortSignal, deliver: (result: VoiceInput) => void, onStart?: () => void, search = false) {
  if (signal.aborted) return;
  const Engine = recognizer();
  if (!Engine) return deliver({ error: 'unavailable' });

  let engine: Recognition;
  let done = false;
  const cancel = () => finish();
  let timeout = setTimeout(() => finish({ error: 'empty' }), 20000);
  function finish(result?: VoiceInput) {
    if (done) return;
    done = true;
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
    if (engine) {
      engine.onstart = engine.onresult = engine.onerror = engine.onend = null;
      try { engine.abort(); } catch { /* The browser may have ended the session. */ }
    }
    if (result && !signal.aborted) deliver(result);
  }
  signal.addEventListener('abort', cancel);
  try {
    engine = new Engine();
    engine.lang = recognitionLocale(language);
    engine.maxAlternatives = search ? 3 : 1;
    engine.continuous = engine.interimResults = false;
    engine.onresult = ({ results }) => {
      const parts = Array.from(results);
      if (!parts.length || parts.some(p=>!p?.isFinal)) return;
      // Never drop a segment: a missing word could have been a negation.
      const words = parts.map(p=>p[0]?.transcript?.trim());
      if (words.some(word=>!word)) return finish({error:'empty'});
      finish(finalInput(words.join(' '), search && parts.length===1 ? parts[0] : undefined));
    };
    engine.onerror = ({ error }) => finish(recognitionError(error));
    engine.onend = () => finish({ error: 'empty' });
    engine.onstart = () => {
      if (done || signal.aborted) return;
      clearTimeout(timeout);
      timeout = setTimeout(() => finish({error:'empty'}),12000);
      onStart?.();
    };
    engine.start();
  } catch (error) {
    const reason=(error as {name?:string})?.name;
    finish(recognitionError(reason ?? ''));
  }
}
