import { campusWeb } from '../lib/field-mode';
import { recordingLanguage, recordingStatus } from '@baser/navigation';
import type { VoiceCharacter, VoiceRecording } from '@baser/types';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import { supabase } from '../lib/supabase';

type Character = Pick<VoiceCharacter, 'id' | 'name'>;
type Clip = Pick<VoiceRecording, 'character_id' | 'phrase_key' | 'audio_url'>;
type Voice = Character & { clips: Map<string, string> };
export type Language = 'ar' | 'en';
export type VoicePart = { key?: string; text: string };
type Preferences = { selected: string | null; rate: number };
type Catalog = Preferences & {
  voices: Voice[];
  fallback: boolean;
  status: 'idle' | 'loading' | 'ready' | 'offline';
};

const preferenceKey = campusWeb ? 'baser.field.voice.v1' : 'baseera.voice.v1';
export const useVoiceCatalog = create<Catalog>(() => ({
  selected: null, rate: 1, voices: [], status: 'idle', fallback: false,
}));

export function buildVoices(characters: Character[], clips: Clip[]): Voice[] {
  const index = new Map(characters.map(c => [c.id, { ...c, clips: new Map<string, string>() }]));
  for (const row of clips) {
    const voice = row.character_id && index.get(row.character_id);
    if (!voice || !row.phrase_key || !/^https:\/\/[^/\s]+\/\S+$/i.test(row.audio_url)) continue;
    // An early release used this unqualified key. Prefer the current one if both exist.
    const key = row.phrase_key === 'voice_enabled' ? 'system.voice_enabled' : row.phrase_key;
    if (key === row.phrase_key || !voice.clips.has(key)) voice.clips.set(key, row.audio_url);
  }
  return [...index.values()].filter(v => v.clips.size).sort((a, b) => b.clips.size - a.clips.size);
}

export function activeVoice({ voices, selected }: Catalog) {
  if (selected === 'device') return undefined;
  return voices.find(v => v.id === selected) ?? voices[0];
}

export function clipFor(part: VoicePart, language: Language): string | undefined {
  const { key, text } = part;
  if (!key || recordingLanguage(key) !== language) return;
  const url = activeVoice(useVoiceCatalog.getState())?.clips.get(key);
  if (!url) return;
  const status = recordingStatus(key, url, text);
  return status === 'current' || status === 'legacy' ? url : undefined;
}

let preferenceWrites = Promise.resolve();
let preferencesRead = false;
export function setPreferences(patch: Partial<Preferences>) {
  preferencesRead = true;
  useVoiceCatalog.setState(patch);
  const { selected, rate } = useVoiceCatalog.getState();
  const value = JSON.stringify({ selected, rate });
  preferenceWrites = preferenceWrites.then(async () => {
    if (Platform.OS === 'web') window.localStorage.setItem(preferenceKey, value);
    else await SecureStore.setItemAsync(preferenceKey, value);
  }).catch(() => { /* The in-memory choice still works in private browsing. */ });
}

async function readPreferences() {
  if (preferencesRead) return;
  try {
    const raw = Platform.OS === 'web' ? window.localStorage.getItem(preferenceKey)
      : await SecureStore.getItemAsync(preferenceKey);
    if (raw && !preferencesRead) {
      const { rate, selected } = JSON.parse(raw);
      useVoiceCatalog.setState({
        selected: typeof selected === 'string' ? selected : null,
        rate: typeof rate === 'number' && rate >= 0.5 && rate <= 2 ? rate : 1,
      });
    }
  } catch { /* Defaults remain usable without persistent storage. */ }
  preferencesRead = true;
}

let pending: Promise<void> | undefined;
let lastLoad = 0;
export function loadVoices(force = false): Promise<void> {
  if (pending) return pending;
  const state = useVoiceCatalog.getState();
  if (!force && state.status !== 'idle' && Date.now() - lastLoad < (state.status === 'offline' ? 15000 : 300000)) {
    return Promise.resolve();
  }
  useVoiceCatalog.setState({ status: 'loading' });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  async function readClips() {
    const rows: Clip[] = [];
    const limit = 500;
    while (true) {
      const { data, error } = await supabase.from('voice_recordings')
        .select('character_id,phrase_key,audio_url').order('id')
        .range(rows.length, rows.length + limit - 1).abortSignal(controller.signal);
      if (error || !data) throw error;
      rows.push(...data);
      if (data.length < limit) return rows;
    }
  }
  pending = Promise.all([
    readPreferences(),
    supabase.from('voice_characters').select('id,name').order('id').abortSignal(controller.signal),
    readClips(),
  ]).then(([, characters, clips]) => {
    if (characters.error || !characters.data) throw characters.error;
    useVoiceCatalog.setState({ voices: buildVoices(characters.data, clips), status: 'ready' });
  }).catch(() => {
    useVoiceCatalog.setState({ status: 'offline' });
  }).finally(() => {
    clearTimeout(timer);
    lastLoad = Date.now();
    pending = undefined;
  });
  return pending;
}
