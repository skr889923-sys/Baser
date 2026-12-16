import { distance, metersAr } from '@baser/navigation';
import type { DirectionType, HapticPatternType, NavigationPoint } from '@baser/types';

type Point = Pick<NavigationPoint, 'latitude' | 'longitude'>;

export function estimateRouteMeters(start: Point, end: Point): number | null {
  if (start.latitude == null || start.longitude == null || end.latitude == null || end.longitude == null) return null;
  if (Math.abs(start.latitude) > 90 || Math.abs(end.latitude) > 90 || Math.abs(start.longitude) > 180 || Math.abs(end.longitude) > 180) return null;
  const meters = Math.round(distance([start.longitude, start.latitude], [end.longitude, end.latitude]) * 10) / 10;
  return Number.isFinite(meters) && meters > 0 ? meters : null;
}

export const directions: Record<DirectionType, [string, string, HapticPatternType]> = {
  straight: ['تقدّم إلى الأمام', 'Continue straight', 'continue'],
  left: ['انعطف يسارًا', 'Turn left', 'turn_left'],
  right: ['انعطف يمينًا', 'Turn right', 'turn_right'],
  slight_left: ['مِل قليلًا إلى اليسار', 'Bear left', 'turn_left'],
  slight_right: ['مِل قليلًا إلى اليمين', 'Bear right', 'turn_right'],
  u_turn: ['استدر إلى الخلف', 'Make a U-turn', 'warning'],
  stairs_up: ['اصعد الدرج', 'Go up the stairs', 'warning'],
  stairs_down: ['انزل الدرج', 'Go down the stairs', 'warning'],
  elevator_up: ['استخدم المصعد للصعود', 'Take the elevator up', 'continue'],
  elevator_down: ['استخدم المصعد للنزول', 'Take the elevator down', 'continue'],
};

export const hapticLabels: Record<HapticPatternType, string> = {
  continue: 'استمرار', turn_left: 'انعطاف إلى اليسار', turn_right: 'انعطاف إلى اليمين', warning: 'تحذير', arrived: 'وصول', emergency: 'طوارئ',
};

export function firstStep(direction: DirectionType, end: Pick<NavigationPoint, 'name_ar' | 'name_en'>, meters: number, stairs: boolean) {
  const [arabic, english, haptic_pattern] = directions[direction];
  return {
    direction, haptic_pattern, warning_level: stairs || direction.startsWith('stairs_') ? 'caution' as const : 'none' as const,
    instruction_ar: `${arabic} باتجاه ${end.name_ar}. مسافة الخطوة ${metersAr(meters)}.`,
    instruction_en: `${english} toward ${end.name_en}. Step distance: ${meters} ${meters === 1 ? 'meter' : 'meters'}.`,
  };
}
