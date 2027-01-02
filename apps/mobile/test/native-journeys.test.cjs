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
    start:options=>starts.push(options),abort:()=>{}};
  const emitter={addListener(event,handler){listeners[event]=handler;return {remove(){delete listeners[event];}};}};
  const input=load('voice-input.native',{require(name){
    if (name==='./recognition') return load('recognition');
    return name==='react-native'?{AppState:state}:{ExpoSpeechRecognitionModule:engine,ExpoSpeechRecognitionModuleEmitter:emitter};
  }});
  async function start(lang='ar', onStart, search) {
    const ctrl=new AbortController();
    input.listenOnce(lang,ctrl.signal,result=>results.push(result),onStart,search);
    await new Promise(resolve=>setImmediate(resolve));
    return ctrl;
  }
  return {listeners,results,starts,start,state};
}
const result={isFinal:true,results:[{transcript:'أكّد طلب المساعدة'}]};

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
