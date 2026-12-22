// Read-only. Use the same public key, route policy and visibility rules as the phone.
const { readFileSync } = require('node:fs');
const { parseEnv } = require('node:util');
const { canStartNavigation } = require('../.test-build/packages/navigation/src/route-policy.js');

async function main() {
  const env = parseEnv(readFileSync('apps/mobile/.env', 'utf8'));
  const base = new URL(env.EXPO_PUBLIC_SUPABASE_URL);
  const apikey = env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (base.protocol !== 'https:' || !apikey) throw Error('Missing mobile HTTPS URL or public key');
  console.log('Mobile project', base.hostname);

  async function rows(table, fields, filter = '') {
    const data = [];
    while (true) {
      const url = new URL('/rest/v1/' + table + '?' + filter, base);
      url.searchParams.set('select', fields);
      url.searchParams.set('offset', data.length);
      url.searchParams.set('limit', 500);
      url.searchParams.set('order', 'id');
      const result = await fetch(url, { headers: { apikey, Prefer: 'count=exact' },
        redirect: 'error', signal: AbortSignal.timeout(20000) });
      if (!result.ok) {
        const code = (await result.json()).code;
        throw Object.assign(Error(table + ' HTTP ' + result.status + ' ' + code), { code });
      }
      const total = Number(result.headers.get('content-range')?.split('/')[1]);
      const page = await result.json();
      data.push(...page);
      if (total === data.length) return data;
      if (!Number.isInteger(total) || !page.length || data.length > total) throw Error('Incomplete read of ' + table);
    }
  }

  const [buildings, points, routes, steps, qr, floors, networks] = await Promise.all([
    rows('buildings','id','is_active=eq.true'),
    rows('navigation_points','id,name_ar,building_id,indoor_x,indoor_y,floor_id','is_active=eq.true'),
    rows('routes','id,status,start_point_id,end_point_id,distance_meters,wheelchair_accessible,has_stairs,visually_impaired_friendly','status=eq.active'),
    rows('route_steps','id,route_id,step_order,from_point_id,to_point_id,distance_meters,instruction_ar,instruction_en,direction,haptic_pattern,warning_level'),
    rows('qr_codes','id,navigation_point_id'),
    rows('floors','id,building_id'),
    rows('campus_networks','id','is_published=eq.true')
  ]);
  let mapColumns = true;
  try { await rows('floors','id,map_revision,map_corridors'); }
  catch (error) {
    if (error.code !== '42703') throw error;
    mapColumns = false;
  }
  const activeBuildings = new Set(buildings.map(b => b.id));
  const active = points.filter(p => !p.building_id || activeBuildings.has(p.building_id));
  const ids = new Set(active.map(p => p.id));
  const starts = new Set(qr.map(q => q.navigation_point_id).filter(id => ids.has(id)));
  const plans = new Map(floors.map(f => [f.id, f.building_id]));
  const placed = active.filter(p => p.floor_id && plans.get(p.floor_id) === p.building_id &&
    [p.indoor_x,p.indoor_y].every(n => Number.isFinite(n) && n >= 0 && n <= 100));
  const byRoute = new Map();
  for (const step of steps.sort((a,b) => a.step_order - b.step_order)) {
    if (!byRoute.has(step.route_id)) byRoute.set(step.route_id, []);
    byRoute.get(step.route_id).push(step);
  }
  console.table({ mapColumns, activeBuildings: buildings.length, activePoints: active.length,
    floors: floors.length, placedPoints: placed.length, publishedNetworks: networks.length,
    activeRoutes: routes.length, boundQRStarts: starts.size });
  const checks = {};
  const names = new Map(active.map(p => [p.id, p.name_ar?.trim().replace(/\s+/g, ' ')]));
  const qrLabels = new Map();
  for (const mode of ['fastest','blind_friendly','wheelchair','safe_accessible']) {
    const valid = routes.filter(route => {
      const leg = byRoute.get(route.id) || [];
      return canStartNavigation(route, leg, mode) && leg.every(s => ids.has(s.from_point_id) && ids.has(s.to_point_id));
    });
    const fromQR = valid.filter(r => starts.has(r.start_point_id));
    checks[mode] = { valid: valid.length, fromQR: fromQR.length };
    for (const route of fromQR) {
      const key = JSON.stringify([route.start_point_id, names.get(route.end_point_id)]);
      if (!qrLabels.has(key)) qrLabels.set(key, new Set());
      qrLabels.get(key).add(route.end_point_id);
    }
  }
  console.table(checks);
  const ambiguous = [...qrLabels.values()].filter(destinations => destinations.size > 1);
  console.log('Repeated Arabic labels for distinct destinations from the same QR start:', ambiguous.length);
  console.log('Counts only. Check RPC permissions, survey evidence and directions separately.');
  if (!mapColumns || !placed.length || !networks.length || !checks.fastest.fromQR || ambiguous.length) process.exitCode = 2;
}
main().catch(error => { console.error(error.message, error.cause?.code || ''); process.exitCode = 1; });
