import type { DirectionType, NavigationPoint, Route, RouteStep } from '@baser/types';
import { waypointCatalog } from './waypoint-catalog';
import { metersAr } from './guidance-text';

type Language = 'ar' | 'en';
type Names = Pick<NavigationPoint, 'name_ar' | 'name_en'>;
const byId = new Map(waypointCatalog.map(([id, code, type, name_ar, name_en]) =>
  [id as string, { code, type, name_ar, name_en }] as const));
const byCode = new Map(Array.from(byId.values(), row => [row.code as string, row]));
const reference = /(?:نقط[ةه]\s*(?:ال)?توجي[هة]|\bway[\s-]*point|\bWP)\s*(?:رقم|no\.?)?\s*[-:#]?\s*([0-9٠-٩۰-۹]+)/gi;
const digits = (value: string) => value.replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) % 16));

export const waypointFor = (id: string) => byId.get(id);

export function isWaypoint(point: Partial<Names> & {id?: string; routingOnly?: boolean}) {
  return point.routingOnly || byId.has(point.id || '') ||
    /^(?:نقط[ةه]\s*(?:ال)?توجي[هة]|الاتجاه (?:نحو اليمين|نحو اليسار|الى الامام)|انعطف (?:يميناً|يساراً))/.test(point.name_ar?.trim() || '') ||
    /^(?:way[\s-]*point|WP)\s*[-:#]?\s*[0-9٠-٩۰-۹]/i.test(point.name_en?.trim() || '');
}

// These pairs have separate QR bindings. Distinguish the recorded positions
// by their relative coordinates, without claiming a particular entrance.
const pairedPlaces = [
  ['البوابة الرئيسية', 'Main Gate', 'الشرقية', 'الغربية', 'east', 'west'],
  ['مبنى ب بكلية الآداب', 'Faculty of Arts, Building B', 'الجنوبية الغربية', 'الشمالية الشرقية', 'southwest', 'northeast'],
  ['قسم النبات والميكروبيولوجيا بكلية العلوم', 'Botany and Microbiology, Faculty of Science', 'الشمالية', 'الجنوبية', 'north', 'south'],
];

// Input-only aliases for users who still say the previous directory names.
export function pairedPlaceSearchTerms() {
  return pairedPlaces.flatMap(([ar,en]) => [1,2].flatMap(n => {
    const arabic = ar + ' · نقطة ' + n;
    const english = en + ' · Point ' + n;
    return [
      { alias: arabic, name: guidanceText(arabic,'ar') },
      { alias: english, name: guidanceText(english,'en') },
    ];
  }));
}

export function guidanceText(text: string, language: Language): string {
  if (!text) return text;
  const ar = language === 'ar';
  let result = text.replace(reference, (_, raw: string) => {
    const row = byCode.get(digits(raw).padStart(3, '0'));
    return ar ? row?.name_ar || 'موضع على المسار' : row?.name_en || 'a location along the route';
  });
  for (const [arabic, english, first, second, a, b] of pairedPlaces) {
    result = result.split(arabic + ' · نقطة 1').join(arabic + ' · الجهة ' + first)
      .split(arabic + ' · نقطة 2').join(arabic + ' · الجهة ' + second)
      .split(english + ' · Point 1').join(english + ' · ' + a + ' side')
      .split(english + ' · Point 2').join(english + ' · ' + b + ' side');
  }
  return result.replace(/\s*·\s*(?:نقطة|Point)\s*[0-9٠-٩۰-۹]+/gi, '');
}

export function publicNames<T extends Names>(row: T): T {
  return { ...row, name_ar: guidanceText(row.name_ar, 'ar'), name_en: guidanceText(row.name_en, 'en') };
}

export function publicPoint<T extends NavigationPoint>(point: T): T {
  const row = byId.get(point.id);
  const legacy = row && point.name_ar === 'نقطة توجيه ' + row.code;
  return {
    ...publicNames(point), routingOnly: isWaypoint(point), type: legacy ? row.type : point.type,
    description_ar: point.description_ar === 'تم إنشاؤه عبر لوحة التحكم' ? '' : guidanceText(point.description_ar, 'ar'),
    description_en: point.description_en === 'Created via admin panel' ? '' : guidanceText(point.description_en, 'en'),
    audio_instruction_ar: guidanceText(point.audio_instruction_ar, 'ar'),
    audio_instruction_en: guidanceText(point.audio_instruction_en, 'en'),
  };
}

export function publicRoute(route: Route): Route {
  return publicNames(route);
}

const movement: Record<DirectionType, [string,string]> = {
  straight: ['واصل السير', 'Continue straight'],
  left: ['انعطف يسارًا', 'Turn left'],
  right: ['انعطف يمينًا', 'Turn right'],
  slight_left: ['مِل قليلًا إلى اليسار', 'Bear left'],
  slight_right: ['مِل قليلًا إلى اليمين', 'Bear right'],
  u_turn: ['استدر إلى الخلف', 'Make a U-turn'],
  stairs_up: ['اصعد الدرج', 'Go up the stairs'],
  stairs_down: ['انزل الدرج', 'Go down the stairs'],
  elevator_up: ['استخدم المصعد للصعود', 'Take the elevator up'],
  elevator_down: ['استخدم المصعد للنزول', 'Take the elevator down'],
};

export function movementInstruction(direction: DirectionType, meters: number) {
  const [ar, en] = movement[direction];
  const straight = direction === 'straight';
  return {
    instruction_ar: ar + (straight ? ' لمسافة ' : '. المسافة ') + metersAr(meters) + '.',
    instruction_en: en + (straight ? ' for ' : '. Distance: ') + meters + (meters === 1 ? ' meter.' : ' meters.'),
  };
}

// Convert only the generated formats. Surveyed text may contain a crossing,
// a floor number or a hazard that cannot be reconstructed from direction.
export function publicStep(step: RouteStep): RouteStep {
  const { instruction_ar: ar, instruction_en: en, distance_meters: m, direction } = step;
  if (!movement[direction] || !Number.isFinite(m) || m <= 0) return step;
  const [verbAr, verbEn] = movement[direction];
  const simple = movementInstruction(direction, m);
  const target = (text: string, start: string, end: string) =>
    text.startsWith(start) && text.endsWith(end) &&
    !/[.!?؟،؛;\n]/.test(text.slice(start.length,-end.length).replace(/د\. |Dr\. /g,''));
  const straight = direction === 'straight';
  const generatedAr = (straight && (
    target(ar, 'توجه من ', ' لمسافة '+m+' متر.') && ar.includes(' إلى ') ||
    target(ar, 'واصل السير لمسافة '+metersAr(m)+' باتجاه ', '.'))) ||
    (straight ? ['تقدّم للأمام','تقدّم إلى الأمام'] : [verbAr]).some(verb =>
      target(ar, verb+' باتجاه ', '. مسافة الخطوة '+m+' متر.') ||
      target(ar, verb+' باتجاه ', '. مسافة الخطوة '+metersAr(m)+'.'));
  const generatedEn = (straight && (
    target(en, 'Proceed from ', ' for '+m+' meters.') && en.includes(' to ') ||
    target(en, 'Continue for '+m+(m === 1 ? ' meter' : ' meters')+' toward ', '.'))) ||
    target(en, verbEn+' toward ', '. Step distance '+m+' metres.') ||
    target(en, verbEn+' toward ', '. Step distance: '+m+(m === 1 ? ' meter.' : ' meters.'));
  return { ...step,
    instruction_ar: generatedAr ? simple.instruction_ar : quietText(ar, 'ar'),
    instruction_en: generatedEn ? simple.instruction_en : quietText(en, 'en'),
  };
}

// Retain the complete warning in custom instructions while suppressing internal labels.
const labels = waypointCatalog.flatMap(row => [row[3],row[4]]).sort((a,b)=>b.length-a.length);
export function quietText(text:string, language:Language) {
  if (!text) return text;
  const placeholder = language==='ar' ? 'هذا الموضع' : 'this location';
  let result = guidanceText(text.replace(reference, placeholder), language);
  for (const label of labels) {
    if (result.includes(label)) result = result.split(label).join(placeholder);
  }
  return result;
}
