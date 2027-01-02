import { pairedPlaceSearchTerms, searchText } from '@baser/navigation';

export type VoiceContext = 'home' | 'destination' | 'navigation' | 'emergency' | 'walk';
export type VoiceCommand =
  | { kind: 'lost' | 'report' | 'stairs' | 'locate' | 'help' | 'confirm' | 'repeat' | 'remaining' | 'stop' | 'finish' | 'next' | 'previous' | 'open' | 'unknown' | 'reroute' | 'first' | 'second' | 'openFirst' | 'openSecond' }
  | { kind: 'search'; query: string };

export function destinationText(value: string) {
  return searchText(value.normalize('NFC')).replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه').replace(/[٠-٩۰-۹]/g, n => String(n.charCodeAt(0) % 16)).replace(/\s+/g, ' ');
}

const unknown = { kind: 'unknown' } as const;

// Match the normalized words, but keep the spelling, case and digits of the
// requested place. Never discard words in the middle of an utterance.
function withoutCourtesy(raw: string) {
  const words = raw.replace(/[،,:؛]|[.!?؟…](?=\s)/g, ' ').replace(/\s+/g, ' ').trim().split(' ');
  const normalized = destinationText(words.join(' '));
  const start = normalized.match(/^(?:(?:يا بصير|بصير|لو سمحت|لو تكرمت|من فضلك|الله يعافيك|please|hey baser) )+/);
  const end = normalized.match(/ (?:يا بصير|لو سمحت|لو تكرمت|من فضلك|الله يعافيك|please)$/);
  const skip = start ? start[0].trim().split(' ').length : 0;
  const leave = end ? end[0].trim().split(' ').length : 0;
  return words.slice(skip, words.length - leave).join(' ');
}

function resultCommand(text: string): VoiceCommand | undefined {
  const open = /^(?:افتح|open) /.test(text);
  const ordinal = text.replace(/^(?:افتح(?: لي)? |اختار |اختر |(?:open|select|choose) (?:the )?)/, '');
  if (/^(?:(?:ال)?نتيجه )?(?:الثانيه|التانيه|الثاني|التاني|(?:رقم )?(?:2|اتنين|اثنين|اثنان))$/.test(ordinal)
    || /^(?:(?:ثاني|تاني) نتيجه|second(?: result| one)?|(?:result )?(?:number )?(?:two|2))$/.test(ordinal))
    return {kind:open ? 'openSecond' : 'second'};
  if (/^(?:(?:ال)?نتيجه )?(?:الاولي|الاول|(?:رقم )?(?:1|واحد))$/.test(ordinal)
    || /^(?:اول نتيجه|first(?: result| one)?|(?:result )?(?:number )?(?:one|1))$/.test(ordinal))
    return {kind:open ? 'openFirst' : 'first'};

  const step = text.replace(/^(?:اعرض |هات |وريني |show me (?:the )?)/, '');
  if (/^(?:(?:النتيجه )?(?:التاليه?|اللي بعدها?|الي بعدها?|الجايه)|بعدها?|كمل|next(?: result| one)?)$/.test(step))
    return { kind: 'next' };
  if (/^(?:(?:النتيجه )?(?:السابقه?|اللي قبلها?|الي قبلها?|اللي فاتت)|قبلها?|ارجع|previous(?: result| one)?)$/.test(step))
    return { kind: 'previous' };
  if (/^(?:افتح(?: لي)? (?:النتيجه|التفاصيل|الوجهه|تفاصيل النتيجه)|اعرض التفاصيل|افتحها|افتحه|اختارها|open (?:the )?(?:result|details|this result))$/.test(text))
    return { kind: 'open' };
}

const place = /^(?:(?:ال)?(?:كليه|جامعه|بوابه|مبني|قسم|اقسام|معهد|قاعه|مركز|مدرج|مسجد|مكتبه|مكتب|كافتيريا|موقف|بنك|كشك|ورش|وحده|اداره|مصعد|منحدر|دوره مياه|دورات المياه)|(?:faculty|college) of|main gate|room|building|library|elevator|restroom)(?: |$)/;
const faculty = /^(?:(?:ال)?(?:هندسه|تربيه|اداب|علوم|صيدله|زراعه|تجاره|السن)|engineering|education)$/;
const searchPrompt = /^(?:(?:ابحث|البحث) بالصوت|البحث الصوتي|جاري? الاستماع(?: اضغط للالغاء)?|voice search)(?: عن)?(?: |$)/;
const searchPrefixes = [
  /^(?:ممكن )?(?:انا )?(?:اريد (?:الذهاب|ان اذهب)|اذهب|خذني|تخذني|وديني|ودني|توديني|وصلني|توصلني|روح|(?:ودي|ابي|ابغي|ابغا|عايز|عاوز|اريد|عايزه|عاوزه) اروح)(?: الي| ل)? /,
  /^(?:ممكن )?(?:انا )?(?:ابحث(?: لي)? عن|دور(?:ي)? (?:لي )?(?:علي|عن)|ت?دلني علي|(?:كيف|ازاي) (?:اقدر )?(?:اروح|اوصل)(?: الي| ل)?|(?:وين|فين|اين)(?: الاقي| القي| اجد| مكان| موقع| يوجد)?) /,
  /^(?:(?:can|could) you )?(?:go to|take me to|search for|find|navigate to|show me|i want to go to|how do i get to|where is|where['’]s) /,
];

function withoutJoiningWaw(name: string) {
  const rest = name.replace(/^و[\u064b-\u0652\u0670]* ?/, '');
  if (rest === name) return name;
  const noun = destinationText(rest);
  return place.test(noun) || faculty.test(noun) ? rest : name;
}

function searchCommand(raw: string, screen: VoiceContext): VoiceCommand {
  // Clean transcription marks only after command dispatch. A button label
  // captured with the place must never turn the rest into an action.
  raw = raw.replace(/[\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
    .replace(/[«»“”"…]/g, ' ').replace(/\s+/g, ' ').trim();
  let text = destinationText(raw);
  const prompt = text.match(searchPrompt);
  if (prompt) {
    raw = raw.split(' ').slice(prompt[0].trim().split(' ').length).join(' ');
    text = destinationText(raw);
    if (!text) return unknown;
  }
  let prefix: RegExpMatchArray | null = null;
  for (const pattern of searchPrefixes) {
    prefix = text.match(pattern);
    if (prefix) break;
  }
  if (!prefix) {
    // A short request like «أبي كلية الهندسة» still needs a place noun.
    const wish = text.match(/^(?:انا )?(?:ابي|ابغي|ابغا|عايزه?|عاوزه?|اريد|ابحث) /);
    const noun = withoutJoiningWaw(text.slice(wish?.[0].length ?? 0));
    if (place.test(noun) || faculty.test(noun)) prefix = wish;
    else if (screen !== 'destination' && !prompt) return unknown;
  }
  let name = prefix ? raw.split(' ').slice(prefix[0].trim().split(' ').length).join(' ') : raw;
  name = withoutJoiningWaw(name);
  if (prefix || prompt) {
    const bare = name.replace(/^ل[\u064b-\u0652\u0670]*/, '');
    if (bare !== name && bare.startsWith('ل')) name = 'ا' + bare;
    else if (place.test(destinationText(bare))) name = bare;
  }
  const query = name.replace(/^the /i, '');
  return query.length <= 90 && directoryKey(query) ? { kind: 'search', query } : unknown;
}

export function parseCommand(input: string, screen: VoiceContext): VoiceCommand {
  const raw = input.trim().replace(/[.?!؟،,]+$/, '').trim().replace(/\s+/g, ' ');
  if (!raw || raw.length > 140) return unknown;
  // Confirmation requires the whole final phrase in a separate session.
  // Do not apply general punctuation, greetings or dialect rules here.
  if (screen === 'emergency') {
    return /^(?:اكد طلب المساعده|تاكيد طلب المساعده|confirm help request)$/.test(destinationText(raw))
      ? { kind: 'confirm' } : unknown;
  }
  const words = withoutCourtesy(raw);
  const text = destinationText(words);
  if (/^(?:(?:اوقف|وقف|انه|انهي|الغ|الغاء) الاستماع|توقف عن الاستماع|(?:اقفل|سكر|وقف) (?:المايك|الميكروفون)|خلاص|stop listening|end (?:the )?conversation)$/.test(text))
    return { kind: 'finish' };
  if (screen === 'destination') {
    const result = resultCommand(text);
    if (result) return result;
  }
  // A help command only opens the screen. It cannot confirm a request.
  if (/^(?:(?:(?:انا )?(?:احتاج|محتاجه?|ابي|ابغي|ابغا|عايزه?|عاوزه?)|يحتاج) (?:(?:الي )?(?:ال)?|لل?)مساعده|اطلب المساعده|ساعدني|ممكن تساعدني|طواري|طوارئ|i need (?:some )?help|help me|emergency)$/.test(text))
    return { kind: 'help' };
  if (/^(?:(?:اين|وين|فين) (?:انا|موقعي)|انا (?:فين|وين)|حدد موقعي|وش موقعي|ايش موقعي)(?: الان| الحين| دلوقتي| الحالي| حاليا)?$/.test(text)
    || /^(?:where am i(?: now| right now)?|where is my location|what(?: is|['’]s) my (?:current )?location|locate me)$/.test(text))
    return { kind: 'locate' };
  if (/^(?:(?:اعد|كرر|عيد|ممكن تعيد|ممكن تكرر) (?:التعليمات|الارشادات|الخطوه|اخر (?:خطوه|تعليمات|توجيه))|repeat(?: the)? (?:instructions|directions))$/.test(text))
    return { kind: 'repeat' };
  if (screen === 'walk' || screen === 'navigation') {
    if (/^(?:اعد|كرر|عيد|كررها|عيدها|اعاده النطق|كرر الاتجاه|ايش الاتجاه|(?:فين|وين) اروح|repeat(?: that)?|say that again)$/.test(text))
      return {kind:'repeat'};
    if (/^كم (?:باقي(?: لي| لنا)?|تبقي|متبقي)(?: متر)?(?: علي الوجهه| علي الوصول| للوصول| للوجهه| واوصل| عشان اوصل| علي ما اوصل)?$/.test(text)
      || /^(?:كم متر (?:باقي|تبقي|متبقي)|كم المسافه(?: المتبقيه)?|(?:فاضل|باقي) (?:قد ايه|كام(?: متر)?|كم(?: متر)?)|قد ايه فاضل)$/.test(text)
      || /^(?:how far(?: is left| to go| to my destination| left)?|how much (?:farther|further|distance is left)|distance left|remaining distance)$/.test(text))
      return {kind:'remaining'};
    if (/^(?:(?:اوقف|وقف|انه|انهي|انهاء|الغ|الغي) (?:الرحله|التتبع|الارشاد|الملاحه)|(?:stop|cancel|end) (?:the |my )?(?:trip|navigation|tracking))$/.test(text))
      return {kind:'stop'};
  }
  if (screen === 'walk') {
    if (/^(?:(?:اعد|اعاده|عيد) حساب (?:الطريق|المسار)|احسب (?:الطريق|المسار) (?:من جديد|مره ثانيه|تاني)|غير (?:الطريق|المسار)|ضعت|انا تهت|reroute|recalculate(?: (?:the |my )?route)?)$/.test(text))
      return {kind:'reroute'};
    return unknown;
  }
  if (screen === 'navigation') {
    if (/^(?:(?:انا |احس اني )?(?:ضعت|ضايعه?|تايهه?|توهت|تهت|ضللت الطريق)|i(?: am|['’]m) lost)$/.test(text))
      return { kind: 'lost' };
    if (/^(?:(?:بلغ|ابلغ) عن (?:عايق|عائق)|report (?:an )?obstacle)$/.test(text))
      return { kind: 'report' };
    if (/^(?:هل )?(?:(?:الطريق|المسار) )?(?:فيه|في|يوجد) (?:درج|سلم|سلالم)(?: بالطريق| في الطريق| في المسار)?$/.test(text)
      || /^are there (?:any )?stairs(?: on (?:the|my) route)?$/.test(text)) return { kind: 'stairs' };
    return unknown;
  }
  return searchCommand(words, screen);
}

// Speech engines commonly expand letters and numbers into words. Keep the
// canonical names for display, disambiguate numbered points before opening.
export function directoryKey(value:string) {
  return destinationText(value).replace(/[·:،,.!?؟–—-]/g,' ').replace(/\s+/g,' ').trim()
    .replace(/مبني (?:الف|اي)(?= |$)/g,'مبني ا')
    .replace(/مبني (?:باء|بي)(?= |$)/g,'مبني ب')
    .replace(/مبني (?:جيم|جي)(?= |$)/g,'مبني ج')
    .replace(/(قاعه|مكتب|غرفه|مدرج|مبني) رقم (?=\d|واحد|اثنين|اثنان|اتنين)/g,'$1 ')
    .replace(/(قاعه|مكتب|غرفه|مدرج|مبني) (واحده?|اثنين|اثنان|اتنين)(?= |$)/g,
      (_, unit, n) => unit + (n.startsWith('واحد') ? ' 1' : ' 2'))
    .replace(/\b(room|office|hall|building) number (?=\d|one\b|two\b)/g,'$1 ')
    .replace(/\b(room|office|hall|building) (one|two)\b/g,
      (_, unit, n) => unit + (n === 'one' ? ' 1' : ' 2'))
    .replace(/(?:النقطه|نقطه)(?: رقم)? /g,'نقطه ')
    .replace(/(?:نقطه|رقم) (?:1|واحد|الاولي|واحده)(?= |$)/g,'نقطه 1')
    .replace(/(?:نقطه|رقم) (?:2|اثنين|اثنان|اتنين|الثانيه|التانيه)(?= |$)/g,'نقطه 2')
    .replace(/\bmain gate number (?=one\b|two\b|[12]\b)/g,'main gate point ')
    .replace(/\bpoint (?:number )?(?:one|1)\b/g,'point 1')
    .replace(/\bpoint (?:number )?(?:two|2)\b/g,'point 2')
    .replace(/(?:^| )(?:في كليه|بكليه) /g,' كليه ').trim();
}

// Compare whole words without optional articles and prepositions. Resolve the
// numbered aliases only after normalization so "بوابة رئيسية" also works.
function spokenWords(key:string) {
  return key.replace(/(^| )ال(?=[ء-ي]{3})/g,'$1')
    .replace(/بوابه رئيسه(?= |$)/g,'بوابه رئيسيه')
    .replace(/(^| )(?:من )?جهه (?=(?:شرق|غرب|شمال|جنوب)(?:يه?)?(?: |$))/g,'$1')
    .replace(/(^| )(شرق|غرب|شمال|جنوب)ي?(?= |$)/g,'$1$2يه')
    .replace(/\b(north|south) (east|west)\b/g,'$1$2')
    .replace(/\b(east|west|north|south|southwest|southeast|northwest|northeast) side$/,'$1')
    .replace(/\bfaculty of /g,'college of ');
}
const sideNames = new Map(pairedPlaceSearchTerms().map(({alias,name}) =>
  [spokenWords(directoryKey(alias)), spokenWords(directoryKey(name))]));
function spokenKey(key:string) {
  const words = spokenWords(key);
  return sideNames.get(words) ?? words;
}

// IDs must match whole words. For example, Room 1 must never score as a
// prefix of Room 12, or "مبنى ب" as a prefix of "مبنى بحوث".
function identifiers(words: string) {
  return words.match(/(?:^| )(?:[a-zء-ي]*\d+[a-zء-ي\d]*|(?:مبني|قاعه|بوابه|building|room|hall|gate) [a-zء-ي]|شرقيه|غربيه|شماليه|جنوبيه|east|west|north|south|southwest|southeast|northwest|northeast)(?= |$)/g)?.join(' ').trim() ?? '';
}

export function directoryRank(query:string, names:string[], details:string) {
  if (!query) return 1;
  if (names.includes(query)) return 6;
  const spoken = spokenKey(query);
  const keys = names.map(spokenKey);
  if (keys.includes(spoken)) return 5;
  if (keys.some(k=>k==='كليه '+spoken || k==='college of '+spoken)) return 4;
  if (keys.some(k=>(' '+k+' ').includes(' '+spoken+' '))) return 3;
  if (identifiers(spoken)) {
    if (keys.some(identifiers)) return 0;
    return (' '+details+' ').includes(' '+query+' ') ? 1 : 0;
  }
  // A clipped final syllable should still rank the faculty ahead of a
  // kiosk or building containing its name.
  if (keys.some(k=>k.startsWith(spoken) || k.startsWith('كليه '+spoken))) return 2.5;
  if (names.some(k=>k.includes(query))) return 2;
  return details.includes(query) ? 1 : 0;
}

const negation = /(?:^| )(?:لا|مش|مو|ما|غير|لست|مابغاش|مابي|مابغي|مابغا|ماابغي|ماابغا|ماابي|مافيش|no|not|never|don['’]?t)(?: |$)/;

// Some recognizers split or repeat Arabic words across final segments.
// Only repair a failed search if the entire phrase identifies one public
// name. Never drop qualifiers, change identifiers or guess an action.
export function recoverSpokenName(query: string, arabicNames: string[]) {
  const key = directoryKey(query);
  if (!/^[ء-ي ]+$/.test(key) || negation.test(key) || identifiers(spokenWords(key))) return;
  const words = key.split(' ').filter((word, i, all) => word !== all[i - 1]);
  const half = words.length / 2;
  if (Number.isInteger(half) && words.slice(0, half).join(' ') === words.slice(half).join(' ')) {
    words.length = half;
  }
  const phrase = words.join(' ').replace(/(^| )كو?ليت /g, '$1كليه ');
  const compact = phrase.replace(/ /g, '');
  const spoken = spokenWords(phrase);
  const matches = arabicNames.filter(name => {
    const candidate = directoryKey(name);
    if (identifiers(spokenWords(candidate))) return false;
    return candidate.replace(/ /g, '') === compact || spokenWords(candidate) === spoken;
  });
  return matches.length === 1 ? matches[0] : undefined;
}

// A secondary transcript may rescue only one complete, unambiguous name.
// Never dispatch actions from it or switch a numbered point, side or letter.
export function alternativeName(primary:string, alternatives:string[], names:string[][]) {
  const key = directoryKey(primary);
  if (!key || negation.test(key)) return;
  const primaryWords = spokenWords(key);
  const ids = identifiers(primaryWords);
  const unit = primaryWords.match(place)?.[0].trim();
  let match: { index: number; query: string } | undefined;
  for (const transcript of alternatives) {
    const command = parseCommand(transcript,'destination');
    if (command.kind !== 'search') continue;
    const candidate = directoryKey(command.query);
    const words = spokenWords(candidate);
    if (!candidate || negation.test(candidate) || ids !== identifiers(words)) continue;
    // Do not shorten «كشك كلية التربية» or «كلية التربية الرياضية» to
    // the college when the recognizer offers a less specific alternative.
    if (/^[ء-ي]/.test(primaryWords) && /^[ء-ي]/.test(words) &&
      (words.split(' ').length < primaryWords.split(' ').length || (unit && unit !== words.match(place)?.[0].trim()))) continue;
    const spoken = spokenKey(candidate);
    for (const [index, pair] of names.entries()) {
      if (!pair.some(name => spokenKey(name) === spoken)) continue;
      if (match && match.index !== index) return;
      if (!match) match = {index, query: command.query};
    }
  }
  return match?.query;
}
