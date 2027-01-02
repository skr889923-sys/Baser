import { Audio } from 'expo-av';
import * as Speech from 'expo-speech';

// Abort dispatches synchronously, but native playback stops asynchronously.
// Let the mic wait only for actual audio releases, never for a pending download.
let releasing: Promise<boolean> | undefined;
export function waitForSilence() { return releasing; }

function releaseAudio(stop: () => Promise<unknown>) {
  const current = new Promise<boolean>(resolve => {
    const timer = setTimeout(() => resolve(false), 1000);
    function finish(success: boolean) {
      clearTimeout(timer);
      resolve(success);
    }
    try { void stop().then(() => finish(true), () => finish(false)); }
    catch { finish(false); }
  });
  const pending = releasing ? Promise.all([releasing, current]).then(results => results.every(Boolean)) : current;
  releasing = pending;
  void pending.then(() => { if (releasing === pending) releasing = undefined; });
}

export function playRecording(url: string, rate: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise(resolve => {
    const sound = new Audio.Sound();
    let done = false;
    let started = false;
    let position = 0;
    let timer = setTimeout(() => finish(false), 3000);
    const cancel = () => finish(false);
    function finish(success: boolean) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      sound.setOnPlaybackStatusUpdate(null);
      if (started) releaseAudio(() => sound.unloadAsync());
      resolve(success);
    }
    signal.addEventListener('abort', cancel);
    sound.setOnPlaybackStatusUpdate(status => {
      if (!status.isLoaded) {
        if (status.error) finish(false);
      } else if (status.didJustFinish) finish(true);
      else if (status.isPlaying && !status.isBuffering && status.positionMillis > position) {
        position = status.positionMillis;
        clearTimeout(timer);
        timer = setTimeout(() => finish(false), 4000);
      }
    });
    // Never auto-play a load that might finish after a newer instruction.
    sound.loadAsync({ uri: url }, { shouldPlay: false, rate, shouldCorrectPitch: true }, false)
      .then(async () => {
        if (releasing) await releasing;
        if (done || signal.aborted) return sound.unloadAsync();
        started = true;
        await sound.playAsync();
      }).catch(() => finish(false));
  });
}

export async function synthesize(text: string, language: string, rate: number, signal: AbortSignal, monitorStart = false) {
  if (releasing) await releasing;
  if (signal.aborted) return;
  return new Promise<void>((resolve, reject) => {
    let done = false;
    let timer = setTimeout(stalled, 6000);
    function finish(failed = false) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      if (failed && monitorStart && !signal.aborted) reject(new Error('Speech failed'));
      else resolve();
    }
    function cancel() {
      finish();
      releaseAudio(() => Speech.stop());
    }
    // A dropped start or completion callback must not hold the whole conversation.
    function stalled() {
      if (done) return;
      finish(true);
      releaseAudio(() => Speech.stop());
    }
    signal.addEventListener('abort', cancel);
    try {
      Speech.speak(text, {
        language, rate, pitch: 1,
        onStart: () => {
          if (done) return;
          clearTimeout(timer);
          timer = setTimeout(stalled, Math.max(15000, text.length * 220 / Math.max(0.4, rate)));
        },
        onDone: () => finish(), onStopped: () => finish(true), onError: () => finish(true),
      });
    } catch { finish(true); }
  });
}
