const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../src/lib/route-guidance.ts'), 'utf8');
const context = { exports: {}, require: () => require('../../../.test-build/packages/navigation/src') };
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText, context);
const { estimateRouteMeters, firstStep } = context.exports;

test('route estimates accept zero coordinates and distinguish missing or coincident endpoints', () => {
  const start = { latitude: 0, longitude: 0 };
  assert.equal(estimateRouteMeters(start, { latitude: 0.001, longitude: 0 }), 111.2);
  for (const latitude of [null, undefined, 100, NaN]) assert.equal(estimateRouteMeters(start, { latitude, longitude: 1 }), null);
  assert.equal(estimateRouteMeters(start, start), null);
});
test('spoken directions and haptics match the direction recorded by a map editor', () => {
  const exit = { name_ar: 'البوابة', name_en: 'Gate' };
  const turn = firstStep('left', exit, 20, false);
  assert.equal(turn.haptic_pattern, 'turn_left');
  assert.match(turn.instruction_ar, /يسار/);
  assert.match(turn.instruction_en, /Turn left toward Gate/);
  assert.equal(firstStep('stairs_down', exit, 3, false).warning_level, 'caution');
});
