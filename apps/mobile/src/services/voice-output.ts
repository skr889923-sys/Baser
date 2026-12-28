import { Audio } from 'expo-av';
import * as Speech from 'expo-speech';

export function playRecording(url: string, rate: number, signal: AbortSignal): Promise<boolean> {
  return new Promise(resolve => {
    const sound = new Audio.Sound();
    let done = false;
    let position = 0;
    let timer = setTimeout(() => finish(false), 3000);
    const cancel = () => finish(false);
    const release = () => { void sound.unloadAsync().catch(() => {}); };
    function finish(success: boolean) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      sound.setOnPlaybackStatusUpdate(null);
      release();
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
        if (done || signal.aborted) return release();
        await sound.playAsync();
      }).catch(() => finish(false));
  });
}

let stopping = Promise.resolve();
export async function synthesize(text: string, language: string, rate: number, signal: AbortSignal, _monitorStart = false) {
  await stopping;
  if (signal.aborted) return;
  return new Promise<void>(resolve => {
    const finish = () => {
      signal.removeEventListener('abort', cancel);
      resolve();
    };
    const cancel = () => {
      stopping = Speech.stop().catch(() => {});
      finish();
    };
    signal.addEventListener('abort', cancel);
    Speech.speak(text, { language, rate, pitch: 1, onDone: finish, onStopped: finish, onError: finish });
  });
}
