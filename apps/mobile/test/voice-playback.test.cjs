const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const shared = require('../../../.test-build/packages/navigation/src');
const { create } = require('zustand');

function service(name, deps, globals = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../src/services', name + '.ts'), 'utf8');
  const context = { exports: {}, require: key => deps[key], AbortController, setTimeout, clearTimeout, ...globals };
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, context);
  return context.exports;
}

function row(character_id, phrase_key, file = phrase_key) {
  return { character_id, phrase_key, audio_url: `https://example.test/${character_id}/${file}.webm` };
}
const clips = [
  row('b', 'voice_enabled'), row('a', 'home.intro'), row('a', 'emergency.sent'),
  row('a', 'onboarding.welcome'), row('b', 'onboarding.welcome'),
];
const characters = [{ id: 'b', name: 'B' }, { id: 'a', name: 'A' }];
const tick = () => new Promise(resolve => setImmediate(resolve));

function setup(options = {}) {
  const events = [];
  const reads = [];
  let saved = options.saved;
  const window = { localStorage: { getItem: () => saved, setItem: (_, value) => { saved = value; } } };
  const supabase = { from(table) {
    reads.push(table);
    const data = table === 'voice_characters' ? characters : options.clips || clips;
    return {
      select() { return this; }, order() { return this; },
      range(start, end) { this.rows = data.slice(start, end + 1); return this; },
      async abortSignal() {
        if (options.offline) throw new Error('offline');
        if (options.hold) await options.hold;
        return { data: this.rows || data };
      },
    };
  } };
  const deps = { '../lib/field-mode': {campusWeb:false}, '@baser/navigation': shared, zustand: { create }, 'react-native': { Platform: { OS: 'web' } },
    'expo-secure-store': {}, '../lib/supabase': { supabase } };
  const catalog = service('voice-catalog', deps, { window });
  const output = {
    async playRecording(url, rate, signal) {
      events.push(['play', url, rate]);
      if (options.play) return options.play(signal);
      return true;
    },
    async synthesize(text, language) { events.push(['tts', text, language]); },
  };
  const voice = service('VoiceService', { ...deps, './voice-catalog': catalog, './voice-output': output }).default;
  return { voice, events, catalog, reads, saved: () => JSON.parse(saved) };
}

test('prefers the fullest voice, respects choice and language, and recognizes the old enable key', async () => {
  const { voice, events, reads, saved } = setup();
  await voice.speak('ترحيب', 'ar', 'onboarding.welcome');
  voice.selectVoice('b');
  voice.setSpeechRate(1.25);
  await voice.speak('ترحيب', 'ar', 'onboarding.welcome');
  await voice.speak('تفعيل', 'ar', 'system.voice_enabled');
  await voice.speak('الرئيسية', 'ar', 'home.intro');
  await voice.speak('Welcome', 'en', 'onboarding.welcome');
  assert.deepEqual(reads, ['voice_characters', 'voice_recordings']);
  assert.deepEqual(events, [
    ['play', clips[3].audio_url, 1], ['play', clips[4].audio_url, 1.25], ['play', clips[0].audio_url, 1.25],
    ['tts', 'الرئيسية', 'ar-SA'], ['tts', 'Welcome', 'en-US'],
  ]);
  assert.deepEqual(saved(), { selected: 'b', rate: 1.25 });
});

test('old emergency claims, edited instructions, and incorrect languages cannot replace current wording', async () => {
  const text = 'اتجه إلى اليسار';
  const file = 'turn-script-' + shared.scriptRevision(text) + '-12345678-1234-1234-1234-123456789abc';
  const step = row('a', 'route_step.step.instruction', file);
  const { voice, events } = setup({ clips: [...clips, step] });
  await voice.speak(shared.guidanceAr.emergencySaved, 'ar', 'emergency.sent');
  await voice.speakParts([{ text, key: step.phrase_key }, { text: 'ثم تابع' }], 'ar');
  await voice.speak('اتجه إلى اليمين', 'ar', step.phrase_key);
  assert.deepEqual(events, [['tts', shared.guidanceAr.emergencySaved, 'ar-SA'], ['play', step.audio_url, 1],
    ['tts', 'ثم تابع', 'ar-SA'], ['tts', 'اتجه إلى اليمين', 'ar-SA']]);
});

test('stop while fetching and mute during playback suppress all late output', async () => {
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  const { voice, events } = setup({ hold, play: signal => new Promise(resolve => {
    signal.addEventListener('abort', () => resolve(false));
  }) });
  const first = voice.speak('قديم', 'ar', 'home.intro');
  voice.stop();
  release();
  await first;
  assert.equal(events.length, 0);
  const second = voice.speakParts([{ key: 'home.intro', text: 'الرئيسية' }, { text: 'تابع' }], 'ar');
  assert.equal(voice.toggleMute(), true);
  await second;
  await voice.speak('صامت');
  assert.deepEqual(events, [['play', clips[1].audio_url, 1]]);
});

test('a new announcement interrupts a pending clip without triggering its fallback', async () => {
  let finish;
  const { voice, events } = setup({ play: () => new Promise(resolve => { finish = resolve; }) });
  const old = voice.speak('قديم', 'ar', 'onboarding.welcome');
  await tick();
  await voice.speak('جديد');
  finish(false);
  await old;
  assert.deepEqual(events, [['play', clips[3].audio_url, 1], ['tts', 'جديد', 'ar-SA']]);
});

test('a failed download falls back once, repeat retries, offline or device mode uses speech', async () => {
  const { voice, events } = setup({ play: () => false });
  await voice.speak('أهلاً', 'ar', 'onboarding.welcome');
  voice.repeatLastInstruction();
  await tick();
  assert.deepEqual(events.map(e => e[0]), ['play','tts','play','tts']);
  for (const options of [{ offline: true }, { saved: JSON.stringify({ selected: 'device', rate: 1 }) }]) {
    const other = setup(options);
    await other.voice.speak('أهلاً', 'ar', 'onboarding.welcome');
    assert.deepEqual(other.events, [['tts', 'أهلاً', 'ar-SA']]);
  }
});

test('catalog reads are paginated and concurrent loads are shared', async () => {
  const { catalog, reads } = setup({ clips: Array.from({ length: 501 }, (_, i) => row('a', 'key.' + i)) });
  await Promise.all([catalog.loadVoices(), catalog.loadVoices()]);
  assert.equal(catalog.activeVoice(catalog.useVoiceCatalog.getState()).clips.size, 501);
  assert.equal(reads.filter(t => t === 'voice_recordings').length, 2);
});

test('a cancelled native load cannot play when it eventually resolves', async () => {
  let release;
  let played = false;
  let unloaded = false;
  class Sound {
    setOnPlaybackStatusUpdate() {}
    loadAsync() { return new Promise(resolve => { release = resolve; }); }
    async playAsync() { played = true; }
    async unloadAsync() { unloaded = true; }
  }
  const output = service('voice-output', { 'expo-av': { Audio: { Sound } }, 'expo-speech': {} });
  const controller = new AbortController();
  const result = output.playRecording(clips[0].audio_url, 1, controller.signal);
  controller.abort();
  release();
  assert.equal(await result, false);
  await tick();
  assert.equal(played, false);
  assert.equal(unloaded, true);
});

test('monitored walking speech selects a local Arabic voice and handles error, timeout and deliberate cancellation separately', async()=>{
  const local={lang:'ar-001',localService:true};
  let prompt,timer,cancels=0;
  const speechSynthesis={
    getVoices:()=>[{lang:'en-US',localService:true},{lang:'ar-SA',localService:false},local],
    speak(value){prompt=value;}, cancel(){cancels++;}
  };
  const output=service('voice-output.web',{},{
    window:{speechSynthesis},SpeechSynthesisUtterance:class {},
    setTimeout(cb){timer=cb;return 1;},clearTimeout(){timer=null;}
  });
  const c=new AbortController();
  const speak=()=>output.synthesize('مبنى أ','ar-SA',1,c.signal,true);
  const first=speak();assert.equal(prompt.voice,local);
  prompt.onstart();assert.equal(typeof timer,'function');prompt.onend();await first;assert.equal(timer,null);
  const stalled=speak();prompt.onstart();timer();await assert.rejects(stalled,/Speech failed/);
  const second=speak();prompt.onerror();await assert.rejects(second,/Speech failed/);
  const third=speak();timer();await assert.rejects(third,/Speech failed/);assert.equal(cancels,2);
  const fourth=speak();c.abort();await fourth;assert.equal(timer,null);
  assert.equal(cancels,3);
});

test('replay and a matching old recording cannot speak internal waypoint numbers', async () => {
  const key = 'route_step.example.instruction';
  const text = 'انتبه عند نقطة توجيه 012 بعد 25 مترًا.';
  const file = 'old-script-'+shared.scriptRevision(text)+'-00000000-0000-0000-0000-000000000000';
  const {voice,events} = setup({clips:[row('a',key,file)]});
  await voice.speak(text,'ar',key);
  await voice.repeatLastInstruction();
  await voice.speak('Turn at Waypoint 024 after 35 meters. Room 012.','en');
  assert.equal(events.length,3);
  assert.deepEqual(events[0],events[1]);
  assert.equal(events[0][0],'tts');
  assert.match(events[0][1],/انتبه.*كونفوشيوس.*25/);
  assert.doesNotMatch(events[0][1],/012/);
  assert.match(events[2][1],/Arts.*35 meters.*Room 012/);
  assert.doesNotMatch(events[2][1],/024/);
});
