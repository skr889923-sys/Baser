const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const policies = require('../../../.test-build/packages/navigation/src');

function service(file, modules) {
  const source = fs.readFileSync(path.join(__dirname, '../src/services', file + '.ts'), 'utf8');
  const context = { exports: {}, require(name) { return modules[name]; } };
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  }).outputText, context);
  return context.exports.default;
}

test('indoor guidance skips shorter incomplete routes and routes through inactive points', async () => {
  const route = (id, distance_meters) => ({ id, distance_meters, start_point_id: 'a', end_point_id: 'b', status: 'active', has_stairs: false, visually_impaired_friendly: true, wheelchair_accessible: true });
  const leg = (id, order, from, to) => ({ id: id + order, route_id: id, step_order: order, from_point_id: from, to_point_id: to,
    distance_meters: 5, direction: 'straight', instruction_ar: 'تقدم', instruction_en: 'Proceed', haptic_pattern: 'continue', warning_level: 'none' });
  const rows = [route('complete', 20), route('empty', 5), route('via-closed', 10)];
  const steps = { empty: [], 'via-closed': [leg('via-closed', 1, 'a', 'c'), leg('via-closed', 2, 'c', 'b')], complete: [leg('complete', 1, 'a', 'b')] };
  const queried = [];
  const db = {
    getRoutes: async (start, end) => { assert.equal(start, 'a'); assert.equal(end, 'b'); return rows; },
    getRouteSteps: async id => { queried.push(id); return steps[id]; },
  };
  const navigation = service('NavigationService', { '@baser/navigation': policies, './SupabaseService': { default: db } });
  const points = [{id:'a',is_active:true}, {id:'b',is_active:true}, {id:'c',is_active:false}];
  assert.equal((await navigation.findGuidance('a', 'b', 'safe_accessible', points)).route.id, 'complete');
  assert.deepEqual(queried, ['empty','via-closed','complete']);
  db.getRouteSteps = async () => { throw Error('offline'); };
  await assert.rejects(navigation.findGuidance('a', 'b', 'safe_accessible', points), /offline/);
});

test('QR lookup and destination directory agree on unavailable buildings and outdoor points', async () => {
  const rows = [{id:'inside',building_id:'b',building:{is_active:true}}, {id:'hidden',building_id:'d',building:{is_active:false}},
    {id:'unavailable',building_id:'x',building:null}, {id:'outside',building_id:null,building:null}].map(row=>({...row,is_active:true}));
  let failure = null;
  const db = { from() {
    const filters = [];
    const get = () => rows.filter(row => filters.every(([key, value]) => row[key] === value));
    const query = { select:()=>query, eq(key, value){filters.push([key,value]);return query;},
      maybeSingle:async()=>({data:get()[0],error:failure}), then(resolve){return Promise.resolve({data:get(),error:failure}).then(resolve);} };
    return query;
  } };
  const data = service('SupabaseService', { '@baser/navigation': policies, '../lib/supabase': { supabase: db } });
  assert.deepEqual(Array.from(await data.getNavigationPoints(), row=>row.id), ['inside','outside']);
  assert.equal(await data.getNavigationPointById('hidden'), undefined);
  assert.equal((await data.getNavigationPointById('outside')).id, 'outside');
  failure = Error('read failed');
  await assert.rejects(data.getNavigationPoints(), /read failed/);
  await assert.rejects(data.getNavigationPointById('inside'), /read failed/);
});

test('only same-building active destinations are offered from the linked entrance',()=>{
  const navigation=service('NavigationService',{'@baser/navigation':policies});
  const door={id:'entry',type:'entrance',is_active:true,building_id:'b'};
  const room={...door,id:'room',type:'hall'};
  const points=[door,room,{...room,id:'other',building_id:'c'},{...room,id:'hidden',is_active:false},{...room,id:'hazard',is_hazard:true}];
  assert.deepEqual(navigation.indoorDestinations(points,'entry'),[room]);
  assert.equal(navigation.indoorDestinations(points,'room').length,0);
  assert.equal(navigation.indoorDestinations(points,'missing').length,0);
});

test('location names the nearest landmark and indoor lists exclude internal routing nodes', async()=>{
  const points = [
    {id:'door',name_ar:'مدخل',type:'entrance',latitude:0.02},
    {id:'turn',name_ar:'نقطة توجيه 012',type:'corridor',latitude:0},
    {id:'hall',name_ar:'قاعة 012',type:'hall',latitude:0.01},
  ].map(p=>({...p,name_en:'Place',longitude:0,is_active:true,building_id:'campus'}));
  const navigation=service('NavigationService',{'@baser/navigation':policies,'./SupabaseService':{default:{getNavigationPoints:async()=>points}}});
  assert.equal((await navigation.getNearestPoint(0,0)).id,'hall');
  assert.deepEqual(navigation.indoorDestinations(points,'door').map(p=>p.id),['hall']);
});
