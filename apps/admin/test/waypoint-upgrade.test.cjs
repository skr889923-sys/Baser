const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');
const nav = require('../../../.test-build/packages/navigation/src');
const {waypointCatalog} = require('../../../.test-build/packages/navigation/src/waypoint-catalog');
const context = {exports:{},require:()=>nav};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/lib/waypoint-upgrade.ts'),'utf8'),{
  compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS},
}).outputText,context);
const {waypointChanges,applyWaypoints} = context.exports;
const points = waypointCatalog.map(([id,code]) => ({
  id, name_ar:'نقطة توجيه '+code, name_en:'Waypoint '+code, type:'entrance', updated_at:'before',
}));

test('all campus waypoints remain routing-only across the upgrade and a subsequent edit', () => {
  assert.equal(waypointCatalog.length,83);
  assert.equal(new Set(waypointCatalog.map(row=>row[0])).size,83);
  assert.equal(new Set(waypointCatalog.map(row=>row[3])).size,83);
  assert.equal(waypointCatalog.filter(row=>row[2]==='intersection').length,17);
  for (const [i,point] of points.entries()) {
    const [id,code,type,ar,en] = waypointCatalog[i];
    assert.equal(code,String(i+1).padStart(3,'0'));
    assert.equal(nav.isWaypoint(point),true);
    const mapped = nav.publicPoint(point);
    assert.equal(mapped.type,type);
    assert.equal(mapped.name_ar,ar);
    assert.equal(mapped.name_en,en);
    assert.doesNotMatch(ar+en,/[0-9٠-٩۰-۹]/);
    assert.equal(nav.isWaypoint({id,name_ar:'ممر آخر'}),true);
    assert.equal(nav.isWaypoint(mapped),true);
    assert.deepEqual(nav.publicPoint(mapped),mapped);
  }
  assert.equal(nav.isWaypoint(nav.publicPoint({id:'other',name_ar:'نقطة توجيه ٩٩٩',name_en:'Waypoint 999'})),true);
  assert.equal(nav.isWaypoint({name_ar:'قاعة 012'}),false);
});

test('preview is scoped and resumable, and conflicts stop before changing point records', async () => {
  assert.throws(()=>waypointChanges(points.slice(1),[],[]));
  const start=points[24], end=points[11];
  const route={id:'r',start_point_id:start.id,end_point_id:end.id,name_ar:'من نقطة توجيه 025 إلى نقطة توجيه 012',name_en:'From Waypoint 025 to Waypoint 012',updated_at:'before'};
  const step={id:'s',route_id:'r',from_point_id:start.id,to_point_id:end.id,direction:'straight',warning_level:'caution',
    instruction_ar:'توجه من نقطة توجيه 025 إلى نقطة توجيه 012 لمسافة 98 متر.',instruction_en:'Proceed from Waypoint 025 to Waypoint 012 for 98 meters.',distance_meters:98};
  const rows=waypointChanges(points,[route],[step]);
  assert.equal(rows.length,85);
  assert.equal(rows[0].patch.instruction_ar,'واصل السير لمسافة 98 مترًا.');
  assert.equal(rows[0].patch.instruction_en,'Continue straight for 98 meters.');
  assert.equal(rows[0].match.warning_level,'caution');
  assert.deepEqual(Object.keys(rows[0].patch),['instruction_ar','instruction_en']);
  assert.equal(waypointChanges(points.map(nav.publicPoint),[nav.publicRoute(route)],[nav.publicStep(step)]).length,0);
  const writes=[];
  const db={from(table){writes.push(table);return this;},update(){return this;},match(){return this;},select(){return this;},maybeSingle(){return {data:null};}};
  await assert.rejects(applyWaypoints(db,rows,()=>assert.fail()),/تأكيد/);
  assert.deepEqual(writes,['route_steps']);
});

test('authored turning instructions and hazards survive in both languages',()=>{
  const source={direction:'left',warning_level:'caution',distance_meters:12.5,
    instruction_ar:'انعطف يسارًا عند نقطة توجيه ٠٢٤. انتبه للدرج بعد 12.5 متر.',
    instruction_en:'Turn left at Waypoint 024. Watch for stairs in 12.5 meters.'};
  const mapped=nav.publicStep(source);
  assert.match(mapped.instruction_ar,/يسارًا.*انتبه للدرج.*12.5/);
  assert.match(mapped.instruction_en,/left.*stairs.*12.5/);
  assert.doesNotMatch(mapped.instruction_ar+mapped.instruction_en,/٠٢٤|024|الآداب|Arts/);
  assert.equal(mapped.warning_level,'caution');
  assert.deepEqual(nav.publicStep(mapped),mapped);
  assert.notEqual(nav.guidanceText('البوابة الرئيسية · نقطة 1','ar'),nav.guidanceText('البوابة الرئيسية · نقطة 2','ar'));
});

test('movement scripts omit origin, target and descriptive junction names without stripping safety text',()=>{
  for(const [direction,ar,en] of [
    ['straight','واصل السير لمسافة 98 مترًا باتجاه معهد كونفوشيوس.','Continue for 98 meters toward Confucius Institute.'],
    ['straight','توجه من بوابة عثمان إلى كلية الزراعة لمسافة 98 متر.','Proceed from Osman gate to Agriculture for 98 meters.'],
    ['slight_left','مِل قليلًا إلى اليسار باتجاه تفرّع مبنيَي أ وب بكلية الآداب. مسافة الخطوة 98 متر.','Bear left toward Junction for Faculty of Arts buildings A and B. Step distance 98 metres.'],
  ]){
    const source={direction,distance_meters:98,instruction_ar:ar,instruction_en:en};
    const result=nav.publicStep(source);
    assert.deepEqual(result,{...source,...nav.movementInstruction(direction,98)});
    assert.deepEqual(nav.publicStep(result),result);
  }
  const warning={direction:'straight',distance_meters:98,warning_level:'caution',
    instruction_ar:'واصل السير لمسافة 98 مترًا باتجاه الباب. انتبه للدرج.',
    instruction_en:'Continue for 98 meters toward the door. Beware of stairs.'};
  assert.deepEqual(nav.publicStep(warning),warning);
});
