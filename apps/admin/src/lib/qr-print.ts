import type { NavigationPoint, QRCode } from '@baser/types';

type Point = Pick<NavigationPoint, 'id' | 'type' | 'name_ar' | 'name_en' | 'is_active' | 'is_hazard' | 'building_id'>;
type Tag = Pick<QRCode, 'navigation_point_id' | 'code_content'>;
export type Label = { point: Point; code: string; image: string };

export function printableLabels(tags: Tag[], points: Point[], buildings: Set<string>, images: Map<string, string | null>) {
  const index = new Map(points.map(point => [point.id, point]));
  const labels: Label[] = [];
  for (const tag of tags) {
    const point = tag.navigation_point_id && index.get(tag.navigation_point_id);
    const image = images.get(tag.code_content);
    if (!point || !point.is_active || point.is_hazard || !image ||
        (point.building_id && !buildings.has(point.building_id))) continue;
    labels.push({ point, image, code: tag.code_content });
  }
  return labels.sort((a,b) => a.point.name_ar.localeCompare(b.point.name_ar, 'ar', {numeric:true}));
}

export function locationBatch(labels: Label[], type: 'hall' | 'entrance') {
  return labels.filter(({point}) => point.type === type &&
    !/^(نقطة توجيه [0-9]+|الاتجاه (نحو اليمين|نحو اليسار|الى الامام)|انعطف (يميناً|يساراً))$/.test(point.name_ar.trim()));
}

export function renderLabels(doc: Document, labels: Label[]) {
  doc.documentElement.lang = 'ar';
  doc.documentElement.dir = 'rtl';
  doc.title = 'بصير · ملصقات المواقع';
  const style = doc.createElement('style');
  style.textContent = `
    @page { size:A4 portrait; margin:9mm }
    body { margin:0; font-family:Tahoma,Arial,sans-serif; color:#0b2631 }
    main { display:grid; grid-template-columns:repeat(2,94mm); gap:4mm; break-after:page }
    main:last-child { break-after:auto }
    article { box-sizing:border-box; height:89mm; border:.25mm solid #597373; break-inside:avoid;
      display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding:2mm }
    strong { font-size:11pt; color:#005d55 }
    img { width:47mm; height:47mm; flex:none }
    h2 { font-size:15pt; margin:0; line-height:1.35 }
    h2,span,small { overflow-wrap:anywhere; max-width:100% }
    span { font: bold 10pt/1.25 Arial,sans-serif; margin-top:1mm }
    small { margin-top:1mm; font:9pt monospace }
  `;
  doc.head.append(style);
  const pictures: HTMLImageElement[] = [];
  let sheet = doc.createElement('main');
  labels.forEach(({point,code,image},i) => {
    if (i % 6 === 0) {
      sheet = doc.createElement('main');
      doc.body.append(sheet);
    }
    const card = doc.createElement('article');
    const heading = doc.createElement('strong');
    heading.textContent = 'امسح الرمز في تطبيق بصير لسماع اسم الموقع';
    const picture = doc.createElement('img');
    picture.alt = point.name_ar;
    picture.src = image;
    pictures.push(picture);
    const name = doc.createElement('h2');
    name.textContent = point.name_ar;
    const english = doc.createElement('span');
    english.dir = 'ltr';
    english.textContent = point.name_en;
    const serial = doc.createElement('small');
    serial.dir = 'ltr';
    serial.textContent = code;
    card.append(heading, picture, name, english, serial);
    sheet.append(card);
  });
  return pictures;
}
