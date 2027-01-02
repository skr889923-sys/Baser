import { NavigationPoint, Route, RouteStep, RouteType } from '@baser/types';
import SupabaseService from './SupabaseService';
import VoiceService from './VoiceService';
import HapticsService from './HapticsService';
import { publicStep, rankedRoutes, canStartNavigation, guidanceAr, isWaypoint } from '@baser/navigation';

class NavigationService {
  // Helper to calculate geospatial distance in meters using the Haversine formula
  public getDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371e3; // Earth radius in meters
    const phi1 = (lat1 * Math.PI) / 180;
    const phi2 = (lat2 * Math.PI) / 180;
    const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
    const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

    const a =
      Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c; // Distance in meters
  }

  public indoorDestinations(points: NavigationPoint[], entry: string) {
    const door = points.find(p => p.id === entry && p.is_active && p.type === 'entrance');
    return door?.building_id ? points.filter(p => p.is_active && p.building_id === door.building_id &&
      p.id !== entry && !p.is_hazard && !isWaypoint(p)) : [];
  }

  public async checkIndoor(route: Route, steps: RouteStep[], preference: RouteType) {
    const [routes, fresh, points] = await Promise.all([
      SupabaseService.getRoutes(route.start_point_id, route.end_point_id),
      SupabaseService.getRouteSteps(route.id),
      SupabaseService.getNavigationPoints(),
    ]);
    const current = routes.find(candidate => candidate.id === route.id);
    const active = new Set(points.map(point => point.id));
    if (!current || !canStartNavigation(current, fresh, preference) || fresh.length !== steps.length ||
        !fresh.every((step, i) => active.has(step.from_point_id) && active.has(step.to_point_id) &&
          (Object.keys(steps[i]) as (keyof RouteStep)[]).every(key => steps[i][key] === step[key]))) {
      throw new Error('تغيّر المسار الداخلي. توقّف وامسح رمز الموقع لإعادة حساب المسار.');
    }
  }

  // Find the nearest navigation point based on GPS coordinates
  public async getNearestPoint(latitude: number, longitude: number): Promise<NavigationPoint | null> {
    const points = await SupabaseService.getNavigationPoints();
    if (points.length === 0) return null;
    
    let nearestPoint: NavigationPoint | null = null;
    let minDistance = Infinity;

    for (const point of points) {
      if (isWaypoint(point) || point.is_hazard || point.type === 'hazard' || !point.name_ar?.trim() || !point.name_en?.trim()) continue;
      if (point.latitude != null && point.longitude != null && Number.isFinite(point.latitude) && Number.isFinite(point.longitude)) {
        const dist = this.getDistance(latitude, longitude, point.latitude, point.longitude);
        if (dist < minDistance) {
          minDistance = dist;
          nearestPoint = point;
        }
      }
    }
    return nearestPoint;
  }

  public async findGuidance(start: string, end: string, preference: RouteType, points: NavigationPoint[]) {
    const active = new Set(points.filter(point => point.is_active).map(point => point.id));
    const routes = rankedRoutes(await SupabaseService.getRoutes(start, end), preference);
    for (const route of routes) {
      const steps = await SupabaseService.getRouteSteps(route.id);
      if (canStartNavigation(route, steps, preference) && steps.every(step => active.has(step.from_point_id) && active.has(step.to_point_id))) {
        return { route, steps };
      }
    }
    return null;
  }

  // Speak the step direction and text
  public async speakStep(step: RouteStep, isAr: boolean = true): Promise<void> {
    step = publicStep(step);
    const parts = [{ key: `route_step.${step.id}.instruction`, text: isAr ? step.instruction_ar : step.instruction_en }];
    if (step.warning_level === 'caution' || step.warning_level === 'danger') {
      const danger = step.warning_level === 'danger';
      parts.unshift({ key: danger ? 'navigation.danger' : 'navigation.caution',
        text: isAr ? (danger ? 'خطر. توقّف وتحقّق من المسار.' : 'تنبيه، توخّ الحذر في هذا الجزء.')
          : (danger ? 'Danger. Stop and check the route.' : 'Caution on this section.') });
    }
    if (step.direction === 'elevator_up' || step.direction === 'elevator_down') {
      parts.push({ key: 'navigation.elevator_notice', text: isAr ? guidanceAr.elevator
        : 'Check that the elevator has arrived and its doors are open before entering. Confirm arrival after exiting on the required floor.' });
    } else if (step.direction === 'stairs_up' || step.direction === 'stairs_down') {
      parts.push({ key: 'navigation.stairs_notice', text: isAr ? guidanceAr.stairs
        : 'Please be careful using the stairs. Confirm when you reach the required floor.' });
    }
    await VoiceService.speakParts(parts, isAr ? 'ar' : 'en');
  }

  public async triggerHaptic(step: RouteStep): Promise<void> {
    await HapticsService.trigger(step.haptic_pattern);
  }

  public async announceDeviation(isAr: boolean = true): Promise<void> {
    const text = isAr 
      ? guidanceAr.deviation
      : 'You may be off the route. Stop and check your location.';
    
    void HapticsService.trigger('warning');
    await VoiceService.speak(text, isAr ? 'ar' : 'en', 'navigation.deviation_warning');
  }

  public async announceArrival(isAr: boolean = true, destination?: NavigationPoint): Promise<void> {
    const text = destination
      ? (isAr ? 'وصلت إلى ' + destination.name_ar + '.' : 'You have arrived at ' + destination.name_en + '.')
      : isAr ? guidanceAr.arrival
      : 'You have successfully arrived at your destination. Thank you for using Baser.';
    
    void HapticsService.trigger('arrived');
    await VoiceService.speak(text, isAr ? 'ar' : 'en', destination ? undefined : 'navigation.arrival');
  }
}

export default new NavigationService();
