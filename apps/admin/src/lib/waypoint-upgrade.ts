import { publicRoute, publicStep, waypointFor } from '@baser/navigation';
import type { NavigationPoint, Route, RouteStep } from '@baser/types';
import type { SupabaseClient } from '@supabase/supabase-js';

type Table = 'navigation_points' | 'routes' | 'route_steps';
type Change = {
  table: Table;
  match: Record<string, string | number>;
  patch: Record<string, string>;
  before: string;
  after: string;
};

export function waypointChanges(points: NavigationPoint[], routes: Route[], steps: RouteStep[]) {
  const changes: Change[] = [];
  const known = points.filter(p => waypointFor(p.id));
  if (new Set(known.map(p => p.id)).size !== 83) throw Error('لم يكتمل تحميل نقاط التوجيه الـ٨٣.');
  // Work from instructions back to point names. Each write compares the
  // previewed values so an interrupted run can safely be previewed again.
  for (const s of steps) {
    if (!waypointFor(s.from_point_id) && !waypointFor(s.to_point_id)) continue;
    const { instruction_ar, instruction_en } = publicStep(s);
    if (instruction_ar === s.instruction_ar && instruction_en === s.instruction_en) continue;
    changes.push({table:'route_steps', before:s.instruction_ar, after:instruction_ar,
      match:{ id:s.id, route_id:s.route_id, from_point_id:s.from_point_id, to_point_id:s.to_point_id,
        instruction_ar:s.instruction_ar, instruction_en:s.instruction_en, direction:s.direction,
        distance_meters:s.distance_meters, warning_level:s.warning_level },
      patch:{ instruction_ar, instruction_en }});
  }
  for (const r of routes) {
    if (!waypointFor(r.start_point_id) && !waypointFor(r.end_point_id)) continue;
    const { name_ar, name_en } = publicRoute(r);
    if (name_ar === r.name_ar && name_en === r.name_en) continue;
    changes.push({table:'routes', before:r.name_ar, after:name_ar,
      match:{ id:r.id, name_ar:r.name_ar, name_en:r.name_en, updated_at:r.updated_at }, patch:{ name_ar, name_en }});
  }
  for (const p of known) {
    const { code, name_ar, name_en, type } = waypointFor(p.id)!;
    if (p.name_ar !== 'نقطة توجيه ' + code || p.name_en !== 'Waypoint ' + code || p.type !== 'entrance') continue;
    changes.push({table:'navigation_points', before:p.name_ar, after:name_ar,
      match:{ id:p.id, name_ar:p.name_ar, name_en:p.name_en, type:p.type, updated_at:p.updated_at },
      patch:{ name_ar, name_en, type }});
  }
  return changes;
}

export async function previewWaypoints(client: SupabaseClient) {
  const [points, routes, steps] = await Promise.all([
    client.from('navigation_points').select('*', {count:'exact'}),
    client.from('routes').select('*', {count:'exact'}),
    client.from('route_steps').select('*', {count:'exact'}),
  ]);
  for (const result of [points, routes, steps]) {
    if (result.error || !result.data || result.count !== result.data.length) throw Error('تعذّر تحميل الدليل كاملًا.');
  }
  return waypointChanges(points.data!, routes.data!, steps.data!);
}

export async function applyWaypoints(client: SupabaseClient, changes: Change[], progress: (done: number) => void) {
  let done = 0;
  for (const table of ['route_steps', 'routes', 'navigation_points'] as const) {
    const rows = changes.filter(row => row.table === table);
    for (let i = 0; i < rows.length; i += 5) {
      const results = await Promise.allSettled(rows.slice(i, i + 5).map(async ({ match, patch }) => {
        const update = table === 'route_steps' ? patch : { ...patch, updated_at: new Date().toISOString() };
        const {data, error} = await client.from(table).update(update).match(match).select('*').maybeSingle();
        if (error || data?.id !== match.id || Object.entries(patch).some(([key,value]) => data[key] !== value)) {
          throw Error('تعذّر تأكيد تعديل ' + (table === 'route_steps' ? 'التعليمة' : table === 'routes' ? 'المسار' : 'النقطة') +
            (error?.code ? ' (' + error.code + ')' : '، ربما تغيّرت البيانات'));
        }
        progress(++done);
      }));
      for (const result of results) if (result.status === 'rejected') throw result.reason;
    }
  }
}
