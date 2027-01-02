const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function service(file, globals = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../src/services', file + '.ts'), 'utf8');
  const context = { exports: {}, require: name => name==='./recognition' ? service('recognition',globals) : require('../../../.test-build/packages/navigation/src'),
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
  for (const [error,expected] of [['network','network'],['audio-capture','microphone'],['language-not-supported','language'],['not-allowed','denied'],['no-speech','empty'],['speech-timeout','empty']]){
    const {engine,results}=mockInput();
    engine.onerror({error});
    assert.equal(results.length,1);
    assert.equal(results[0].error,expected);
  }
});

test('Arabic speech follows the selected dialect even on a device with a different display language', () => {
  const {recognitionLocale} = service('recognition', {navigator:{language:'en-US', languages:['en-US','ar_EG']}});
  assert.equal(recognitionLocale('ar','auto'), 'ar-EG');
  assert.equal(recognitionLocale('ar','ar-SA'), 'ar-SA');
  assert.equal(recognitionLocale('en','ar-EG'), 'en-US');
  assert.equal(recognitionLocale('ar','auto',['en-US','ar-SA']), 'ar-SA');
  assert.equal(recognitionLocale('ar','ar-EG',['en-US','ar-SA']), 'ar-EG');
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

test('web previews the complete phrase, and finishing capture still waits for the engine correction', () => {
  let mic, stops=0, processing=0;
  class Engine {
    start() { mic=this; this.onstart(); }
    stop() { stops++; }
    abort() {}
  }
  const previews=[], replies=[];
  const input=service('voice-input',{SpeechRecognition:Engine});
  const done=input.listenOnce('ar',new AbortController().signal, r=>replies.push(r),undefined,true,{
    dialect:'ar-EG', onPreview:t=>previews.push(t), onProcessing:()=>processing++,
  });
  assert.equal(mic.interimResults,true);
  assert.equal(mic.lang,'ar-EG');
  const part=(transcript,isFinal=true)=>({0:{transcript},isFinal});
  const receive=mic.onresult;
  receive({results:[part('ابحث عن'),part('الكلية',false)]});
  assert.deepEqual(previews,['ابحث عن الكلية']);
  done();
  done();
  assert.equal(stops,1);
  assert.equal(processing,1);
  assert.equal(replies.length,0);
  receive({results:[part('ابحث عن'),part('المكتبة')]});
  assert.equal(replies[0].text,'ابحث عن المكتبة');
  receive({results:[part('متأخر',false)]});
  assert.equal(previews.length,1);
});

test('a late speaker gets time to finish, but repeated drafts cannot keep the mic open or become commands', () => {
  let now=0, mic, timer, deadline;
  const replies=[];
  class Engine {
    start(){ mic=this; this.onstart(); }
    abort(){ this.aborted=true; }
  }
  const input=service('voice-input',{
    SpeechRecognition:Engine, Date:{now:()=>now},
    setTimeout(fn,ms){timer=fn;deadline=now+ms;return fn;},
    clearTimeout(fn){if(timer===fn) timer=undefined;},
  });
  input.listenOnce('ar',new AbortController().signal,r=>replies.push(r),undefined,false,{onPreview(){}});
  assert.equal(deadline,12000);
  now=11000;
  mic.onspeechstart();
  assert.equal(deadline,20000);
  const receive=mic.onresult;
  now=19000;
  receive({results:[{0:{transcript:'أوقف الرحلة'},isFinal:false}]});
  assert.equal(deadline,20000);
  mic.onspeechend();
  assert.equal(deadline,24000);
  timer();
  receive({results:[{0:{transcript:'أوقف الرحلة'},isFinal:true}]});
  assert.equal(mic.aborted,true);
  assert.equal(replies.length,1);
  assert.equal(replies[0].error,'unclear');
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

test('common Egyptian and Gulf speech works on home and in the directory',()=>{
  for (const input of ['أنا عايز أروح كلية الهندسة','أريد أن أذهب إلى كلية الهندسة','كلية الهندسة','أبغى اروح لكلية الهندسة','يا بصير، ودّيني لكليّة الهندسة لو سمحت']) {
    for (const context of ['home','destination']) assert.equal(directory(input,context),'كليه الهندسه',input);
  }
  function directory(input,context){return destinationText(parseCommand(input,context).query || '');}
  for(const phrase of ['أنا فين؟','أنا وين؟','فين أنا']) assert.equal(parseCommand(phrase,'home').kind,'locate');
  assert.equal(parseCommand('وديني للهندسة','home').query,'الهندسة');
  assert.equal(parseCommand('أنا مش عايز أروح كلية الهندسة','home').kind,'unknown');
  assert.equal(parseCommand('لا تفتح النتيجة الثانية','destination').kind,'search');
});

test('result ordinals and follow-up commands are scoped to the current screen',()=>{
  for (const [phrase,expected] of [['افتح النتيجة رقم اتنين','openSecond'],['افتح ثاني نتيجة','openSecond'],
    ['النتيجة رقم واحد','first'],['افتح أول نتيجة','openFirst'],['Open the second result','openSecond'],['open the result','open']]){
    assert.equal(parseCommand(phrase,'destination').kind,expected,phrase);
    assert.equal(parseCommand(phrase,'emergency').kind,'unknown');
  }
  for (const context of ['navigation','walk']){
    for(const [phrase,expected] of [['فاضل كام متر؟','remaining'],['كم باقي لي على الوصول؟','remaining'],['وقف الرحلة','stop'],['كرر','repeat'],['عيد التعليمات','repeat']]){
      assert.equal(parseCommand(phrase,context).kind,expected,phrase);
      assert.equal(parseCommand('لا '+phrase,context).kind,'unknown');
    }
  }
  assert.equal(parseCommand('إعادة حساب المسار','walk').kind,'reroute');
  assert.equal(parseCommand('إعادة حساب المسار','navigation').kind,'unknown');
});

test('directory resolves spoken variants without conflating gates and building letters',()=>{
  const {directoryKey:key,directoryRank:rank}=service('voice-commands');
  for(const gate of ['البوابة الرئيسية رقم اتنين','البوابة الرئيسية النقطة رقم ٢','البوابه الرئيسيه النقطه التانيه']){
    assert.equal(key(gate),key('البوابة الرئيسية · نقطة 2'),gate);
    assert.notEqual(key(gate),key('البوابة الرئيسية · نقطة 1'));
  }
  assert.equal(key('Main gate point two'),key('Main Gate · Point 2'));
  const score=(query,name)=>rank(key(query),[key(name)],key(name));
  for(const phrase of ['كليه هندسه','الهندسة','هندسه','كلية الهندسة']){
    assert.ok(score(phrase,'كلية الهندسة')>score(phrase,'ورش ومعمل كلية الهندسة'),phrase);
    assert.ok(score(phrase,'كلية الهندسة')>0);
  }
  assert.equal(score('مبنى جيم كلية التربية','مبنى ب بكلية التربية'),0);
});

test('a missing final segment cannot turn a partial phrase into a command',()=>{
  const {engine,results}=mockInput();
  engine.onresult({results:[{isFinal:true},{isFinal:true,0:{transcript:'أكّد طلب المساعدة'}}]});
  assert.equal(results[0]?.error,'empty');
});

test('search can request alternative names but never combines different hypotheses',()=>{
  let engine;
  class Engine {start(){engine=this;}abort(){}}
  const results=[];
  const serviceApi=service('voice-input',{SpeechRecognition:Engine,navigator:{language:'ar-EG'}});
  const start=(search)=>serviceApi.listenOnce('ar',new AbortController().signal,r=>results.push(r),undefined,search);
  const part={isFinal:true,length:2,0:{transcript:'كلية المهندسة'},1:{transcript:'كلية الهندسة'}};
  start(true);
  engine.onresult({results:[part]});
  assert.equal(engine.lang,'ar-EG');
  assert.equal(engine.maxAlternatives,3);
  assert.equal(results[0].text,'كلية المهندسة');
  assert.equal(results[0].alternatives?.[0],'كلية الهندسة');
  start(false);
  engine.onresult({results:[part]});
  assert.equal(engine.maxAlternatives,1);
  assert.equal(results[1].alternatives,undefined);
  start(true);
  engine.onresult({results:[part,part]});
  assert.equal(results[2].alternatives,undefined);
});

test('only a single exact directory name can rescue an unmatched search',()=>{
  const {directoryKey:key,alternativeName}=service('voice-commands');
  const names=['كلية الهندسة','كلية التربية','مبنى ب بكلية الآداب · نقطة 2'].map(n=>[key(n)]);
  const choose=(alternatives,query='كلية المهندسة')=>alternativeName(query,alternatives,names);
  assert.equal(choose(['افتح الثانية','وديني لكلية الهندسة']),'كلية الهندسة');
  assert.equal(choose(['كلية التربية','كلية الهندسة']),undefined);
  assert.equal(choose(['افتح الثانية','أوقف الرحلة','أكّد طلب المساعدة','الهندسة']),undefined);
  assert.equal(choose(['كلية الهندسة'],'لا أريد كلية الهندسة'),undefined);
  assert.equal(choose(['مبنى ب بكلية الآداب · نقطة 2'],'مبنى ب بكلية الأدب نقطة 1'),undefined);
});

test('a spoken preposition does not hide campus services from search',()=>{
  for (const name of ['ورش ومعمل كلية الهندسة','أقسام العلوم الأساسية','وحدة ضمان الجودة','كشك كلية التربية','موقف سيارات الإطفاء','البنك الأهلي المصري','الإدارة العامة']){
    assert.equal(parseCommand('وديني ل'+name,'home').query,name);
  }
});

test('search matches public sides even without saying "side", never the opposite location',()=>{
  const {publicPoint}=require('../../../.test-build/packages/navigation/src');
  const {directoryKey:key,directoryRank:rank,alternativeName}=service('voice-commands');
  for(const [ar,en,phrases] of [
    ['البوابة الرئيسية','Main Gate',['البوابة الرئيسية الغربية','البوابه الرئيسيه رقم اتنين','Main Gate west','Main gate point two']],
    ['مبنى ب بكلية الآداب','Faculty of Arts, Building B',['مبنى ب كلية الآداب الشمالية الشرقية','مبنى باء بكلية الآداب النقطة الثانية']],
    ['قسم النبات والميكروبيولوجيا بكلية العلوم','Botany and Microbiology, Faculty of Science',['قسم النبات والميكروبيولوجيا بكلية العلوم الجنوبية']],
  ]){
    const names=[1,2].map(n=>{
      const p=publicPoint({name_ar:ar+' · نقطة '+n,name_en:en+' · Point '+n});
      assert.doesNotMatch(p.name_ar,/نقطة|\d/);
      return [key(p.name_ar),key(p.name_en)];
    });
    for(const phrase of phrases){
      assert.ok(rank(key(phrase),names[1],'')>0,phrase);
      assert.equal(rank(key(phrase),names[0],''),0,phrase);
    }
    assert.equal(alternativeName(phrases[0], [names[0][0]], names),undefined);
  }
});
