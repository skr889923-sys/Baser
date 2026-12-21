const { test } = require('node:test');
const assert = require('node:assert/strict');
const { segmentDistance, watchLeg, previewCoverage, segmentReference, readSegmentReference, parseNetwork } =
  require('../../../.test-build/packages/navigation/src');
const fixture = require('../../../data/campus-fixture/network.json');

const line = [[0,0],[0,.001],[.001,.001]];
function sample(observe, time, longitude, latitude, accuracy = 3, age = 0) {
  return observe({ coords: { longitude, latitude, accuracy }, timestamp: time }, time+age);
}

test('track the surveyed bend and clamp the projection to the actual endpoints', () => {
  assert.ok(segmentDistance([.0005,.001], line) < .01);
  assert.ok(segmentDistance([0,-.001], line) > 110);
  assert.ok(segmentDistance([.0005,.0005], line) > 55);
});

test('isolated, duplicate, old or unreliable fixes cannot establish deviation', () => {
  const observe = watchLeg(line);
  for (const time of [0, 0, 20, 2000]) assert.equal(sample(observe,time,.01,.01), 'uncertain');
  assert.equal(sample(observe,4000,.01,.01,null), 'uncertain');
  assert.equal(sample(observe,6000,.01,.01,45), 'uncertain');
  assert.equal(sample(observe,8000,.01,.01,3,9000), 'uncertain');
  assert.equal(sample(observe,20000,.01,.01), 'uncertain');
  assert.equal(sample(observe,22000,.01,.01), 'uncertain');
  assert.equal(sample(observe,24000,.01,.01), 'deviated');
});

test('a checkpoint needs observed approach, multiple good readings and no long gap', () => {
  const observe = watchLeg(line);
  for (const time of [0,2000,4000]) assert.equal(sample(observe,time,.001,.001),'approaching');
  assert.equal(sample(observe,6000,0,.0005), 'tracking');
  assert.equal(sample(observe,16000,.001,.001), 'approaching');
  assert.equal(sample(observe,18000,.0005,.001), 'tracking');
  for (const time of [20000,22000]) assert.equal(sample(observe,time,.00099,.001),'approaching');
  assert.equal(sample(observe,24000,.001,.001),'checkpoint');
  assert.equal(sample(observe,24200,0,.0005), 'uncertain');
  assert.equal(sample(observe,26000,.001,.001,9),'uncertain');
});

test('coverage considers accessible doors and temporary closures', () => {
  const network = structuredClone(fixture);
  const missing = () => previewCoverage(network, 'n_gate_main', 'wheelchair').map(b=>b.id);
  assert.ok(missing().includes('b_science'));
  assert.ok(!missing().includes('b_engineering'));
  network.edges.features.find(e=>e.properties.id==='e_0010').properties.status = 'closed';
  assert.ok(missing().includes('b_engineering'));
});

test('indoor points must identify one building entrance each', () => {
  const network = structuredClone(fixture);
  const doors = network.nodes.features.filter(n => n.properties.type === 'building_entrance');
  const id = '11111111-2222-3333-4444-555555555555';
  doors[0].properties.indoor_point_id = id;
  assert.doesNotThrow(()=>parseNetwork(network));
  doors[1].properties.indoor_point_id = id;
  assert.throws(()=>parseNetwork(network), /already linked/);
  doors[1].properties.indoor_point_id = 'bad';
  assert.throws(()=>parseNetwork(network), /invalid indoor entrance/);
});

test('reports carry a review hint, retaining revision and segment without interpreting arbitrary text', () => {
  const marker = segmentReference({id:'uni',revision:4,edgeIds:['ممر 1']}, 0);
  assert.deepEqual(readSegmentReference(marker+'\nchair'),{network:'uni',revision:'4',edge:'ممر 1'});
  for (const bad of ['ordinary report','[BASER fake 1 %xy]', '[BASER foo 0 segment]']) assert.equal(readSegmentReference(bad),null);
});
