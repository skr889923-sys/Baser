const {test} = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');
const context = {exports:{},require:()=>require('../../../.test-build/packages/navigation/src')};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/lib/qr-print.ts'),'utf8'),{
  compilerOptions: {target: ts.ScriptTarget.ES2020, module:ts.ModuleKind.CommonJS},
}).outputText, context);
const {printableLabels, locationBatch, renderLabels} = context.exports;

test('batch labels require an active safe point, an available building and a usable code',()=>{
  const points = [{}, {type:'hall'}, {name_ar:'الاتجاه نحو اليمين'}, {name_ar:'نقطة توجيه 042'},
    {is_active:false}, {is_hazard:true}, {building_id:'inactive'}, {}, {type:'office'}]
    .map((p,id)=>({id:String(id),type:'entrance',name_ar:'بوابة '+id,name_en:'Gate',is_active:true,
      is_hazard:false,building_id:'building',...p}));
  const tags=points.map(p=>({navigation_point_id:p.id,code_content:p.id}));
  const labels=printableLabels([...tags,{navigation_point_id:null,code_content:'1'}],points,
    new Set(['building']),new Map(tags.map(t=>[t.code_content,t.code_content==='7'?null:'image'])));
  assert.equal(locationBatch(labels,'entrance').length,1);
  assert.equal(locationBatch(labels,'entrance')[0].code,'0');
  assert.equal(locationBatch(labels,'hall').length,1);
  assert.equal(locationBatch(labels,'hall')[0].code,'1');
});

test('each printed sheet holds six bilingual tags with the correct image, using text-only labels',()=>{
  const { document }=new JSDOM('<!doctype html><html><body></body></html>').window;
  const rows=Array.from({length:13},(_,i)=>({point:{name_ar:'قاعة '+i,name_en:'<script>test</script>'},code:'BASER-'+i,image:'img-'+i}));
  assert.equal(renderLabels(document,rows).length,13);
  assert.deepEqual(Array.from(document.querySelectorAll('main'),m=>m.children.length),[6,6,1]);
  assert.equal(document.querySelectorAll('script').length,0);
  document.querySelectorAll('article').forEach((card,i)=>{
    assert.equal(card.querySelector('h2').textContent,rows[i].point.name_ar);
    assert.equal(card.querySelector('img').getAttribute('src'),rows[i].image);
    assert.equal(card.querySelector('small').textContent,rows[i].code);
  });
});
