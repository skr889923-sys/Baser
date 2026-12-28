const {test}=require('node:test');
const assert=require('node:assert/strict');
const {relativeTurn,referencePlanner,campusGuide,walkProgress,inCampus,distance}=require('../../../.test-build/packages/navigation/src');
const pos=(x,y=0)=>[x/111195,y/111195];
const area=[pos(-200,-200),pos(-200,200),pos(200,200),pos(200,-200),pos(-200,-200)];
const network={
  bounds:area,nodes:[pos(0),pos(60),pos(60,60),pos(120,60),pos(0,-60),pos(120,-60)],
  edges:[[0,1,0,0],[1,2,0,0],[2,3,0,0],[0,4,1,0],[4,5,1,0],[5,3,1,0]]
};
test('mid-edge origins and endpoints are projected without bridging buildings',()=>{
  const g=referencePlanner(network);
  const path=g.route(pos(20,4),pos(100,65));
  assert(Math.abs(path.length-140)<0.1);
  assert(Math.abs(path.lastGap-5)<0.1);
  assert.equal(path.roads,false);
  assert.deepEqual(path.turns.map(t=>t.direction),['left','right']);
  assert.equal(relativeTurn(pos(10),pos(0),pos(10)),'back');
  assert.equal(relativeTurn(pos(0),pos(10),pos(20,1)),'straight');
  assert.equal(Math.round(walkProgress(path,pos(35),0).at),15);
  assert.equal(g.route(pos(260),pos(50)),null);
  assert.equal(g.route(pos(30),pos(260)),null);
});
test('never reverse one way edges, skip disconnected lines and respect a blocked segment',()=>{
  const m={...network,edges:[[0,1,0,1],[2,3,0,0]]};
  const g=referencePlanner(m);
  assert.equal(g.route(pos(55),pos(5)),null);
  assert.equal(g.route(pos(40),pos(95,60)),null);
  assert(Math.abs(g.route(pos(5),pos(55)).length-50)<.1);
  const reroute=referencePlanner(network,[pos(60,30)]).route(pos(0),pos(120,60));
  assert(reroute.roads && reroute.length>230);
});
test('advance prompts reflect left and right turns on the mapped approach',()=>{
  const guide=campusGuide(network,pos(120,60),true);
  const cues=[];
  for(let i=0;i<=170;i++){
    const xy=i<=60?pos(i):i<=120?pos(60,i-60):pos(i-60,60);
    const reading=guide.read(xy,4,1000*i);
    assert.equal(reading.reroutes,0);
    if(reading.speak)cues.push(reading.message);
  }
  assert(cues.some(s=>s.includes('يسارًا') && s.includes('بعد نحو')));
  assert(cues.some(s=>s.includes('يمينًا') && s.includes('المنعطف')));
  assert(cues.length<23);
});
test('a noisy fix cannot reroute, persistent deviation and manual recalculation can',()=>{
  const guide=campusGuide(network,pos(120,60),true);
  guide.read(pos(0),4,0);
  assert.equal(guide.read(pos(0,-17),4,5000).stage,'verify');
  assert.equal(guide.read(pos(0),4,6000).reroutes,0);
  assert.equal(guide.read(pos(0,-18),4,8000).reroutes,0);
  assert.equal(guide.read(pos(0,-19),4,9000).reroutes,0);
  assert.equal(guide.read(pos(0,-19),4,9010).reroutes,0);
  const changed=guide.read(pos(0,-20),4,10000);
  assert.equal(changed.reroutes,1);
  assert.match(changed.message,/تحديث المسار/);
  assert.equal(guide.read(pos(0,-21),4,11000,true).reroutes,2);
});
test('unmapped approaches, arrival and unverified service roads are distinguished',()=>{
  const entry=campusGuide(network,pos(120,60),true).read(pos(30,20),4,0);
  assert.equal(entry.stage,'entry');assert.match(entry.message,/غير مرسومة/);
  const road=campusGuide(network,pos(120,-60),true).read(pos(10,-60),4,0);
  assert.match(road.message,/طريق خدمة/);
  const exit=campusGuide(network,pos(60,35),true);
  assert.equal(exit.read(pos(60,33),4,0).stage,'arrival');
});
test('campus extract has valid segment endpoints and licensed boundary data',()=>{
  const campus=require('../../../apps/mobile/public/assets/campus-walk-v1.json');
  assert.match(campus.license,/odbl/);
  assert.deepEqual(campus.bounds[0],campus.bounds.at(-1));
  for(const [a,b,road,dir] of campus.edges){
    assert(campus.nodes[a] && campus.nodes[b]);
    assert([0,1].includes(road) && [0,1].includes(dir));
    assert(inCampus(campus.nodes[a],campus.bounds));
    assert(distance(campus.nodes[a],campus.nodes[b])>0);
  }
});
