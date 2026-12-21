const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const vm = require('node:vm');
const React = require('react');
const { JSDOM } = require('jsdom');
const navigation = require('../../../.test-build/packages/navigation/src');
const fixture = require('../../../data/campus-fixture/network.json');

test('walk, listen, change language and simulate a closure without writing to the survey', async t => {
  const dom = new JSDOM('<div id="root"></div>');
  global.window = dom.window;
  global.document = dom.window.document;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const root = require('react-dom/client').createRoot(document.getElementById('root'));
  const spoken = [];
  window.speechSynthesis = { speak: u => spoken.push(u), cancel() {} };
  function load(name) {
    const source = fs.readFileSync(__dirname+'/../src/components/'+name+'.tsx','utf8');
    const context = { exports: {}, window, SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
      require(id) {
        if (id === '@baser/navigation') return navigation;
        if (id === './NetworkDiagram') return load('NetworkDiagram');
        return require(id);
      } };
    vm.runInNewContext(ts.transpileModule(source, { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx:ts.JsxEmit.ReactJSX,
    } }).outputText, context);
    return context.exports;
  }
  t.after(async()=>{await React.act(async()=>root.unmount());dom.window.close();});
  const Simulator = load('JourneySimulator').default;
  const network = structuredClone(fixture);
  const start='n_gate_main', building='b_engineering', profile='wheelchair';
  const path = navigation.findNetworkPath(network,start,{buildingId:building},profile,{simulation:true});
  let selected;
  await React.act(async()=>root.render(React.createElement(Simulator,{network,start,destination:{buildingId:building},profile,path,onSelect:id=>{selected=id;}})));
  const press = async label => React.act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent===label).click());
  await press('التالي');
  await press('حدّد المقطع في سجل المسح');
  assert.equal(selected,path.legs[1].edge.properties.id);
  const select=document.querySelector('select');
  await React.act(async()=>{select.value='en';select.dispatchEvent(new window.Event('change',{bubbles:true}));});
  await press('استمع');
  assert.equal(spoken[0].lang,'en-US');
  assert.equal(spoken[0].text,navigation.traversalInstruction(path.legs[1],'en'));
  await press('السابق');
  await press('جرّب إغلاق هذا المقطع');
  assert.match(document.body.textContent,/إغلاق تجريبي/);
  assert.deepEqual(network,fixture);
  await press('استعادة المسار الأصلي');
  assert.doesNotMatch(document.body.textContent,/إغلاق تجريبي/);
  assert.equal(document.querySelector('progress').value,1);
});
