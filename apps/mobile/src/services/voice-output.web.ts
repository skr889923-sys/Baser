// A single media element can retain browser playback permission across prompts.
let player: HTMLAudioElement | undefined;

// Browser cancellation is synchronous. Keep recognition in the tap's user gesture.
export function waitForSilence() { return undefined; }

export function playRecording(url: string, rate: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  const audio = player ??= new Audio();
  return new Promise(resolve => {
    let done = false;
    let timer = setTimeout(() => finish(false), 3000);
    const cancel = () => finish(false);
    function finish(success: boolean) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      audio.onended = audio.onerror = audio.ontimeupdate = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      resolve(success);
    }
    signal.addEventListener('abort', cancel);
    audio.onended = () => finish(true);
    audio.onerror = cancel;
    let position = 0;
    audio.ontimeupdate = () => {
      if (audio.currentTime <= position) return;
      position = audio.currentTime;
      clearTimeout(timer);
      timer = setTimeout(cancel, 4000);
    };
    try {
      audio.src = url;
      audio.defaultPlaybackRate = rate;
      audio.playbackRate = rate;
      void audio.play().catch(cancel);
    } catch { cancel(); }
  });
}

export function synthesize(text: string, language: string, rate: number, signal: AbortSignal, monitorStart = false) {
  if (signal.aborted) return Promise.resolve();
  const engine = window.speechSynthesis;
  if (!engine) return monitorStart ? Promise.reject(new Error('Speech unavailable')) : Promise.resolve();
  return new Promise<void>((resolve,reject) => {
    const utterance = new SpeechSynthesisUtterance(text);
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let done = false;
    const finish = (failed = false) => {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
      if (failed && monitorStart && !signal.aborted) reject(new Error('Speech failed'));
      else resolve();
    };
    const cancel = () => {
      finish();
      engine.cancel();
    };
    utterance.lang = language;
    utterance.rate = rate;
    if (engine.getVoices) {
      // Arabic voices may be registered as ar-001 rather than ar-SA.
      const lang = language.split('-')[0];
      const voices = engine.getVoices().filter(v=>v.lang.split(/[-_]/)[0] === lang);
      const voice = voices.find(v=>v.localService && v.lang===language) ??
        voices.find(v=>v.localService) ?? voices.find(v=>v.lang===language) ?? voices[0];
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang;
      }
    }
    // Some browsers never fire onend after audio-route changes. Do not
    // strand the command session or leave speech queued for a later turn.
    const stalled = () => {
      if(done) return;
      finish(true);
      engine.cancel();
    };
    timeout = setTimeout(stalled,6000);
    utterance.onstart = () => {
      if(done) return;
      clearTimeout(timeout);
      timeout=setTimeout(stalled, Math.max(15000, text.length*220/Math.max(0.4,rate)));
    };
    utterance.onend = () => finish();
    utterance.onerror = () => finish(true);
    signal.addEventListener('abort', cancel);
    try { engine.speak(utterance); } catch { finish(true); }
  });
}
