const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(name, globals) {
  const source = readFileSync(path.join(__dirname, '../src', name + '.ts'), 'utf8');
  const context = { exports: {}, ...globals };
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  }).outputText, context);
  return context.exports;
}

function client(flag) {
  const process = { env: { EXPO_PUBLIC_FIELD_READ_ONLY: flag } };
  const mode = load('lib/field-mode', { process });
  const requests = [];
  const { supabase } = load('lib/supabase', {
    process,
    fetch(input, options) { requests.push({ input, options }); },
    require(name) {
      if (name === './field-mode') return mode;
      if (name === '@supabase/supabase-js') return { createClient: (_url, _key, options) => options };
      if (name !== 'react-native-url-polyfill/auto') throw Error(name);
    },
  });
  return { mode, requests, transport: supabase.global.fetch };
}

test('field build allows data reads and blocks mutations before reaching the transport', () => {
  const { requests, transport } = client('1');
  transport('points');
  transport('routes', { method: 'HEAD' });
  for (const method of ['POST', 'patch', 'DELETE', 'PUT']) {
    assert.throws(() => transport('rpc', { method }), /Read-only/);
    assert.throws(() => transport({ method }), /Read-only/);
  }
  assert.equal(requests.length, 2);
});

test('regular builds retain the default Supabase transport', () => {
  for (const flag of [undefined, '0']) assert.equal(client(flag).transport, undefined);
});

test('field builds neither log QR scans nor subscribe to journey outcomes', async () => {
  const { mode } = client('1');
  const globals = { require(name) {
    if (name === '../lib/field-mode') return mode;
    return {};
  } };
  const directory = load('services/SupabaseService', globals).default;
  await directory.logQRScan('test');
  assert.equal(load('services/journey-analytics', globals).subscribeToJourneys(), undefined);
});
