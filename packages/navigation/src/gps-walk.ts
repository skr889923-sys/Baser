import type { NavigationPoint, Route, RouteStep, RouteType } from '@baser/types';
import { publicNames, isWaypoint } from './waypoints';
import { distance, type Position } from './network';
import { canStartNavigation } from './route-policy';
import { segmentDistance, type WalkFix } from './walking';

type WalkPoint = Pick<NavigationPoint,'id'|'name_ar'|'name_en'|'is_active'|'is_hazard'|'is_accessible'|'floor_id'|'latitude'|'longitude'>;
export type WalkDirectory = {
  points: WalkPoint[];
  routes: Route[];
  steps: RouteStep[];
  limits?: {blocked:string[]; caution:string[]; revision:string};
};
export type WalkMarker = { id: string; ar: string; en: string; xy: Position };
export type GpsPlan = {
  start: WalkMarker | null;
  targets: WalkMarker[];
  signature: string;
};
export const fixLifetime = 10000;

export function gpsPosition(fix: WalkFix, now: number): Position | null {
  const {latitude, longitude, accuracy} = fix.coords;
  if (!Number.isFinite(fix.timestamp) || now < fix.timestamp || now-fix.timestamp > fixLifetime ||
      !accuracy || !Number.isFinite(accuracy) || accuracy <= 0 || accuracy > 10 ||
      !Number.isFinite(latitude) || Math.abs(latitude)>90 ||
      !Number.isFinite(longitude) || Math.abs(longitude)>180) return null;
  return [longitude, latitude];
}

// Only use recorded, directed connections. A nearby point is never an implicit
// connection from the phone to a path. The companion must confirm the start.
export function walkDirectory(data: WalkDirectory, preference: RouteType) {
  const markers = new Map<string, WalkMarker>();
  const blocked = new Set<string>();
  const intermediate = new Set<string>();
  for (const p of data.points) {
    const {latitude:y, longitude:x} = p;
    if (!p.is_active || p.floor_id || x == null || y == null ||
        !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x)>180 || Math.abs(y)>90) continue;
    const names = publicNames(p);
    markers.set(p.id, {id:p.id, ar:names.name_ar, en:names.name_en, xy:[x,y]});
    if (isWaypoint(p)) intermediate.add(p.id);
    if (p.is_hazard !== false || p.is_accessible !== true) blocked.add(p.id);
  }
  const byRoute = new Map<string, RouteStep[]>();
  for (const step of data.steps) {
    if (!byRoute.has(step.route_id)) byRoute.set(step.route_id, []);
    byRoute.get(step.route_id)!.push(step);
  }
  type Edge = {route: Route; steps: RouteStep[]};
  const outgoing = new Map<string, Edge[]>();
  for (const route of data.routes) {
    const steps = (byRoute.get(route.id) || []).sort((a,b)=>a.step_order-b.step_order);
    if (route.has_stairs !== false || !canStartNavigation(route, steps, preference) ||
        steps.some(s=>s.warning_level !== 'none' || s.direction.includes('_up') || s.direction.includes('_down') ||
          [s.from_point_id,s.to_point_id].some(id=>!markers.has(id) || blocked.has(id)))) continue;
    if (!outgoing.has(route.start_point_id)) outgoing.set(route.start_point_id, []);
    outgoing.get(route.start_point_id)!.push({route,steps});
  }

  function connect(start: string, end: string): Edge[] | null {
    const cost = new Map([[start,0]]);
    const path = new Map<string, Edge>();
    const open = new Set([start]);
    while (open.size) {
      const id = Array.from(open).reduce((a,b)=>cost.get(a)! <= cost.get(b)! ? a : b);
      if (id === end) {
        const result: Edge[] = [];
        for (let at=end; at!==start;) {
          const edge = path.get(at)!;
          result.unshift(edge);
          at = edge.route.start_point_id;
        }
        return result;
      }
      open.delete(id);
      for (const edge of outgoing.get(id) || []) {
        const next = edge.route.end_point_id;
        const candidate = cost.get(id)! + edge.route.distance_meters;
        if (candidate >= (cost.get(next) ?? Infinity)) continue;
        cost.set(next, candidate);
        path.set(next, edge);
        open.add(next);
      }
    }
    return null;
  }

  function plan(startId: string | null, endId: string): GpsPlan | null {
    const end = markers.get(endId);
    if (!end || blocked.has(endId) || intermediate.has(endId)) return null;
    const edges = startId && startId !== endId ? connect(startId,endId) : null;
    const start = edges && startId ? markers.get(startId)! : null;
    const targets = edges ? edges.flatMap(e=>e.steps.map(s=>markers.get(s.to_point_id)!)) : [end];
    const signature = JSON.stringify([start,targets,edges?.map(e=>[e.route.id,e.route.distance_meters,
      e.steps.map(s=>[s.id,s.distance_meters,s.direction])])]);
    return {start,targets,signature};
  }
  function locate(xy: Position, accuracy: number, endId: string) {
    const [first,second] = Array.from(markers.values()).map(m=>({id:m.id,d:distance(xy,m.xy)})).sort((a,b)=>a.d-b.d);
    if (!first || first.d>120) return 'outside';
    if (blocked.has(first.id) && first.d<=15) return 'blocked';
    const certain = first.d<=15 && (!second || second.d-first.d>accuracy*2);
    return plan(certain ? first.id : null,endId) || 'blocked';
  }
  return {locate,plan};
}

export function compassIndex(from: Position, to: Position) {
  const east = (to[0]-from[0])*Math.cos(from[1]*Math.PI/180);
  return (Math.round(Math.atan2(east,to[1]-from[1])*4/Math.PI)+8)%8;
}

// Nearness is a prompt to check a sign, never automatic arrival. The chord
// between markers is an uncertainty bound, not a surveyed pedestrian path.
export function trackMarker(from: WalkMarker | null, target: WalkMarker) {
  let last: WalkFix | undefined;
  let near = 0, evidence = -Infinity, best = Infinity;
  return (fix: WalkFix, now: number) => {
    const xy = gpsPosition(fix,now);
    const before = last && gpsPosition(last,now);
    if (!xy || (last && !before)) return 'lost';
    if (last && fix.timestamp<=last.timestamp) return 'duplicate';
    const accuracy = fix.coords.accuracy!;
    const meters = distance(xy,target.xy);
    if (last && before && distance(xy,before) > accuracy + last.coords.accuracy! + 3*(fix.timestamp-last.timestamp)/1000) return 'jump';
    last = fix;
    best = Math.min(meters,best);
    if (from && (segmentDistance(xy,[from.xy,target.xy]) > 15 + accuracy || meters-best > 18+accuracy)) return 'deviation';
    if (meters>9 || accuracy>8) near=0;
    else if (fix.timestamp-evidence>=1000) {
      near++;
      evidence=fix.timestamp;
    }
    return {meters, accuracy, bearing:compassIndex(xy,target.xy), check:near>=3, receding:meters-best>12+accuracy};
  };
}
