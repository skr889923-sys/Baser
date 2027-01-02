const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');
const nav=require('../../../.test-build/packages/navigation/src');
const source=ts.transpileModule(readFileSync(require('node:path').join(__dirname,'../src/services/gps-session.ts'),'utf8'),{
  compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}
}).outputText;
function directory(){
  const points=['A','B','C'].map((id,i)=>({id,name_ar:id,name_en:id,latitude:0,longitude:i*0.00045,is_active:true,is_hazard:false,is_accessible:true}));
  const routes=['A','B'].map((id,i)=>({id,start_point_id:id,end_point_id:points[i+1].id,distance_meters:50,status:'active',
    wheelchair_accessible:true,visually_impaired_friendly:true,has_stairs:false}));
  const steps=routes.map(r=>({id:r.id,route_id:r.id,step_order:1,distance_meters:50,from_point_id:r.start_point_id,to_point_id:r.end_point_id,
    warning_level:'none',direction:'straight',haptic_pattern:'continue',instruction_ar:'إلى',instruction_en:'To'}));
  return {points,routes,steps};
}
const graph=d=>nav.walkDirectory(d,'safe_accessible');
test('GPS route is directed, anchored to a distinct point, and limited to coverage',()=>{
  const g=graph(directory());
  assert.deepEqual(g.locate([0,0],5,'C').targets.map(p=>p.id),['B','C']);
  assert.equal(g.locate([.0009,0],5,'A').start,null);
  assert.equal(g.locate([.0003,0],5,'C').start,null);
  assert.equal(g.locate([.01,0],5,'C'),'outside');
  const d=directory();
  d.points.push({...d.points[0],id:'X',longitude:0.00004});
  assert.equal(graph(d).locate([0,0],5,'C').start,null);
});
test('unsafe, unsuitable, indoor and disconnected steps do not create a walk',()=>{
  for(const change of [d=>d.steps.pop(),d=>d.steps[0].warning_level='caution',d=>d.routes[1].status='closed',
    d=>d.routes[1].visually_impaired_friendly=false,d=>d.points[1].is_hazard=true,d=>d.points[1].floor_id='floor',
    d=>d.points[1].is_accessible=false,d=>d.points[1].longitude=null,d=>d.steps[0].direction='stairs_up']){
    const d=directory();change(d);
    assert.equal(graph(d).locate([0,0],5,'C').start,null);
  }
});
test('checkpoint needs distinct accurate fixes, rejects jumps and drift',()=>{
  const p=graph(directory()).plan('A','C');
  const track=()=>nav.trackMarker(p.start,p.targets[0]);
  const sample=(t,x=.00045,y=0,accuracy=5)=>({timestamp:t,coords:{longitude:x,latitude:y,accuracy}});
  const f=track();
  assert.equal(f(sample(0),0).check,false);
  assert.equal(f(sample(0),1),'duplicate');
  assert.equal(f(sample(1000),1000).check,false);
  assert.equal(f(sample(1100,.00045,0,9),1100).check,false);
  assert.equal(f(sample(2100),2100).check,false);
  assert.equal(f(sample(3100),3100).check,false);
  assert.equal(f(sample(4100),4100).check,true);
  assert.equal(f(sample(4200,0),4200),'jump');
  assert.equal(track()(sample(0,0,.0004),0),'deviation');
  assert.equal(track()(sample(1),11000),'lost');
  assert.equal(track()(sample(1,0,0,11),1),'lost');
  assert.equal(track()(sample(1,NaN),1),'lost');
});
async function trial(data=directory(),end='C',ar=true){
  let now=1000,tick,emit,fail,cleared=0,current;
  const events={},spoken=[];
  const geo={watchPosition(cb,err,options){emit=cb;fail=err;assert.equal(options.maximumAge,0);assert.equal(options.enableHighAccuracy,true);return 0;},
    clearWatch(id){assert.equal(id,0);cleared++;},getCurrentPosition(){}};
  const browser={isSecureContext:true,setInterval(fn){tick=fn;return 1;},clearInterval(){},setTimeout(){},clearTimeout(){},
    addEventListener(k,fn){events[k]=fn;},removeEventListener(k){delete events[k];}};
  const context={exports:{},require:()=>nav,Date:{now:()=>now},window:browser,document:browser,navigator:{onLine:true,geolocation:geo},AbortController};
  vm.runInNewContext(source,context);
  const session=context.exports.gpsSession(end,'safe_accessible',ar,async()=>data,(v,say)=>{current=v;if(say)spoken.push(v.message);});
  session.begin();await new Promise(resolve=>setImmediate(resolve));
  return {session,spoken,events,browser,fail,
    send(x,accuracy=4,y=0){now+=1000;emit({timestamp:now,coords:{latitude:y*.000009,longitude:x*.000009,accuracy}});tick();},
    lapse(ms){now+=ms;tick();},confirm(){session.advance(current.plan.signature,current.index??-1);},
    get view(){return current;},get cleared(){return cleared;}};
}
test('multi-leg walk silently advances on reliable evidence but still requires start and arrival confirmation',async()=>{
  const t=await trial();
  t.send(0,40);assert.equal(t.view.phase,'waiting');
  t.send(0);assert.equal(t.view.phase,'ready');t.confirm();
  for(let i=1;i<=50;i++) {t.send(i);await new Promise(resolve=>setImmediate(resolve));}
  assert.equal(t.view.phase,'walking');assert.equal(t.view.index,1);
  assert.ok(Math.abs(t.view.meters-50)<1);
  assert.equal(t.spoken.filter(s=>s.includes('توقف')).length,0);
  assert.equal(t.spoken.length,4); // waiting, preview, start, one periodic distance update
  assert.doesNotMatch(t.spoken.join(' '),/B|النقطة/);
  for(let i=51;i<=100;i++) {t.send(i);await new Promise(resolve=>setImmediate(resolve));}
  assert.equal(t.view.phase,'check');
  t.confirm();assert.equal(t.view.phase,'ended');assert.equal(t.cleared,1);
  assert(t.spoken.some(s=>s.includes('الشرق')));
  assert(t.spoken.length<24);
  t.send(120);assert.equal(t.view.phase,'ended');
});
test('distance-only mode never announces a bearing',async()=>{
  const t=await trial(directory(),'A');
  t.send(100);t.confirm();t.send(98);
  assert.equal(t.view.plan.start,null);
  assert(!t.spoken.some(s=>s.includes('في جهة ')));
});
test('hidden, offline, permission denied, position loss and low accuracy stop with no auto-resume',async()=>{
  for(const interrupt of [t=>t.events.offline(),t=>t.events.pagehide(),t=>{t.browser.hidden=true;t.events.visibilitychange();},
    t=>t.fail({code:1}),t=>t.lapse(10500),t=>t.send(1,16)]){
    const t=await trial();t.send(0);t.confirm();interrupt(t);t.send(2);
    assert.equal(t.view.phase,'paused');assert.equal(t.cleared,1);
    assert.equal(Object.keys(t.events).length,0);
  }
});
test('live closure invalidates a previously confirmed itinerary',async()=>{
  const d=directory(),t=await trial(d);t.send(0);t.confirm();
  d.routes[1].status='closed';
  for(let i=1;i<=21;i++) {t.send(i);await new Promise(resolve=>setImmediate(resolve));}
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(t.view.phase,'paused');assert.equal(t.cleared,1);
});

test('map preview, mid-edge navigation, manual recalculation, and explicit finish share one GPS watch',async()=>{
  const d=directory();
  d.reference={bounds:[[-1,-1],[-1,1],[1,1],[1,-1],[-1,-1]],nodes:[[0,0],[.0009,0]],edges:[[0,1,0,0]]};
  const t=await trial(d);
  t.send(20);assert.equal(t.view.phase,'ready');t.confirm();
  assert.equal(t.view.map.stage,'route');
  t.session.recalculate();assert.equal(t.view.map.reroutes,1);
  for(let i=21;i<=100;i++) {t.send(i);await new Promise(resolve=>setImmediate(resolve));}
  assert.equal(t.view.phase,'check');t.confirm();
  assert.equal(t.view.phase,'ended');assert.equal(t.cleared,1);
});

test('an intermediate marker connects a GPS walk without becoming a destination or being read by code',()=>{
  const data=directory();
  data.points[1].name_ar='نقطة توجيه 024';
  data.points[1].name_en='Waypoint 024';
  const g=graph(data);
  assert.equal(g.plan('A','B'),null);
  const plan=g.plan('A','C');
  assert.deepEqual(plan.targets.map(t=>t.id),['B','C']);
  assert.match(plan.targets[0].ar,/الآداب/);
  assert.doesNotMatch(JSON.stringify(plan),/024/);
});

test('turn cues in both languages replace waypoint names, including a waypoint start',async()=>{
  for(const ar of [true,false]) {
    const d=directory();
    d.points[0].name_ar='نقطة توجيه 012';d.points[0].name_en='Waypoint 012';
    d.points[1].name_ar='نقطة توجيه 024';d.points[1].name_en='Waypoint 024';
    d.points[2].longitude=.00045;d.points[2].latitude=.00045;
    const t=await trial(d,'C',ar);
    t.send(0);assert.ok(Math.abs(t.view.meters-100)<1);t.confirm();
    for(let x=1;x<=50;x++){t.send(x);await new Promise(resolve=>setImmediate(resolve));}
    assert.equal(t.view.index,1);
    assert.equal(t.view.phase,'walking');
    assert.equal(t.spoken.filter(x=>ar?x.includes('يسارًا'):x.includes('left')).length,2);
    for(let y=1;y<=50;y++){t.send(50,4,y);await new Promise(resolve=>setImmediate(resolve));}
    assert.equal(t.view.phase,'check');
    const count=t.spoken.length;
    t.send(50,4,50);t.send(50,4,50);
    assert.equal(t.spoken.length,count);
    t.confirm();
    assert.equal(t.view.phase,'ended');
    assert.doesNotMatch(t.spoken.join(' '),/Waypoint|نقطة|الممر|تفرّع|Arts|Confucius|012|024/);
    assert.match(t.spoken.at(-1),/C/);
  }
});

test('weak approach cannot silently cross a decision or confirm arrival',async()=>{
  const t=await trial();t.send(0);t.confirm();
  for(let x=1;x<=50;x++){t.send(x,7);await new Promise(resolve=>setImmediate(resolve));}
  assert.equal(t.view.index,0);assert.equal(t.view.phase,'check');
  assert.match(t.view.message,/المرافق/);
  t.confirm();assert.equal(t.view.index,1);
  t.confirm();assert.equal(t.view.phase,'walking');
});

test('a conflicting recorded turn pauses before issuing a direction',async()=>{
  const d=directory();d.steps[1].direction='right';
  d.points[2].longitude=.00045;d.points[2].latitude=.00045;
  const t=await trial(d);t.send(0);t.confirm();
  for(let x=1;x<=34;x++){t.send(x);await new Promise(resolve=>setImmediate(resolve));}
  assert.equal(t.view.phase,'paused');assert.equal(t.cleared,1);
  assert.match(t.view.message,/غير مؤكد/);
  assert.doesNotMatch(t.spoken.join(' '),/يمينًا|يسارًا/);
});
