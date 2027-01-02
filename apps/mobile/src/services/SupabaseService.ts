import { publicPoint, publicRoute, publicStep } from '@baser/navigation';
import { fieldReadOnly } from '../lib/field-mode';
import { Building, NavigationPoint, Route, RouteStep, QRCode } from '@baser/types';
import { supabase } from '../lib/supabase';

export type LocatedPoint = NavigationPoint & { building?: Pick<Building, 'name_ar' | 'name_en' | 'code' | 'type' | 'is_active'> | null };
const pointFields = '*,building:buildings(*)';
function inActiveBuilding(point: { building_id?:string|null; building?:{is_active:boolean}|{is_active:boolean}[]|null }) {
  const building=Array.isArray(point.building) ? (point.building.length===1 ? point.building[0] : null) : point.building;
  return !point.building_id || building?.is_active === true;
}

class SupabaseService {
  public async getBuildings(): Promise<Building[]> {
    const { data, error } = await supabase.from('buildings').select('*').eq('is_active', true);
    if (error) throw error;
    return data || [];
  }

  public async getNavigationPoints(buildingId?: string | null): Promise<LocatedPoint[]> {
    let query = supabase.from('navigation_points').select(pointFields).eq('is_active', true);
    if (buildingId) query = query.eq('building_id', buildingId);
    const { data, error } = await query;
    if (error) throw error;
    return (data || []).filter(inActiveBuilding).map(publicPoint);
  }

  // The public reference layer only needs outdoor markers and restrictions.
  // Refresh these without fetching recordings, descriptions or turn scripts.
  public async mapDirectory(signal: AbortSignal) {
    const [points,routes,steps]=await Promise.all([
      supabase.from('navigation_points').select('id,name_ar,name_en,latitude,longitude,is_active,is_hazard,is_accessible,floor_id,building_id,building:buildings(is_active)',{count:'exact'}).eq('is_active',true).abortSignal(signal),
      supabase.from('routes').select('id,status,start_point_id,end_point_id',{count:'exact'}).abortSignal(signal),
      supabase.from('route_steps').select('from_point_id,to_point_id,warning_level',{count:'exact'}).neq('warning_level','none').abortSignal(signal),
    ]);
    for(const result of [points,routes,steps]){
      if(result.error || !result.data || result.data.length!==result.count) throw new Error('Incomplete restriction data');
    }
    const blocked:string[]=[],caution:string[]=[];
    for(const row of routes.data!) if(row.status!=='active') blocked.push(row.start_point_id,row.end_point_id);
    for(const row of steps.data!) (row.warning_level==='caution'?caution:blocked).push(row.from_point_id,row.to_point_id);
    const revision=JSON.stringify([routes.data!.map(r=>r.id+r.status).sort(),blocked.sort(),caution.sort()]);
    return {points:points.data!.filter(inActiveBuilding),routes:[],steps:[],limits:{blocked,caution,revision}};
  }

  // Read one complete directory without transmitting the browser's location.
  public async walkDirectory(signal: AbortSignal) {
    const [points, routes, steps] = await Promise.all([
      supabase.from('navigation_points').select(pointFields, { count: 'exact' }).eq('is_active', true).abortSignal(signal),
      supabase.from('routes').select('*', { count: 'exact' }).abortSignal(signal),
      supabase.from('route_steps').select('*', { count: 'exact' }).abortSignal(signal),
    ]);
    for (const result of [points, routes, steps]) {
      if (result.error || !result.data || result.count !== result.data.length) throw new Error('Incomplete walking directory');
    }
    return { points: (points.data as LocatedPoint[]).filter(inActiveBuilding), routes: routes.data as Route[], steps: steps.data as RouteStep[] };
  }

  public async getRoutes(startPointId: string, endPointId: string): Promise<Route[]> {
    const { data, error } = await supabase.from('routes').select('*').eq('status', 'active')
      .eq('start_point_id', startPointId).eq('end_point_id', endPointId);
    if (error) throw error;
    return (data || []).map(publicRoute);
  }

  public async getRouteSteps(routeId: string): Promise<RouteStep[]> {
    const { data, error } = await supabase.from('route_steps').select('*').eq('route_id', routeId).order('step_order', { ascending: true });
    if (error) throw error;
    return (data || []).map(publicStep);
  }

  public async getQRCode(pointId: string): Promise<QRCode | undefined> {
    const { data, error } = await supabase.from('qr_codes').select('*').eq('navigation_point_id', pointId).single();
    if (error) {
      console.error('[SupabaseService] Error fetching QR:', error);
      return undefined;
    }
    return data || undefined;
  }

  public async getQRCodeByContent(content: string): Promise<QRCode | undefined> {
    const { data, error } = await supabase.from('qr_codes').select('*').eq('code_content', content).maybeSingle();
    if (error) throw error;
    return data || undefined;
  }

  public async getNavigationPointById(pointId: string): Promise<NavigationPoint | undefined> {
    const { data, error } = await supabase.from('navigation_points').select(pointFields).eq('id', pointId).eq('is_active', true).maybeSingle();
    if (error) throw error;
    return data && inActiveBuilding(data) ? publicPoint(data) : undefined;
  }

  public async logQRScan(content: string): Promise<void> {
    if (fieldReadOnly) return;
    const { error } = await supabase.rpc('record_qr_scan', { qr_content: content });
    // Scan telemetry must not prevent valid positioning, and must never change a QR binding.
    if (error) console.warn('[SupabaseService] QR scan could not be recorded');
  }
}

export default new SupabaseService();
