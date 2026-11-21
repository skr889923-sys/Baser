const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { JSDOM } = require('jsdom');

test('field help keeps its label, value and focus without triggering a surrounding form or row', async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/points' });
  global.window = dom.window;
  global.document = dom.window.document;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  // Emulate the native dialog methods in jsdom. Browser QA covers the top layer and Escape.
  const proto = dom.window.HTMLDialogElement.prototype;
  proto.showModal = function () { this.setAttribute('open', ''); };
  proto.close = function () { this.removeAttribute('open'); };
  const scope = { exports: {}, require, document };
  const source = fs.readFileSync(path.join(__dirname, '../src/components/AdminHelp.tsx'), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React, esModuleInterop: true,
  } }).outputText, scope);
  const root = require('react-dom/client').createRoot(document.getElementById('root'));
  t.after(async () => { await React.act(async () => root.unmount()); dom.window.close(); });
  const h = React.createElement;
  let clicks = 0, submits = 0;
  await React.act(async () => root.render(
    h('form', { onClick: () => clicks++, onSubmit: event => { event.preventDefault(); submits++; } },
      h(scope.exports.HelpField, { label: 'اتجاه الخطوة *', help: 'اختر الاتجاه من موضع الماشي.' },
        h('input', { defaultValue: 'يسار' })))));
  const trigger = document.querySelector('button');
  const field = document.querySelector('input');
  assert.equal(field.labels[0].textContent, 'اتجاه الخطوة *');
  assert.equal(trigger.closest('label'), null);
  assert.equal(trigger.getAttribute('aria-label'), 'شرح اتجاه الخطوة');
  await React.act(async () => trigger.click());
  const dialog = document.querySelector('dialog[open]');
  assert.equal(dialog.id, trigger.getAttribute('aria-controls'));
  assert.equal(document.getElementById(dialog.getAttribute('aria-describedby')).textContent, 'اختر الاتجاه من موضع الماشي.');
  await React.act(async () => dialog.querySelector('button').click());
  assert.equal(document.activeElement, trigger);
  assert.equal(document.querySelector('dialog'), null);
  assert.equal(field.value, 'يسار');
  assert.equal(clicks, 0);
  assert.equal(submits, 0);
});
