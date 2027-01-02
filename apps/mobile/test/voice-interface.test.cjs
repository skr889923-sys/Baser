const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { JSDOM } = require('jsdom');
const React = require('react');
const dom = new JSDOM('<main></main>', { pretendToBeVisual: true });
global.window = dom.window;
global.document = window.document;
global.IS_REACT_ACT_ENVIRONMENT = true;
after(() => window.close());
const { createRoot } = require('react-dom/client');
const { act } = require('react-dom/test-utils');
const h = React.createElement;

// Compile once, but create fresh service instances and recognition callbacks per test.
const scripts = [
  'services/recognition.ts', 'services/voice-input.ts', 'services/voice-turns.ts',
  'services/voice-commands.ts', 'services/VoiceService.ts', 'components/VoiceCommands.tsx',
  '../app/destination.tsx',
].map(file => {
  const source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
  const { outputText } = ts.transpileModule(source, { fileName: file, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, jsx: ts.JsxEmit.React,
  } });
  return [path.parse(file).name, new vm.Script(outputText, { filename: file })];
});

async function render(t, props = { screen: 'home' }) {
  const engines = [], pushed = [], spoken = [];
  const state = { language: 'ar', speechDialect: 'auto', isHighContrast: false, pendingDestination: '', favorites: [] };
  const store = Object.assign((select = s => s) => select(state), {
    getState: () => state, setState: patch => Object.assign(state, patch),
  });
  const output = { waitForSilence: () => undefined, async synthesize(text) { spoken.push(text); } };
  class SpeechRecognition {
    start() { engines.push(this); this.onstart(); }
    stop() { this.stopped = true; } // Final transcript arrives separately.
    abort() { this.aborted = true; }
  }
  const wrap = ({ children }) => h('div', null, children);
  const deps = {
    react: React, '@baser/navigation': require('../../../.test-build/packages/navigation/src'),
    'react-native': {
      Platform: { OS: 'web' }, View: wrap, StyleSheet: { create: styles => styles },
      AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
      TouchableOpacity: ({ accessibilityLabel, onPress, disabled, children }) =>
        h('button', { 'aria-label': accessibilityLabel, onClick: onPress, disabled }, children),
      TextInput: ({ value }) => h('input', { value, readOnly: true }),
      FlatList: React.forwardRef(({ data, keyExtractor, renderItem, ListEmptyComponent }, ref) => {
        React.useImperativeHandle(ref, () => ({ scrollToOffset() {}, scrollToIndex() {} }));
        return data.length ? h('ul', null, data.map((item, index) =>
          h('li', { key: keyExtractor(item, index) }, renderItem({ item, index })))) : ListEmptyComponent;
      }),
    },
    'expo-router': { useRouter: () => ({ push: url => pushed.push(url) }), useFocusEffect: cb => React.useEffect(cb, [cb]),
      useLocalSearchParams: () => ({}) },
    '@expo/vector-icons/Ionicons': () => null, 'field-mode': { campusWeb: true },
    useNavigationStore: { useNavigationStore: store }, HapticsService: { trigger() {} },
    SupabaseService: { getNavigationPoints: async () => props.directory },
    BlindInterface: { getInterfaceTheme: () => ({}), ScreenShell: wrap, SignalGlyph: () => null,
      StatusPill: ({ text }) => text, StatePanel: ({ title }) => title, surfaceStyle: () => ({}) },
    Typography: { AppText: wrap },
    'voice-output': output,
    'voice-catalog': {
      useVoiceCatalog: { getState: () => ({ voices: [], selected: 'device', rate: 1 }) },
      async loadVoices() {}, clipFor: () => undefined,
    },
  };
  for (const [name, script] of scripts) {
    deps[name] = {};
    script.runInNewContext({
      exports: deps[name], require: id => deps[id.startsWith('.') ? path.basename(id) : id],
      window, document, SpeechRecognition, AbortController, setTimeout, clearTimeout, console,
    });
  }
  const root = createRoot(document.querySelector('main'));
  t.after(async () => { await act(async () => root.unmount()); });
  await act(async () => root.render(props.directory ? h(deps.destination.default) : h(deps.VoiceCommands.VoiceCommands, props)));
  const press = label => act(async () => {
    const button = [...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === label);
    assert.ok(button, 'Missing button ' + label);
    button.click();
  });
  return { press, engines, pushed, spoken, output, voice: deps.VoiceService.default };
}

function result(callback, transcript, isFinal) {
  return act(async () => callback({ results: [Object.assign([{ transcript }], { isFinal })] }));
}

// Put the related building ahead of the faculty to catch accidental reliance on directory order.
const directory = [
  { id: 'building-c', name_ar: 'مبنى ج بكلية التربية', name_en: 'Building C, Faculty of Education' },
  { id: 'arts', name_ar: 'كلية الآداب', name_en: 'Faculty of Arts' },
  { id: 'education', name_ar: 'كلية التربية', name_en: 'Faculty of Education' },
];

function checkEducationResults({ spoken, pushed }) {
  const names = Array.from(document.querySelectorAll('li'), row => row.querySelector('button').getAttribute('aria-label'));
  assert.deepEqual(names, ['كلية التربية', 'مبنى ج بكلية التربية']);
  assert.match(spoken.at(-1), /كلية التربية/);
  assert.doesNotMatch(spoken.at(-1), /مبنى ج/);
  assert.doesNotMatch(spoken.join(' '), /لا توجد نتائج/);
  assert.deepEqual(pushed, []);
}

for (const transcript of ['كلية التربية', 'البحث بالصوت، كلية التربية', 'وكلية التربية']) {
  test('destination voice search displays and announces the exact faculty first for ' + transcript, async t => {
    const ui = await render(t, { directory });
    await ui.press('البحث بالصوت');
    await result(ui.engines[0].onresult, transcript, true);
    checkEducationResults(ui);
  });
}

test('a voice search submitted before the directory loads announces the matching faculty once ready', async t => {
  let release;
  const ui = await render(t, { directory: new Promise(resolve => { release = resolve; }) });
  await ui.press('البحث بالصوت');
  await result(ui.engines[0].onresult, 'كلية التربية', true);
  assert.equal(document.querySelector('input').value, 'كلية التربية');
  await act(async () => release(directory));
  checkEducationResults(ui);
});

test('a repeated final segment matches the faculty and preserves navigation between results', async t => {
  const ui = await render(t, { directory });
  await ui.press('البحث بالصوت');
  const segment = text => Object.assign([{ transcript: text }], { isFinal: true });
  await act(async () => ui.engines[0].onresult({ results: [segment('كلية التربية'), segment('كليه التربيه')] }));
  checkEducationResults(ui);
  assert.equal(document.querySelector('input').value, 'كلية التربية');
  await ui.press('البحث بالصوت');
  await result(ui.engines[1].onresult, 'التالية', true);
  assert.match(ui.spoken.at(-1), /مبنى ج بكلية التربية/);
});

test('a longer unmatched faculty name prompts a retry without selecting the shorter name', async t => {
  const ui = await render(t, { directory });
  await ui.press('البحث بالصوت');
  await act(async () => ui.engines[0].onresult({ results: [Object.assign([
    { transcript: 'كلية التربية الرياضية' }, { transcript: 'كلية التربية' },
  ], { isFinal: true })] }));
  assert.equal(document.querySelectorAll('li').length, 0);
  assert.match(ui.spoken.at(-1), /قل اسم المكان/);
  assert.deepEqual(ui.pushed, []);
});

test('preview and manual finish wait for the final words before acting', async t => {
  const { press, engines, pushed, spoken } = await render(t);
  await press('أمر صوتي');
  const engine = engines[0];
  assert.equal(engine.interimResults, true);
  await result(engine.onresult, 'ساعدني', false);
  assert.match(document.body.textContent, /ساعدني/);
  await press('انتهيت من الكلام');
  assert.equal(engine.stopped, true);
  assert.deepEqual(pushed, []);
  assert.deepEqual(spoken, []);
  await result(engine.onresult, 'أين أنا', true);
  assert.deepEqual(pushed, ['/where-am-i']);
});

test('cancel clears the preview and stale speech cannot hijack a later press', async t => {
  const { press, engines, pushed } = await render(t);
  await press('أمر صوتي');
  const stale = engines[0].onresult;
  await result(stale, 'ساعدني', false);
  assert.match(document.body.textContent, /ساعدني/);
  await press('جارٍ الاستماع… اضغط للإلغاء');
  assert.equal(engines[0].aborted, true);
  assert.doesNotMatch(document.body.textContent, /ساعدني/);
  await press('أمر صوتي');
  await result(stale, 'ساعدني', false);
  await result(stale, 'ساعدني', true);
  assert.doesNotMatch(document.body.textContent, /ساعدني/);
  await result(engines[1].onresult, 'حدد موقعي', true);
  assert.deepEqual(pushed, ['/where-am-i']);
});

test('the mic waits for playback to stop and a newer alert wins during the wait', async t => {
  const { press, output, engines, voice, spoken } = await render(t);
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  output.waitForSilence = () => pending;
  await press('أمر صوتي');
  assert.equal(engines.length, 0);
  await act(async () => voice.speak('انتبه'));
  await act(async () => release(true));
  assert.equal(engines.length, 0);
  assert.deepEqual(spoken, ['انتبه']);
  output.waitForSilence = () => Promise.resolve(false);
  await press('أمر صوتي');
  assert.equal(engines.length, 0);
  assert.match(spoken.at(-1), /الميكروفون/);
  output.waitForSilence = () => Promise.resolve(true);
  await press('أمر صوتي');
  assert.equal(engines.length, 1);
});

test('the microphone test echoes a recognized help command without opening the help screen', async t => {
  const { press, engines, pushed, spoken, voice } = await render(t, { screen: 'test' });
  await voice.speak('التعليمات السابقة');
  await press('اختبر الميكروفون');
  await result(engines[0].onresult, 'ساعدني', true);
  assert.match(spoken.at(-1), /ساعدني/);
  assert.deepEqual(pushed, []);
  assert.equal(engines.length, 1);
  await voice.repeatLastInstruction();
  assert.equal(spoken.at(-1), 'التعليمات السابقة');
});

test('one press interrupts a single search reply and starts a fresh command', async t => {
  let voice;
  const ui = await render(t, {screen:'destination', initial:'', places:[],
    search: query => voice.speak(query), choose: () => {}});
  voice = ui.voice;
  let interrupted = false;
  ui.output.synthesize = (_,lang,rate,signal) => new Promise(resolve => {
    signal.addEventListener('abort', () => { interrupted = true; resolve(); });
  });
  await ui.press('البحث بالصوت');
  await result(ui.engines[0].onresult,'كلية التربية',true);
  await ui.press('البحث بالصوت');
  assert.equal(interrupted,true);
  assert.equal(ui.engines.length,2);
  assert.equal(ui.engines[1].aborted,undefined);
});

test('leaving the page interrupts a test readback and clears the transcript', async t => {
  const {press, engines, output} = await render(t, {screen:'test'});
  let echo;
  output.synthesize = (_,lang,rate,signal) => new Promise(resolve => {
    echo = signal;
    signal.addEventListener('abort', () => resolve());
  });
  await press('اختبر الميكروفون');
  await result(engines[0].onresult,'جملة قصيرة للتجربة',true);
  assert.match(document.body.textContent,/جملة قصيرة للتجربة/);
  await act(async () => { window.dispatchEvent(new window.Event('pagehide')); });
  assert.equal(echo.aborted,true);
  assert.doesNotMatch(document.body.textContent,/جملة قصيرة للتجربة/);
});

test('help confirmation stays private and never follows an interim result', async t => {
  let confirmations = 0;
  const { press, engines } = await render(t, { screen: 'emergency', confirm: () => confirmations++ });
  await press('التأكيد بالصوت');
  assert.equal(engines[0].interimResults, false);
  assert.doesNotMatch(document.body.textContent, /انتهيت من الكلام/);
  await result(engines[0].onresult, 'تأكيد طلب المساعدة', false);
  assert.doesNotMatch(document.body.textContent, /تأكيد طلب المساعدة/);
  assert.equal(confirmations, 0);
  await result(engines[0].onresult, 'لا تؤكد طلب المساعدة', true);
  assert.equal(confirmations, 0);
  await press('التأكيد بالصوت');
  await result(engines[1].onresult, 'أكّد طلب المساعدة', true);
  assert.equal(confirmations, 1);
});
