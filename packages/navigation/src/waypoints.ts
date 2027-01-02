import type { NavigationPoint, Route, RouteStep } from '@baser/types';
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

export function publicStep(step: RouteStep): RouteStep {
  const { instruction_ar: ar, instruction_en: en, distance_meters: meters } = step;
  let instruction_ar = guidanceText(ar, 'ar');
  let instruction_en = guidanceText(en, 'en');
  // Only shorten the old generated template. Preserve authored warnings,
  // actual turn verbs, non-walking instructions and their exact distances.
  if (step.direction === 'straight' && Number.isFinite(meters) && meters > 0) {
    const targetAr = /^توجه من [^.!؟،]+? إلى (.+) لمسافة [0-9.]+ متر\.$/.exec(ar);
    const targetEn = /^Proceed from [^.!?]+? to (.+) for [0-9.]+ meters\.$/.exec(en);
    if (ar !== instruction_ar && targetAr && ar.endsWith(' لمسافة ' + meters + ' متر.')) {
      const target = guidanceText(targetAr[1], 'ar').replace(/^الممر المؤدي إلى /, '');
      instruction_ar = 'واصل السير لمسافة ' + metersAr(meters) + ' باتجاه ' + target + '.';
    }
    if (en !== instruction_en && targetEn && en.endsWith(' for ' + meters + ' meters.')) {
      const target = guidanceText(targetEn[1], 'en').replace(/^Path to /, '');
      instruction_en = 'Continue for ' + meters + (meters === 1 ? ' meter' : ' meters') + ' toward ' + target + '.';
    }
  }
  return { ...step, instruction_ar, instruction_en };
}
