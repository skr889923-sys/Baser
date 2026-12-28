const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function service(file, globals = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../src/services', file + '.ts'), 'utf8');
  const context = { exports: {}, require: () => require('../../../.test-build/packages/navigation/src'),
    setTimeout, clearTimeout, ...globals };
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, context);
  return context.exports;
}
const { parseCommand, destinationText } = service('voice-commands');

test('Voice search preserves names while matching spelling, vowels and Arabic digits', () => {
  assert.equal(parseCommand('أُريدُ الذهابَ إلى   المكتبة المركزية؟', 'home').query, 'المكتبة المركزية');
  assert.equal(parseCommand('Take me to Room 3.', 'home').query, 'Room 3');
  assert.equal(parseCommand('Go to the library.', 'home').query, 'library');
  assert.equal(parseCommand('قاعة ١٢', 'destination').query, 'قاعة ١٢');
  assert.equal(destinationText('قَاعَة ١٢'), destinationText('قاعه 12'));
  assert.equal(parseCommand('نص غير مفهوم', 'home').kind, 'unknown');
  assert.equal(parseCommand('أين أنا؟', 'home').kind, 'locate');
});

test('Trip commands are explicit and scoped to active navigation', () => {
  for (const [input, kind] of [['أَعِد التعليمات', 'repeat'], ['كم تبقّى للوصول؟', 'remaining'],
    ['أوقف الرحلة', 'stop'], ['Stop navigation.', 'stop'], ['كم باقي؟', 'remaining']]) {
    assert.equal(parseCommand(input, 'navigation').kind, kind);
  }
  assert.equal(parseCommand('لا توقف الرحلة', 'navigation').kind, 'unknown');
  assert.equal(parseCommand('أوقف الرحلة', 'home').kind, 'unknown');
});

test('Only a separate explicit confirmation on the help screen can submit', () => {
  for (const screen of ['home', 'navigation', 'destination']) {
    for (const input of ['أحتاج إلى مساعدة', 'يحتاج الى مساعده', 'أنا أحتاج مساعدة', 'ساعدني', 'I need help']) {
      assert.equal(parseCommand(input, screen).kind, 'help');
      assert.equal(parseCommand(input, 'emergency').kind, 'unknown');
    }
    assert.notEqual(parseCommand('لا أحتاج إلى مساعدة', screen).kind, 'help');
    assert.notEqual(parseCommand('أكّد طلب المساعدة', screen).kind, 'confirm');
  }
  for (const input of ['نعم', 'لا تؤكد طلب المساعدة', 'لا، تأكيد طلب المساعدة', 'I need help', 'أحتاج إلى مساعدة أكّد طلب المساعدة', 'yes']) {
    assert.equal(parseCommand(input, 'emergency').kind, 'unknown');
  }
  for (const input of ['أكِّد طلب المساعدة', 'تأكيد طلب المساعدة.', 'Confirm help request']) {
    assert.equal(parseCommand(input, 'emergency').kind, 'confirm');
  }
});

function mockInput() {
  let engine, timeout;
  const results = [];
  const controller = new AbortController();
  class Engine {
    start() { engine = this; }
    abort() { this.aborted = true; }
  }
  const input = service('voice-input', { webkitSpeechRecognition: Engine, setTimeout: fn => { timeout = fn; }, clearTimeout() {} });
  input.listenOnce('ar', controller.signal, result => results.push(result));
  return { engine, results, controller, timeout };
}

test('One final recognition per press, ignoring interim and duplicate callbacks', () => {
  const { engine, results } = mockInput();
  assert.equal(engine.lang, 'ar-SA');
  assert.equal(engine.continuous, false);
  const result = engine.onresult;
  const reply = isFinal => result({ results: [{ isFinal, 0: { transcript: 'أين أنا' } }] });
  reply(false);
  assert.equal(results.length, 0);
  reply(true);
  reply(true);
  assert.equal(results.length, 1);
  assert.equal(results[0].text, 'أين أنا');
  assert.equal(engine.aborted, true);
});

test('Cancellation, timeout and denial prevent late emergency confirmations', () => {
  for (const mode of ['cancel', 'timeout', 'denied']) {
    const { controller, engine, results, timeout } = mockInput();
    const reply = engine.onresult;
    if (mode === 'cancel') controller.abort();
    else if (mode === 'timeout') timeout();
    else engine.onerror({ error: 'not-allowed' });
    reply({ results: [{ isFinal: true, 0: { transcript: 'تأكيد طلب المساعدة' } }] });
    assert.equal(results.length, mode === 'cancel' ? 0 : 1);
    assert.equal(results[0]?.error, mode === 'cancel' ? undefined : mode === 'timeout' ? 'empty' : 'denied');
    assert.equal(engine.aborted, true);
  }
  assert.equal(service('voice-input').supportsVoiceInput(), false);
});

test('dialect and recovery utterances never confirm or submit a request', () => {
  for (const [text, kind] of [['أحس إني ضعت','lost'],['أنا تايه','lost'],['بلّغ عن عائق','report'],
    ['فيه درج بالطريق؟','stairs'],['I am lost','lost'],['Report an obstacle','report'],['Are there stairs?','stairs']]) {
    assert.equal(parseCommand(text,'navigation').kind,kind);
    assert.equal(parseCommand(text,'emergency').kind,'unknown');
  }
  assert.equal(parseCommand('لا تبلغ عن عائق','navigation').kind,'unknown');
  assert.equal(parseCommand('أبغى أروح المكتبة','home').query,'المكتبة');
  assert.equal(parseCommand('عايز أروح المكتبة','home').query,'المكتبة');
});

test('browser microphone does not announce listening before recognition starts or after cancellation',()=>{
  let engine,started=0;
  class Engine {start(){engine=this;}abort(){}}
  const controller=new AbortController();
  service('voice-input',{SpeechRecognition:Engine,setTimeout,clearTimeout})
    .listenOnce('ar',controller.signal,()=>assert.fail(),()=>started++);
  const startedEvent=engine.onstart;
  assert.equal(started,0);
  startedEvent();
  assert.equal(started,1);
  controller.abort();
  startedEvent();
  assert.equal(started,1);
  assert.equal(engine.onstart,null);
});

test('recognition errors distinguish speech service, microphone, permissions and silence',()=>{
  for (const [error,expected] of [['network','network'],['audio-capture','microphone'],['language-not-supported','language'],['not-allowed','denied'],['no-speech','empty']]){
    const {engine,results}=mockInput();
    engine.onerror({error});
    assert.equal(results.length,1);
    assert.equal(results[0].error,expected);
  }
});

test('web trial follow-up words are contextual and do not trigger emergency actions',()=>{
  for (const [text,kind] of [['اللي بعدها','next'],['اللي قبلها','previous'],['وقف الاستماع','finish']]){
    assert.equal(parseCommand(text,'destination').kind,kind);
    assert.equal(parseCommand(text,'emergency').kind,'unknown');
  }
});

test('web combines finalized segments without executing partial or negated input',()=>{
  const {engine,results}=mockInput();
  const result=engine.onresult;
  const part=(transcript,isFinal=true)=>({0:{transcript},isFinal});
  result({results:[part('ابحث عن'),part('كلية',false)]});
  assert.equal(results.length,0);
  result({results:[part('ابحث عن'),part('كلية التربية')]});
  assert.equal(results[0]?.text,'ابحث عن كلية التربية');
  assert.equal(parseCommand('لا تعيد حساب المسار','walk').kind,'unknown');
});

test('natural search and GPS requests stay scoped to the intended screens',()=>{
  for(const ask of ['يا بصير، ودّيني لكلية التربية','خذني إلى كلية التربية لو سمحت','عايز أروح لكلية التربية','ابحث لي عن كلية التربية','من فضلك، روح إلى كلية التربية']){
    assert.equal(parseCommand(ask,'home').query,'كلية التربية',ask);
    assert.equal(parseCommand(ask,'emergency').kind,'unknown');
  }
  for(const [text,kind] of [['أعد حساب المسار','reroute'],['غير الطريق','reroute'],['كم باقي على الوجهة','remaining'],['كرر','repeat'],['وقف الرحلة','stop']]){
    assert.equal(parseCommand(text,'walk').kind,kind,text);
    assert.equal(parseCommand(text,'emergency').kind,'unknown');
  }
  assert.equal(parseCommand('افتح النتيجة الثانية','destination').kind,'openSecond');
  assert.equal(parseCommand('افتحها','destination').kind,'open');
  assert.equal(parseCommand('التانيه','destination').kind,'second');
});

test('spoken letters and campus point numbers match the written directory',()=>{
  const {directoryKey}=service('voice-commands');
  assert.equal(directoryKey('مبنى جيم كلية التربية'),directoryKey('مبنى ج بكلية التربية'));
  assert.equal(directoryKey('البوابة الرئيسية النقطة الثانية'),directoryKey('البوابة الرئيسية · نقطة ٢'));
  assert.notEqual(directoryKey('مبنى أ'),directoryKey('مبنى ب'));
});
