import { routeSummaryAr, guidanceText, quietText, recordingLanguage } from '@baser/navigation';
import { clipFor, loadVoices, setPreferences, useVoiceCatalog, type Language, type VoicePart } from './voice-catalog';
import { playRecording, synthesize, waitForSilence } from './voice-output';

function waitForCatalog(ready: Promise<void>, signal: AbortSignal) {
  return new Promise<void>(resolve => {
    const timer = setTimeout(finish, 900);
    function finish() {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    }
    signal.addEventListener('abort', finish);
    void ready.then(finish, finish);
  });
}

class VoiceService {
  private last?: { parts: VoicePart[]; language: Language };
  private language: Language = 'ar';
  private isMuted = false;
  private current?: AbortController;
  private generation = 0;
  get revision() { return this.generation; }

  public speak(text: string, language = this.language, key?: string) {
    return this.speakParts([{ text, key }], language);
  }

  public speakParts(parts: VoicePart[], language = this.language, onSpeechError?: () => void): Promise<void> {
    // Sanitize before replay caching and clip selection, including stale QR and route text.
    parts = parts.map(part => {
      const text = part.key?.startsWith('route_step.') ? quietText(part.text, language)
        : guidanceText(part.text, language);
      return text === part.text ? part : { text };
    });
    this.last = { parts, language };
    return this.play(parts, language, onSpeechError);
  }

  // Test speech belongs to the settings session. Keep it out of instruction
  // replay, and stop the echo if the user leaves or hides the app.
  public readBack(text: string, language: Language, session: AbortSignal) {
    if (session.aborted) return;
    const reply = this.play([{text}], language);
    const echo = this.current;
    const cancel = () => echo?.abort();
    session.addEventListener('abort', cancel);
    return reply.finally(() => session.removeEventListener('abort', cancel));
  }

  private async play(parts: VoicePart[], language: Language, onSpeechError?: () => void) {
    if (useVoiceCatalog.getState().fallback) useVoiceCatalog.setState({ fallback: false });
    this.stop();
    if (this.isMuted) return;
    const controller = new AbortController();
    const { signal } = controller;
    this.current = controller;
    try {
      const ready = loadVoices();
      const catalog = useVoiceCatalog.getState();
      // Never hold an alert or an unsupported recording language behind a download.
      const urgent = parts.some(({ key }) => key?.startsWith('emergency.') ||
        key === 'navigation.danger' || key === 'navigation.caution' || key === 'navigation.deviation_warning');
      if (!urgent && !catalog.voices.length && catalog.selected !== 'device' &&
          parts.some(({ key }) => key && recordingLanguage(key) === language)) {
        await waitForCatalog(ready, signal);
        if (signal.aborted) return;
      }
      const { rate } = useVoiceCatalog.getState();
      // Keep a complete instruction in a single utterance when no clips match.
      // Resolve all clips up front so a refresh cannot change speakers mid-sentence.
      const queue: { text: string; url?: string }[] = [];
      for (const part of parts) {
        if (!part.text?.trim()) continue;
        const url = clipFor(part, language);
        const last = queue[queue.length - 1];
        if (!url && last && !last.url) last.text += ' ' + part.text;
        else queue.push({ text: part.text, url });
      }
      for (const { text, url } of queue) {
        if (signal.aborted) return;
        if (url) {
          try {
            if (await playRecording(url, rate, signal)) continue;
          } catch { /* Unsupported format or unavailable player. */ }
          if (!signal.aborted) useVoiceCatalog.setState({ fallback: true });
        }
        if (signal.aborted) return;
        await synthesize(text, language === 'ar' ? 'ar-SA' : 'en-US', rate * 0.9, signal, true);
      }
    } catch {
      if (!signal.aborted) {
        // Invalidate follow-up listening if the reply failed or timed out.
        this.stop();
        if (onSpeechError) onSpeechError();
        else console.warn('[VoiceService] Speech unavailable');
      }
    } finally {
      if (this.current === controller) this.current = undefined;
    }
  }

  // A new prompt or a manual action must also end an open microphone session.
  public beginListening() {
    this.stop();
    const controller = new AbortController();
    this.current = controller;
    return controller;
  }

  public waitForSilence() {
    return waitForSilence();
  }

  public stop(): void {
    this.generation++;
    this.current?.abort();
    this.current = undefined;
  }

  public repeatLastInstruction() {
    if (this.last) return this.speakParts(this.last.parts, this.last.language);
    else return this.speak(this.language === 'ar' ? 'لا توجد تعليمات سابقة لتكرارها' : 'No previous instructions to repeat.',
      this.language, 'navigation.no_previous_instruction');
  }

  public setSpeechRate(rate: number): void {
    if (!Number.isFinite(rate)) return;
    this.stop();
    setPreferences({ rate: Math.max(0.5, Math.min(2, rate)) });
  }

  public selectVoice(selected: string | null): void {
    this.stop();
    setPreferences({ selected });
  }

  public toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    if (this.isMuted) this.stop();
    else void this.speak(this.language === 'ar' ? 'تم تفعيل الصوت' : 'Voice enabled', this.language, 'system.voice_enabled');
    return this.isMuted;
  }

  public getIsMuted(): boolean {
    return this.isMuted;
  }

  public setVoiceLanguage(lang: Language): void {
    if (lang !== this.language) this.stop();
    this.language = lang;
  }

  public announceLocation(pointName: string, isAr = true): void {
    if (isAr) void this.speakParts([{ key: 'system.near_prefix', text: 'أنت الآن بالقرب من' }, { text: pointName }], 'ar');
    else void this.speak(`You are currently near ${pointName}`, 'en');
  }

  public announceRouteSummary(routeName: string, distance: number, time: number, isAr = true, routeId?: string): void {
    const text = isAr
      ? routeSummaryAr(routeName, distance, time)
      : `Selected route: ${routeName}. Total distance is ${distance} ${distance === 1 ? 'meter' : 'meters'}. Estimated duration is ${time} ${time === 1 ? 'minute' : 'minutes'}.`;
    void this.speak(text, isAr ? 'ar' : 'en', routeId ? `route.${routeId}.summary` : undefined);
  }
}

export default new VoiceService();
