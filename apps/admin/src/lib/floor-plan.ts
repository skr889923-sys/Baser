import type { Floor, NavigationPoint } from '@baser/types';

export type Position = { x: number; y: number };
export type Corridor = [string, string];
export type FloorRow = Floor & { map_revision: number; map_corridors: Corridor[] };
export type Draft = { image: string; positions: Record<string, Position>; paths: Corridor[] };

export function percentage(n: number) {
  return Math.min(100,Math.max(0,Math.round(n * 100) / 100));
}

export function placeOnPlan(left: number, top: number, bounds: Pick<DOMRect,'left'|'top'|'width'|'height'>) {
  if (!bounds.width || !bounds.height) return null;
  return { x: percentage(100*(left-bounds.left)/bounds.width), y: percentage(100*(top-bounds.top)/bounds.height) };
}

export function validImage(url: string) {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return url.startsWith('https://') && !parsed.username && !parsed.password && !/\s/.test(url) && url.length <= 2048;
  } catch { return false; }
}

export function readPlan(floor: FloorRow, points: NavigationPoint[]): Draft {
  const positions: Draft['positions'] = {};
  for (const point of points) {
    const { indoor_x:x, indoor_y:y } = point;
    if (point.floor_id === floor.id && point.building_id === floor.building_id &&
        x != null && y != null && x>=0 && x<=100 && y>=0 && y<=100) positions[point.id] = {x,y};
  }
  const paths = floor.map_corridors.filter(pair => Array.isArray(pair) && pair.length===2 &&
    pair.every(id => Object.hasOwn(positions,id)));
  return { image: floor.map_image_url || '', positions, paths };
}

export function connect(plan: Draft, a: string, b: string): Draft {
  if (!plan.positions[a] || !plan.positions[b] || a===b) throw new Error('حدّد نقطتين مختلفتين على المخطط.');
  if (plan.paths.some(pair=>pair.includes(a) && pair.includes(b))) throw new Error('الممر موجود بين هاتين النقطتين.');
  return {...plan, paths:[...plan.paths,[a,b]]};
}

export function unplace(plan: Draft, id: string): Draft {
  const positions = {...plan.positions};
  delete positions[id];
  return {...plan, positions, paths:plan.paths.filter(pair=>!pair.includes(id))};
}

export function mapPayload(floor: FloorRow, points: NavigationPoint[], original: Draft, draft: Draft) {
  if (!validImage(draft.image)) throw new Error('أدخل رابط HTTPS صالحًا للصورة أو اتركه فارغًا.');
  const placements = points.flatMap(p=>{
    const before = original.positions[p.id], after = draft.positions[p.id];
    if (before?.x === after?.x && before?.y === after?.y) return [];
    return [{id:p.id, x:after?.x ?? null, y:after?.y ?? null, version:p.updated_at}];
  });
  return {floor_key:floor.id, expected_revision:floor.map_revision, image_url:draft.image || null, placements, corridors:draft.paths};
}
