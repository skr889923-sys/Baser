import { pairedPlaceSearchTerms, searchText } from '@baser/navigation';

export type VoiceContext = 'home' | 'destination' | 'navigation' | 'emergency' | 'walk';
export type VoiceCommand =
  | { kind: 'lost' | 'report' | 'stairs' | 'locate' | 'help' | 'confirm' | 'repeat' | 'remaining' | 'stop' | 'finish' | 'next' | 'previous' | 'open' | 'unknown' | 'reroute' | 'first' | 'second' | 'openFirst' | 'openSecond' }
  | { kind: 'search'; query: string };

export function destinationText(value: string) {
  return searchText(value.normalize('NFC')).replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه').replace(/[٠-٩]/g, n => String(n.charCodeAt(0) - 1632)).replace(/\s+/g, ' ');
}

export function parseCommand(input: string, screen: VoiceContext): VoiceCommand {
  let raw = input.trim().replace(/[.?!؟،,]+$/, '').trim().replace(/\s+/g, ' ');
  const unknown = { kind: 'unknown' } as const;
  if (!raw || raw.length > 140) return unknown;
  let text = destinationText(raw);
  // A dedicated, separate listening session is required on the confirmation screen.
  if (screen === 'emergency') {
    return /^(?:اكد طلب المساعده|تاكيد طلب المساعده|confirm help request)$/.test(text)
      ? { kind: 'confirm' } : unknown;
  }
  raw=raw.replace(/[،,:؛]/g,' ').replace(/\s+/g,' ').trim();
  text=destinationText(raw);
  const greeting=text.match(/^(?:(?:يا بصير|بصير|لو سمحت|من فضلك|please) )+/);
  if(greeting) raw=raw.split(' ').slice(greeting[0].trim().split(' ').length).join(' ');
  raw=raw.replace(/ (?:لو سمحت|من فضلك|please)$/i,'');
  text=destinationText(raw);
  if (/^(?:اوقف الاستماع|وقف الاستماع|توقف عن الاستماع|انه الاستماع|خلاص|stop listening|end conversation)$/.test(text)) return { kind: 'finish' };
  if (screen === 'destination') {
    const open = /^(?:افتح|open) /.test(text);
    const ordinal = text.replace(/^(?:افتح |اختار |اختر |open (?:the )?)/,'');
    if (/^(?:(?:النتيجه )?(?:الثانيه|التانيه|الثاني|التاني|(?:رقم )?(?:2|اتنين|اثنين))|(?:ثاني|تاني) نتيجه|second(?: result)?)$/.test(ordinal))
      return {kind:open?'openSecond':'second'};
    if (/^(?:(?:النتيجه )?(?:الاولي|الاول|(?:رقم )?(?:1|واحد))|اول نتيجه|first(?: result)?)$/.test(ordinal))
      return {kind:open?'openFirst':'first'};
    if (/^(?:(?:النتيجه )?التالي(?:ه)?|التاليه من فضلك|اللي بعدها|بعدها|اللي بعده|كمل|next(?: result)?)$/.test(text)) return { kind: 'next' };
    if (/^(?:(?:النتيجه )?السابق(?:ه)?|اللي قبلها|اللي قبلها من فضلك|قبلها|اللي قبله|ارجع|previous(?: result)?)$/.test(text)) return { kind: 'previous' };
    if (/^(?:افتح (?:النتيجه|التفاصيل)|اعرض التفاصيل|افتحها|افتحه|اختارها|افتح الوجهه|open (?:the )?(?:result|details))$/.test(text)) return { kind: 'open' };
  }
  // Recognition may transcribe the first syllable of أحتاج as يحتاج.
  // Both phrases may open the help screen, neither can confirm a request.
  if (/^(?:(?:(?:انا )?احتاج|يحتاج) (?:الي |ل)?مساعده|اطلب المساعده|ساعدني|طواري|طوارئ|i need help|help me|emergency)$/.test(text)) return { kind: 'help' };
  if (/^(?:(?:اين|وين|فين) انا|انا (?:فين|وين)|حدد موقعي|where am i|locate me)$/.test(text)) return { kind: 'locate' };
  if (/^(?:(?:اعد|كرر) (?:التعليمات|الارشادات|الخطوه)|repeat(?: the)? instructions)$/.test(text)) return { kind: 'repeat' };
  if (screen === 'walk' || screen === 'navigation') {
    if (/^(?:اعد|كرر|عيد|عيد التعليمات|اعاده النطق|كرر الاتجاه|ايش الاتجاه|فين اروح|repeat)$/.test(text)) return {kind:'repeat'};
    if (/^(?:كم (?:باقي|تبقي|باقي لي|باقي لنا)(?: متر)?(?: علي الوجهه| علي الوصول| للوصول| للوجهه)?|كم المسافه(?: المتبقيه)?|فاضل (?:قد ايه|كام(?: متر)?)|باقي كام متر)$/.test(text)
      || /^(?:how far(?: is left| to go| to my destination)?|distance left|remaining distance)$/.test(text)) return {kind:'remaining'};
    if (/^(?:(?:اوقف|وقف|انه|انهاء|الغ) (?:الرحله|التتبع|الارشاد|الملاحه)|(?:stop|cancel|end) (?:the trip|trip|navigation|tracking))$/.test(text)) return {kind:'stop'};
  }
  if (screen==='walk') {
    if (/^(?:(?:اعد|اعاده|عيد) حساب (?:الطريق|المسار)|احسب المسار من جديد|غير (?:الطريق|المسار)|ضعت|انا تهت|reroute|recalculate(?: the)?(?: route)?)$/.test(text)) return {kind:'reroute'};
    return unknown;
  }
  if (screen === 'navigation') {
    if (/^(?:(?:انا |احس اني )?(?:ضعت|تايه|توهت|تهت)|i(?: am|'m) lost)$/.test(text)) return { kind: 'lost' };
    if (/^(?:بلغ عن عايق|ابلغ عن عايق|بلغ عن عائق|ابلغ عن عائق|report (?:an )?obstacle)$/.test(text)) return { kind: 'report' };
    if (/^(?:(?:هل )?(?:فيه|في|يوجد) (?:درج|سلالم)(?: بالطريق| في الطريق| في المسار)?|are there stairs)$/.test(text)) return { kind: 'stairs' };
    return unknown;
  }
  const prefix = text.match(/^(?:انا )?(?:(?:اريد (?:الذهاب|ان اذهب)|اذهب|خذني|وديني|وصلني|روح|(?:ودي|ابي|ابغي|عايز|عاوز|اريد|عايزه|عاوزه) اروح)(?: الي| ل)?|ابحث(?: لي)? عن|(?:دور|دوري) (?:لي )?علي|go to|take me to|search for|i want to go to) /);
  const place = /^(?:(?:ال)?(?:كليه|جامعه|بوابه|مبني|قسم|اقسام|معهد|قاعه|مركز|مدرج|مسجد|مكتبه|كافتيريا|موقف|بنك|كشك|ورش|وحده|اداره)|(?:faculty|college) of|main gate)(?: |$)/;
  if (!prefix && screen !== 'destination' && !place.test(text)) return unknown;
  let name = prefix ? raw.split(' ').slice(prefix[0].trim().split(' ').length).join(' ') : raw;
  if (prefix) {
    if (name.startsWith('لل')) name='ال'+name.slice(2);
    else if (name.startsWith('ل') && place.test(destinationText(name.slice(1)))) name=name.slice(1);
  }
  const query = name.replace(/^the /i, '');
  return query && query.length <= 90 ? { kind: 'search', query } : unknown;
}

// Speech engines commonly expand letters and numbers into words. Keep the
// canonical names for display, disambiguate numbered points before opening.
export function directoryKey(value:string) {
  return destinationText(value).replace(/[·:،,.!?؟-]/g,' ').replace(/\s+/g,' ').trim()
    .replace(/مبني (?:الف|اي)(?= |$)/g,'مبني ا')
    .replace(/مبني (?:باء|بي)(?= |$)/g,'مبني ب')
    .replace(/مبني (?:جيم|جي)(?= |$)/g,'مبني ج')
    .replace(/(?:النقطه|نقطه)(?: رقم)? /g,'نقطه ')
    .replace(/(?:نقطه|رقم) (?:1|واحد|الاولي|واحده)(?= |$)/g,'نقطه 1')
    .replace(/(?:نقطه|رقم) (?:2|اثنين|اتنين|الثانيه|التانيه)(?= |$)/g,'نقطه 2')
    .replace(/\bpoint (?:number )?(?:one|1)\b/g,'point 1')
    .replace(/\bpoint (?:number )?(?:two|2)\b/g,'point 2')
    .replace(/بكليه /g,'كليه ');
}

// Compare whole Arabic words without the optional article. Keep letters,
// numbers and word order intact. A name outranks a mention in a description.
const sideNames = new Map(pairedPlaceSearchTerms().map(({alias,name})=>[directoryKey(alias),directoryKey(name)]));
function spokenKey(key:string) {
  key = (sideNames.get(key) ?? key)
    .replace(/ (?:ال)?جهه (?=(?:ال)?(?:شرقيه|غربيه|شماليه|جنوبيه)(?: |$))/g,' ')
    .replace(/\b(east|west|north|south|southwest|northeast) side$/,'$1');
  return key.replace(/(^| )ال(?=[ء-ي]{3})/g,'$1').replace(/^faculty of /,'college of ');
}
export function directoryRank(query:string, names:string[], details:string) {
  if (!query) return 1;
  if (names.includes(query)) return 6;
  const spoken = spokenKey(query);
  const keys = names.map(spokenKey);
  if (keys.includes(spoken)) return 5;
  if (keys.some(k=>k==='كليه '+spoken || k==='college of '+spoken)) return 4;
  if (keys.some(k=>(' '+k+' ').includes(' '+spoken+' '))) return 3;
  if (names.some(k=>k.includes(query))) return 2;
  return details.includes(query) ? 1 : 0;
}

// Only rescue a failed search. Never dispatch actions from secondary transcripts
// or substitute a different number / building letter.
export function alternativeName(primary:string, alternatives:string[], names:string[][]) {
  const key = directoryKey(primary);
  if (!key || /(?:^| )(?:لا|مش|مو|ما|مابغاش|not|never|don['’]?t)(?: |$)/.test(key)) return;
  const identifiers = (value:string) => spokenKey(value).match(/(?:\d+|(?:مبني|building) [a-zء-ي](?= |$)|شرقيه|غربيه|شماليه|جنوبيه|\b(?:east|west|north|south|southwest|northeast)\b)/g)?.join(' ') ?? '';
  const matches = new Map<string,string>();
  for (const transcript of alternatives) {
    const command = parseCommand(transcript,'destination');
    if (command.kind!=='search') continue;
    const candidate = directoryKey(command.query);
    if (identifiers(key)!==identifiers(candidate)) continue;
    if (names.filter(pair=>pair.includes(candidate)).length===1) matches.set(candidate,command.query);
  }
  return matches.size===1 ? matches.values().next().value : undefined;
}
