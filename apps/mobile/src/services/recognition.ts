import type { VoiceContext } from './voice-commands';

export type SpeechDialect = 'auto' | 'ar-SA' | 'ar-EG';
export type ListenOptions = {
  dialect?: SpeechDialect;
  screen?: VoiceContext | 'test';
  places?: string[];
  onPreview?: (text: string) => void;
  onProcessing?: () => void;
};

export type VoiceInput =
  | { text: string; alternatives?: string[] }
  | { error: 'denied' | 'empty' | 'unclear' | 'unavailable' | 'network' | 'microphone' | 'language' | 'busy' };

export function recognitionLocale(language: 'ar' | 'en', dialect: SpeechDialect = 'auto', supported?: string[]) {
  if (language === 'en') return 'en-US';
  if (dialect !== 'auto') return dialect;
  const locales = typeof navigator !== 'undefined' ? [navigator.language, ...(navigator.languages ?? [])] : [];
  try { locales.push(Intl.DateTimeFormat().resolvedOptions().locale); } catch { /* Some clients lack Intl. */ }
  const arabic = locales.find(locale => /^ar[-_]/i.test(locale));
  const preferred = arabic && /^ar[-_](?:Arab[-_])?EG(?:[-_]|$)/i.test(arabic) ? 'ar-EG' : 'ar-SA';
  // Only auto mode may substitute another supported Arabic locale.
  if (supported?.length && !supported.includes(preferred)) {
    return ['ar-SA', 'ar-EG'].find(code => supported.includes(code))
      ?? supported.find(code => /^ar-[A-Z]{2}$/.test(code)) ?? preferred;
  }
  return preferred;
}

export function recognitionError(error:string): VoiceInput {
  switch (error) {
    case 'not-allowed': case 'service-not-allowed': case 'NotAllowedError': case 'SecurityError': return {error:'denied'};
    case 'no-speech': case 'speech-timeout': return {error:'empty'};
    case 'nomatch': return {error:'unclear'};
    case 'network': case 'NetworkError': return {error:'network'};
    case 'audio-capture': case 'NotFoundError': case 'NotReadableError': return {error:'microphone'};
    case 'language-not-supported': return {error:'language'};
    case 'busy': case 'InvalidStateError': return {error:'busy'};
    default: return {error:'unavailable'};
  }
}

export type Hypothesis = { transcript: string };
export function finalInput(text:string, candidates?:ArrayLike<Hypothesis>): VoiceInput {
  if (!text) return {error:'empty'};
  const alternatives = candidates && [...new Set(Array.from(candidates).slice(1,3)
    .map(item=>item?.transcript?.trim()).filter(value=>value && value!==text && value.length<=140))];
  return alternatives?.length ? {text,alternatives} : {text};
}

// Interim text is feedback only. Even an explicit "done speaking" asks the
// recognizer for a final result, and can never promote the preview to a command.
export function captureWindow(options: ListenOptions, timeout: (reason: VoiceInput) => void) {
  let phase: 'waiting' | 'listening' | 'processing' | 'closed' = 'waiting';
  let timer: ReturnType<typeof setTimeout>;
  let preview = '';
  let heard = false;
  let started = 0;
  const miss = (): VoiceInput => ({ error: heard ? 'unclear' : 'empty' });
  function watch(ms: number) {
    clearTimeout(timer);
    timer = setTimeout(() => timeout(miss()), ms);
  }
  function speech() {
    if (phase !== 'listening' || heard) return;
    heard = true;
    // Give late speakers time to finish without letting noise or repeated
    // interim events extend a session indefinitely.
    const elapsed = Math.max(0, Date.now() - started);
    watch(Math.max(12000 - elapsed, Math.min(10000, 20000 - elapsed)));
  }
  function processing() {
    if (phase !== 'listening') return false;
    phase = 'processing';
    watch(5000);
    options.onProcessing?.();
    return true;
  }
  return {
    start() {
      if (phase !== 'waiting') return false;
      phase = 'listening';
      started = Date.now();
      watch(12000);
      return true;
    },
    speech, processing, miss,
    preview(text: string) {
      if (phase !== 'listening' || !options.onPreview) return;
      const next = text.slice(0,140);
      if (next === preview) return;
      if (next) speech();
      preview = next;
      options.onPreview(next);
    },
    close() {
      phase = 'closed';
      clearTimeout(timer);
    },
  };
}
