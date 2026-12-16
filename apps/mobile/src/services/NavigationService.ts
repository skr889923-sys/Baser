import { NavigationPoint, RouteStep, RouteType } from '@baser/types';
import SupabaseService from './SupabaseService';
import VoiceService from './VoiceService';
import HapticsService from './HapticsService';
import { rankedRoutes, canStartNavigation, guidanceAr } from '@baser/navigation';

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

  // Cross-Track Error (distance from point to a line segment) in meters
  public getCrossTrackDistance(
    userLat: number, userLon: number,
    startLat: number, startLon: number,
    endLat: number, endLon: number
  ): number {
    const R = 6371e3;
    const d13 = this.getDistance(startLat, startLon, userLat, userLon) / R;
    const theta13 = this.getBearing(startLat, startLon, userLat, userLon);
    const theta12 = this.getBearing(startLat, startLon, endLat, endLon);
    const dxt = Math.asin(Math.sin(d13) * Math.sin(theta13 - theta12));
    return Math.abs(dxt * R);
  }

  public getBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const phi1 = lat1 * Math.PI / 180;
    const phi2 = lat2 * Math.PI / 180;
    const lambda1 = lon1 * Math.PI / 180;
    const lambda2 = lon2 * Math.PI / 180;
    const y = Math.sin(lambda2 - lambda1) * Math.cos(phi2);
    const x = Math.cos(phi1) * Math.sin(phi2) -
              Math.sin(phi1) * Math.cos(phi2) * Math.cos(lambda2 - lambda1);
    return Math.atan2(y, x);
  }

  // Find the nearest navigation point based on GPS coordinates
  public async getNearestPoint(latitude: number, longitude: number): Promise<NavigationPoint | null> {
    const points = await SupabaseService.getNavigationPoints();
    if (points.length === 0) return null;
    
    let nearestPoint: NavigationPoint | null = null;
    let minDistance = Infinity;

    for (const point of points) {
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
    const parts = [{ key: `route_step.${step.id}.instruction`, text: isAr ? step.instruction_ar : step.instruction_en }];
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

  public async announceArrival(isAr: boolean = true): Promise<void> {
    const text = isAr 
      ? guidanceAr.arrival
      : 'You have successfully arrived at your destination. Thank you for using Baseera.';
    
    void HapticsService.trigger('arrived');
    await VoiceService.speak(text, isAr ? 'ar' : 'en', 'navigation.arrival');
  }
}

export default new NavigationService();
