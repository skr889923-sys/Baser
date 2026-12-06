const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const navigation = require('../../../.test-build/packages/navigation/src');
const fixture = require('../../../data/campus-fixture/network.json');

const source = fs.readFileSync(path.join(__dirname, '../src/lib/walkway.ts'), 'utf8');
const scope = { exports: {}, crypto: require('node:crypto'), require: () => navigation };
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, scope);
const { drawWalkway, toMapCoordinates, toGeoJSONPosition } = scope.exports;

test('map clicks and marker drags round-trip both geographic axes', () => {
  const lat = 30.623413429953246, lng = 32.26938039064408;
  const point = toGeoJSONPosition({ lat, lng });
  assert.deepEqual(Array.from(point), [lng, lat]);
  assert.deepEqual(Array.from(toMapCoordinates(point)), [lat, lng]);
});

test('new and redrawn walkways keep snapped endpoints, ordered bends and the walked distance', () => {
  const network = structuredClone(fixture);
  const previous = network.edges.features[0];
  const from = network.nodes.features.find(n => n.properties.id === previous.properties.from);
  const to = network.nodes.features.find(n => n.properties.id === previous.properties.to);
  const turns = [[31.6901, 26.5508], [31.6908, 26.5508]];
  const coordinates = [from.geometry.coordinates, ...turns, to.geometry.coordinates];
  const length = Math.round(navigation.lineLengthMeters(coordinates));
  assert.ok(length > navigation.distance(coordinates[0], coordinates.at(-1)));
  const created = drawWalkway(from, to, turns);
  const changed = drawWalkway(from, to, turns, previous);
  for (const edge of [created, changed]) {
    assert.deepEqual(Array.from(edge.geometry.coordinates), coordinates);
    assert.equal(edge.properties.length_m, length);
    assert.equal(edge.properties.survey_status, 'imagery');
    assert.equal(edge.properties.wheelchair, 'unknown');
    assert.equal(edge.properties.steps, null);
  }
  assert.notEqual(created.properties.id, previous.properties.id);
  assert.equal(changed.properties.id, previous.properties.id);
  assert.equal(previous.properties.survey_status, 'verified');
  network.edges.features = [changed, ...network.edges.features.slice(1), created];
  assert.doesNotThrow(() => navigation.parseNetwork(network));
  assert.throws(() => drawWalkway(from, from, turns));
});
