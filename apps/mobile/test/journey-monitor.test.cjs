const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const vm = require('node:vm');
const nav = require('../../../.test-build/packages/navigation/src');

function trip(warningAt = -1) {
  const messages = [];
  const check = { checkActive: async()=>{} };
  const services = {
    '../services/NavigationService': {speakStep: step => messages.push(step.id),triggerHaptic(){},
      announceArrival:()=>messages.push('arrival'),announceDeviation:()=>messages.push('lost')},
    '../services/VoiceService': {speak:()=>messages.push('warning')},
    '../services/CampusNetworkService':check,
  };
  const scope={exports:{},setTimeout,clearTimeout,require(id) {
    if(id==='zustand')return require('zustand');
    if(id==='@baser/navigation')return nav;
    return {default:services[id]};
  }};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(__dirname+'/../src/store/useNavigationStore.ts','utf8'),
    {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,scope);
  const state=scope.exports.useNavigationStore.getState;
  const route={id:'network:test',status:'active',start_point_id:'a',end_point_id:'c',distance_meters:40,
    has_stairs:false,wheelchair_accessible:true,visually_impaired_friendly:true};
  const steps=['a','b'].map((id,i)=>({id,from_point_id:id,to_point_id:i?'c':'b',step_order:i+1,route_id:route.id,
    distance_meters:20,direction:'straight',instruction_ar:'تقدم',instruction_en:'Proceed',warning_level:i===warningAt?'caution':'none',haptic_pattern:'continue'}));
  const start=()=>state().startNavigation(route,steps,{id:'c'},{id:'test'});
  assert.ok(start());
  return {state,check,messages,start};
}

test('late responses cannot advance a suspended, paused or restarted trip',async()=>{
  for (const action of ['suspendChecks','pauseForLocation','restart']) {
    const {state,check,messages,start}=trip();
    let finish;
    check.checkActive=()=>new Promise(resolve=>{finish=resolve;});
    const pending=state().nextStep();
    if(action==='restart'){state().stopNavigation();start();}else state()[action]();
    finish();await pending;
    assert.equal(state().currentStepIndex,0);
    assert.equal(state().isCheckingRoute,false);
    assert.ok(!messages.includes('b'));
  }
});

test('availability failure stops guidance and cannot be mistaken for arrival',async()=>{
  const {state,check,messages}=trip();
  await state().nextStep();
  check.checkActive=async()=>{throw Error('closed');};
  await state().checkRoute();
  await state().nextStep();
  assert.equal(state().isGuiding,false);
  assert.ok(state().routeError);
  assert.deepEqual(messages,['a','b','warning']);
});

test('pilot ignores a fix lost during a check and concurrent presses advance only once',async()=>{
  const {state,messages}=trip();
  let near = true;
  const pending = state().advancePilot(()=>near);
  near = false;
  await pending;
  assert.equal(state().currentStepIndex,0);
  await Promise.all([state().nextStep(),state().nextStep()]);
  assert.deepEqual(messages,['a','b']);
  await state().nextStep();
  assert.deepEqual(messages,['a','b','arrival']);
});

test('pilot never crosses a warning or confirms arrival',async()=>{
  for (const warningAt of [0,1]) {
    const {state}=trip(warningAt);
    await state().advancePilot(()=>true);
    assert.equal(state().currentStepIndex,0);
  }
  const {state}=trip();
  await state().advancePilot(()=>true);
  assert.equal(state().currentStepIndex,1);
  await state().advancePilot(()=>true);
  assert.equal(state().isGuiding,true);
});
