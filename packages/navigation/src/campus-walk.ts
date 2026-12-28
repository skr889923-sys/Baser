import { distance, type Position } from './network';
import { segmentDistance } from './walking';

export type ReferenceMap = {
  bounds: Position[];
  nodes: Position[];
  edges: [number,number,number,number][]; // from, to, service road, one-way
};
type Segment = {a:Position; b:Position; road:boolean; length:number; start:number};
export type MapWalk = {
  segments:Segment[];
  turns:{at:number; direction:Turn; xy:Position}[];
  length:number;
  entry:Position;
  exit:Position;
  lastGap:number;
  roads:boolean;
};
type Turn = 'left'|'right'|'back'|'straight';
export function bearingDegrees(a:Position,b:Position) {
  return Math.atan2((b[0]-a[0])*Math.cos(a[1]*Math.PI/180),b[1]-a[1])*180/Math.PI;
}
export function relativeTurn(previous:Position,at:Position,next:Position):Turn {
  const angle=(bearingDegrees(at,next)-bearingDegrees(previous,at)+540)%360-180;
  if (Math.abs(angle)<32) return 'straight';
  if (Math.abs(angle)>150) return 'back';
  return angle>0?'right':'left';
}
function project(xy:Position,a:Position,b:Position) {
  const k=Math.cos(xy[1]*Math.PI/180);
  const x=(b[0]-a[0])*k,y=b[1]-a[1];
  const fraction=Math.max(0,Math.min(1,((xy[0]-a[0])*k*x+(xy[1]-a[1])*y)/(x*x+y*y||1)));
  const point:Position=[a[0]+fraction*(b[0]-a[0]),a[1]+fraction*(b[1]-a[1])];
  return {fraction,point,gap:distance(xy,point)};
}
export function inCampus(p:Position,bounds:Position[]) {
  let inside=false;
  for(let i=1;i<bounds.length;i++){
    const [a,b]=bounds[i-1],[c,d]=bounds[i];
    if ((b>p[1])!==(d>p[1]) && p[0]<(c-a)*(p[1]-b)/(d-b)+a) inside=!inside;
  }
  return inside || segmentDistance(p,bounds)<=15;
}

// The public graph is an advisory layer, separate from accessibility-qualified
// directory routes. Never create an edge through a gap to the phone or building.
export function referencePlanner(map:ReferenceMap,blocked:Position[]=[]) {
  const {nodes,bounds}=map;
  type Edge={a:number;b:number;road:boolean;oneway:boolean;len:number};
  type Arc={to:number;road:boolean;cost:number};
  const graph:Arc[][]=nodes.map(()=>[]);
  const edges:Edge[]=[];
  function arc(to:number,road:boolean,len:number) {
    return {to,road,cost:len*(road?1.65:1)};
  }
  for(const [a,b,kind,dir] of map.edges){
    const road=kind===1,oneway=dir===1,len=distance(nodes[a],nodes[b]);
    if(!len || blocked.some(p=>segmentDistance(p,[nodes[a],nodes[b]])<12)) continue;
    edges.push({a,b,road,oneway,len});
    graph[a].push(arc(b,road,len));
    if(!oneway) graph[b].push(arc(a,road,len));
  }
  function nearest(p:Position){
    let best:(ReturnType<typeof project>&{edge:Edge})|undefined;
    for(const edge of edges){
      const snap=project(p,nodes[edge.a],nodes[edge.b]);
      if(!best || snap.gap<best.gap) best={...snap,edge};
    }
    return best;
  }
  function route(from:Position,to:Position):MapWalk|null {
    if (!inCampus(from,bounds) || !inCampus(to,bounds)) return null;
    const s=nearest(from),t=nearest(to);
    if(!s || !t || t.gap>100) return null;
    const start=nodes.length,end=start+1;
    const points=nodes.concat([s.point,t.point]);
    const active=graph.slice();
    active[start]=[arc(s.edge.b,s.edge.road,(1-s.fraction)*s.edge.len)];
    if(!s.edge.oneway) active[start].push(arc(s.edge.a,s.edge.road,s.fraction*s.edge.len));
    active[t.edge.a]=[...active[t.edge.a],arc(end,t.edge.road,t.fraction*t.edge.len)];
    if(!t.edge.oneway) active[t.edge.b]=[...active[t.edge.b],arc(end,t.edge.road,(1-t.fraction)*t.edge.len)];
    if(s.edge===t.edge && (!s.edge.oneway || s.fraction<=t.fraction)){
      active[start].push(arc(end,s.edge.road,Math.abs(t.fraction-s.fraction)*s.edge.len));
    }
    const cost=points.map(()=>Infinity),parent=new Map<number,{from:number;road:boolean}>();
    const open=new Set([start]);
    cost[start]=0;
    while(open.size){
      let u=-1;
      open.forEach(i=>{if(u===-1 || cost[i]<cost[u]) u=i;});
      if(u===end) break;
      open.delete(u);
      for(const arc of active[u]){
        const candidate=cost[u]+arc.cost;
        if(candidate>=cost[arc.to]) continue;
        cost[arc.to]=candidate;
        parent.set(arc.to,{from:u,road:arc.road});
        open.add(arc.to);
      }
    }
    if(!parent.has(end)) return null;
    const segments:Segment[]=[];
    for(let at=end;at!==start;){
      const {from:u,road}=parent.get(at)!;
      const a=points[u],b=points[at],length=distance(a,b);
      if(length>0.01) segments.push({a,b,road,length,start:0});
      at=u;
    }
    segments.reverse();
    let length=0;
    for(const part of segments){part.start=length;length+=part.length;}
    const turns:MapWalk['turns']=[];
    // Sample across adjacent short OSM segments to treat a rounded bend as
    // one manoeuvre, without simplifying away geometry for map matching.
    for(let i=1;i<segments.length;i++){
      const {start:at,a:xy}=segments[i];
      let l=i-1,r=i;
      while(l>0 && at-segments[l].start<9) l--;
      while(r+1<segments.length && segments[r].start+segments[r].length-at<9) r++;
      const direction=relativeTurn(segments[l].a,xy,segments[r].b);
      if(direction==='straight' || at<3 || length-at<3) continue;
      const prev=turns[turns.length-1];
      if(prev && prev.direction===direction && at-prev.at<15) continue;
      turns.push({at,direction,xy});
    }
    return {segments,turns,length,entry:s.point,exit:t.point,lastGap:t.gap,roads:segments.some(s=>s.road)};
  }
  return {route};
}

// Match only the plausible part of the route, never a nearby later loop.
export function walkProgress(path:MapWalk,xy:Position,along:number) {
  let offset=Infinity,at=0;
  for(const part of path.segments){
    if(part.start>along+42 || part.start+part.length<along-30) continue;
    const hit=project(xy,part.a,part.b);
    const next=part.start+hit.fraction*part.length;
    if(next>along+42 || next<along-30 || hit.gap>=offset) continue;
    offset=hit.gap;
    at=next;
  }
  return {offset,at};
}
