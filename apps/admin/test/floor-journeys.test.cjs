const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const vm=require('node:vm');
function load(name) {
  const scope={exports:{},URL};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(__dirname+'/../src/lib/'+name+'.ts','utf8'),
    {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,scope);
  return scope.exports;
}
const {placeOnPlan,readPlan,mapPayload,connect,unplace,validImage}=load('floor-plan');
const {summarizeJourneys}=load('journey-metrics');
test('placement uses the zoomed image bounds and percentage coordinates',()=>{
  assert.equal(placeOnPlan(50,30,{width:0,height:0}),null);
  const p=placeOnPlan(250,150,{left:50,top:100,width:800,height:500});
  assert.equal(p.x,25);assert.equal(p.y,10);
  assert.equal(validImage('javascript:void(0)'),false);
  assert.equal(validImage('https://u:p@example.org/a'),false);
  assert.equal(validImage('https://example.org/map.png'),true);
});
test('plan isolates floors, rejects duplicate paths, preserves untouched coordinates and versions',()=>{
  const floor={id:'f',building_id:'b',map_revision:9,map_corridors:[['a','other']]};
  const points=['a','b','other'].map(id=>({id,building_id:'b',floor_id:id==='other'?'else':'f',indoor_x:5,indoor_y:50,updated_at:'v1'}));
  const plan=readPlan(floor,points);
  assert.equal(plan.paths.length,0);
  assert.equal(plan.positions.other,undefined);
  const next=connect(plan,'a','b');
  assert.throws(()=>connect(next,'b','a'));
  assert.throws(()=>connect(next,'a','other'));
  const draft=unplace(next,'a');
  assert.equal(draft.paths.length,0);
  const payload=mapPayload(floor,points,plan,draft);
  assert.equal(payload.expected_revision,9);
  assert.deepEqual(JSON.parse(JSON.stringify(payload.placements)),[{id:'a',x:null,y:null,version:'v1'}]);
  assert.equal(next.paths.length,1);
});
test('outcomes use a weighted arrival mean, UTC period and no fabricated zero rate',()=>{
  const now=Date.parse('2026-12-21T00:02:00Z');
  const rows=[{day:'2026-12-21',mode:'indoor',arrived:3,arrival_seconds:90,location:1,cancelled:0,availability:0,steps:12},
    {day:'2026-12-20',mode:'campus',arrived:1,arrival_seconds:150,location:0,cancelled:1,availability:2,steps:16}];
  const summary=summarizeJourneys(rows,7,'all',now);
  assert.equal(summary.total,8);assert.equal(summary.averageSeconds,60);assert.equal(summary.rate,50);
  assert.equal(summary.series.at(-1).arrived,3);assert.equal(summary.series.at(-2).stopped,3);
  assert.equal(summarizeJourneys(rows,7,'indoor',now).rate,75);
  assert.equal(summarizeJourneys([],7,'all',now).rate,null);
});
