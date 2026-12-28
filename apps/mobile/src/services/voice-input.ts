type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<{ isFinal: boolean; 0?: { transcript: string } }> }) => void) | null;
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

export type VoiceInput = { text: string } | { error: 'denied' | 'empty' | 'unavailable' | 'network' | 'microphone' | 'language' };

export function listenOnce(language: 'ar' | 'en', signal: AbortSignal, deliver: (result: VoiceInput) => void, onStart?: () => void) {
  if (signal.aborted) return;
  const Engine = recognizer();
  if (!Engine) return deliver({ error: 'unavailable' });

  let engine: Recognition;
  let done = false;
  const cancel = () => finish();
  const timeout = setTimeout(() => finish({ error: 'empty' }), 12000);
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
    engine.lang = language === 'ar' ? 'ar-SA' : 'en-US';
    engine.continuous = engine.interimResults = false;
    engine.onresult = ({ results }) => {
      const result = results[0];
      if (!result?.isFinal || results.length !== 1) return;
      const text = result[0]?.transcript.trim();
      finish(text ? { text } : { error: 'empty' });
    };
    engine.onerror = ({ error }) => {
      switch (error) {
        case 'not-allowed': case 'service-not-allowed': return finish({ error: 'denied' });
        case 'no-speech': return finish({ error: 'empty' });
        case 'network': return finish({ error: 'network' });
        case 'audio-capture': return finish({ error: 'microphone' });
        case 'language-not-supported': return finish({ error: 'language' });
        default: return finish({ error: 'unavailable' });
      }
    };
    engine.onend = () => finish({ error: 'empty' });
    engine.onstart = () => { if (!done && !signal.aborted) onStart?.(); };
    engine.start();
  } catch { finish({ error: 'unavailable' }); }
}
