const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');

function load(file,extra={}) {
  const scope={exports:{},setTimeout,clearTimeout,...extra};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(__dirname+'/../src/services/'+file+'.ts','utf8'),
    {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,scope);
  return scope.exports;
}

function native(permission=async()=>({granted:true})) {
  const listeners={}, results=[], starts=[];
  const state={currentState:'active'};
  const engine={isRecognitionAvailable:()=>true,requestPermissionsAsync:permission,getStateAsync:async()=>'inactive',
    start:options=>starts.push(options),abort:()=>{},stop:()=>{}};
  const platform={OS:'android'};
  const emitter={addListener(event,handler){listeners[event]=handler;return {remove(){delete listeners[event];}};}};
  const input=load('voice-input.native',{require(name){
    if (name==='./recognition') return load('recognition');
    return name==='react-native'?{AppState:state,Platform:platform}:{ExpoSpeechRecognitionModule:engine,ExpoSpeechRecognitionModuleEmitter:emitter};
  }});
  async function start(lang='ar', onStart, search, options) {
    const ctrl=new AbortController();
    ctrl.finishSpeech=input.listenOnce(lang,ctrl.signal,result=>results.push(result),onStart,search,options);
    await new Promise(resolve=>setImmediate(resolve));
    return ctrl;
  }
  return {listeners,results,starts,start,state,engine,platform};
}
const result={isFinal:true,results:[{transcript:'أكّد طلب المساعدة'}]};

test('native recognition supplies short local vocabulary and previews only after start',async()=>{
  const session=native(()=>assert.fail('permission already granted'));
  const {listeners,engine,starts,results}=session;
  engine.getPermissionsAsync=async()=>({granted:true});
  const previews=[];
  let stops=0;
  engine.stop=()=>stops++;
  const ctrl=await session.start('ar', undefined, true, {
    screen:'destination', dialect:'ar-EG', onPreview:t=>previews.push(t),
    places:['مبنى أ · الجهة الغربية', 'مبنى أ · الجهة الغربية', 'أ'.repeat(150), ...Array.from({length:70},(_,i)=> 'قاعة '+i)],
  });
  assert.equal(starts[0].lang,'ar-EG');
  assert.equal(starts[0].interimResults,true);
  const hints=starts[0].contextualStrings;
  assert.ok(hints.includes('مبنى أ الجهة الغربية') && hints.includes('التالية'));
  assert.equal(new Set(hints).size,hints.length);
  assert.ok(hints.length<=50 && hints.every(t=>t.length<=60));
  const partial={isFinal:false,results:[{transcript:'مبنى ب'}]};
  const receive=listeners.result;
  receive(partial);
  assert.equal(previews.length,0);
  listeners.start();
  receive(partial); receive(partial);
  ctrl.finishSpeech(); ctrl.finishSpeech();
  assert.equal(stops,1);
  assert.equal(results.length,0);
  receive({isFinal:true,results:[{transcript:'مبنى أ'}]});
  listeners.end();
  receive(partial);
  assert.deepEqual(previews,['مبنى ب']);
  assert.equal(results[0].text,'مبنى أ');
});

test('native no-match, silence and terminal errors never trigger a second abort or a new command',async()=>{
  const session=native();
  let aborts=0;
  session.engine.abort=()=>aborts++;
  for(const [code,expected] of [['nomatch','unclear'],['speech-timeout','empty'],['network','network']]){
    await session.start('ar', undefined, false, {screen:'emergency'});
    assert.equal(session.starts.at(-1).contextualStrings,undefined);
    session.listeners.start();
    const late=session.listeners.result;
    if (code==='nomatch') session.listeners.nomatch();
    else session.listeners.error({error:code});
    late(result);
    session.listeners.end();
    assert.equal(session.results.at(-1).error,expected);
  }
  assert.equal(aborts,0);
});

test('iOS waits for the permission sheet to close and uses a supported Arabic locale in auto mode', async()=>{
  const session=native(async()=>{
    session.state.currentState='inactive';
    return {granted:true};
  });
  session.platform.OS='ios';
  let changed;
  session.state.addEventListener=(_,fn)=>{
    changed=fn;
    return {remove(){changed=undefined;}};
  };
  session.engine.getSupportedLocales=async()=>({locales:['ar-EG','en-US']});
  await session.start('ar',undefined,true,{screen:'home',dialect:'auto'});
  assert.equal(session.starts.length,0);
  assert.equal(session.results.length,0);
  session.state.currentState='active';
  changed('active');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(changed,undefined);
  assert.equal(session.starts[0].lang,'ar-EG');
  assert.equal(session.starts[0].iosTaskHint,'search');
  session.listeners.end();
});

test('native recognition requires a fresh start and accepts one final result per press',async()=>{
  const {listeners,results,starts,start}=native();
  await start();
  assert.equal(starts[0].lang,'ar-SA');
  assert.equal(starts[0].continuous,false);
  const late=listeners.result;
  late(result);
  listeners.start();
  late({...result,isFinal:false});
  assert.equal(results.length,0);
  late(result);
  assert.equal(results[0].text,'أكّد طلب المساعدة');
  listeners.end();
  assert.equal(Object.keys(listeners).length,0);
  const second=await start('en');
  assert.equal(starts[1].lang,'en-US');
  late(result);
  second.abort();listeners.end();
  assert.equal(results.length,1);
  assert.equal(Object.keys(listeners).length,0);
});

test('native denial, screen exit during permissions, background and unavailable module never send voice commands',async()=>{
  const denied=native(async()=>({granted:false}));
  await denied.start();
  assert.equal(denied.results[0].error,'denied');
  assert.equal(denied.starts.length,0);
  let release;
  const pending=native(()=>new Promise(resolve=>{release=resolve;}));
  const ctrl=await pending.start();
  ctrl.abort();release({granted:true});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(pending.starts.length,0);
  const bg=native();
  await bg.start();bg.listeners.start();bg.state.currentState='background';bg.listeners.result(result);
  assert.equal(bg.results[0].error,'unavailable');bg.listeners.end();
  const absent=load('voice-input.native',{require(name){if(name==='./recognition') return load('recognition');if(name==='react-native')return {};throw Error('not linked');}});
  assert.equal(absent.supportsVoiceInput(),false);
});

const {observeJourney}=load('journey-outcomes');
const idle={analyticsEnabled:true,isGuiding:false,activeRoute:null,currentStepIndex:0,routeError:'',deviationCount:0};
const running={...idle,activeRoute:{id:'secret-route'},activeNetwork:{id:'secret-place'},isGuiding:true};
test('analytics emits one minimal terminal outcome and ignores previews and arrival cleanup',()=>{
  let now=0;
  const sent=[];
  const track=observeJourney(data=>sent.push(data),()=> 'one-time',()=>now);
  track(idle,idle);track(running,idle);
  const last={...running,currentStepIndex:3};track(last,running);
  assert.equal(sent.length,0);
  now=63000;
  const done={...last,isGuiding:false};track(done,last);track(idle,done);
  assert.deepEqual(JSON.parse(JSON.stringify(sent)),[{attempt_id:'one-time',journey_mode:'campus',result:'arrived',elapsed_seconds:63,step_count:4}]);
});

test('analytics honors opt-out, no mid-trip enrollment, and separates interruption causes',()=>{
  const sent=[],track=observeJourney(data=>sent.push(data),()=> 'id');
  const off={...running,analyticsEnabled:false};
  track(off,idle);track(running,off);track(idle,running);
  track(running,idle);track(off,running);track(idle,off);
  assert.equal(sent.length,0);
  for(const [result,end] of [['cancelled',idle],['location',{...running,isGuiding:false,deviationCount:1,routeError:'lost'}],
    ['availability',{...running,isGuiding:false,routeError:'closed'}]]) {
    track(running,idle);track(end,running);assert.equal(sent.at(-1).result,result);
  }
});

test('rapid restart drains a delayed native end before arming a new command',async()=>{
  const session=native();
  const first=await session.start();
  session.listeners.start();
  first.abort();
  await session.start();
  assert.equal(session.starts.length,1);
  session.listeners.end();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(session.starts.length,2);
  session.listeners.start();session.listeners.result(result);
  assert.equal(session.results.length,1);
  session.listeners.end();
});

test('consent is disabled immediately and not silently enabled if storage fails', async()=>{
  let enabled=true;
  const useNavigationStore={setState:state=>{enabled=state.analyticsEnabled;}};
  const service=load('navigation-preferences',{require(name){
    if(name==='react-native')return {Platform:{OS:'ios'}};
    if(name==='expo-secure-store')return {setItemAsync:async()=>{throw Error('full');}};
    return {useNavigationStore};
  }});
  await assert.rejects(service.saveAnalyticsConsent(false),/full/);
  assert.equal(enabled,false);
  await assert.rejects(service.saveAnalyticsConsent(true),/full/);
  assert.equal(enabled,false);
});

test('speech dialect survives a restart, with no transcript in saved preferences',async()=>{
  let raw, change;
  async function open() {
    const state={language:'ar',speechDialect:'auto',pendingDestination:'المكتبة'};
    const useNavigationStore={setState:patch=>Object.assign(state,patch),subscribe:fn=>{change=fn;}};
    const service=load('navigation-preferences',{require(name){
      if (name==='react-native') return {Platform:{OS:'ios'}};
      if (name==='expo-secure-store') return {
        async getItemAsync(key){return key.includes('settings') ? raw : null;},
        async setItemAsync(_,value){raw=value;},
      };
      return {useNavigationStore};
    }});
    await service.loadNavigationPreferences();
    return state;
  }
  const original=await open();
  change({...original,speechDialect:'ar-EG'},original);
  await new Promise(resolve=>setImmediate(resolve));
  assert.doesNotMatch(raw,/المكتبة/);
  assert.equal((await open()).speechDialect,'ar-EG');
  raw=JSON.stringify({speechDialect:'invalid'});
  assert.equal((await open()).speechDialect,'auto');
});

test('native speech reports the actual service failure instead of generic unavailability',async()=>{
  for(const [error,expected] of [['network','network'],['service-not-allowed','denied'],['audio-capture','microphone'],['language-not-supported','language'],['no-speech','empty']]){
    const session=native();
    await session.start();
    session.listeners.error({error});
    session.listeners.end();
    assert.equal(session.results[0].error,expected,error);
    assert.equal(session.results.length,1);
  }
});

test('native input distinguishes a busy recognizer and does not activate stale callbacks',async()=>{
  const session=native();
  const ctrl=await session.start('ar',()=>assert.fail('stale start'));
  const late=session.listeners.start;
  ctrl.abort();
  session.listeners.end();
  late();
  await session.start();
  session.listeners.error({error:'busy'});
  session.listeners.end();
  assert.equal(session.results[0].error,'busy');
});

test('native requests alternate transcripts only for searches and ignores duplicate starts',async()=>{
  const session=native();
  let count=0;
  await session.start('ar',()=>count++,true);
  assert.equal(session.starts[0].maxAlternatives,3);
  session.listeners.start();
  session.listeners.start();
  assert.equal(count,1);
  const event={isFinal:true,results:[{transcript:'كلية المهندسة'},{transcript:'كلية الهندسة'}]};
  session.listeners.result(event);
  session.listeners.end();
  assert.equal(session.results[0].alternatives[0],'كلية الهندسة');
  await session.start();
  assert.equal(session.starts[1].maxAlternatives,1);
  session.listeners.start();
  session.listeners.result(event);
  session.listeners.end();
  assert.equal(session.results[1].alternatives,undefined);
});
