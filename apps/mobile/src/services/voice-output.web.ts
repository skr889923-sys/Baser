// A single media element can retain browser playback permission across prompts.
let player: HTMLAudioElement | undefined;

export function playRecording(url: string, rate: number, signal: AbortSignal): Promise<boolean> {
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

export function synthesize(text: string, language: string, rate: number, signal: AbortSignal) {
  if (!window.speechSynthesis || signal.aborted) return Promise.resolve();
  return new Promise<void>(resolve => {
    const utterance = new SpeechSynthesisUtterance(text);
    const finish = () => {
      signal.removeEventListener('abort', cancel);
      resolve();
    };
    const cancel = () => {
      window.speechSynthesis.cancel();
      finish();
    };
    signal.addEventListener('abort', cancel);
    utterance.lang = language;
    utterance.rate = rate;
    utterance.onend = utterance.onerror = finish;
    window.speechSynthesis.speak(utterance);
  });
}
