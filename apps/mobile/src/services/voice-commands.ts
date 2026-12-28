import { searchText } from '@baser/navigation';

export type VoiceContext = 'home' | 'destination' | 'navigation' | 'emergency' | 'walk';
export type VoiceCommand =
  | { kind: 'lost' | 'report' | 'stairs' | 'locate' | 'help' | 'confirm' | 'repeat' | 'remaining' | 'stop' | 'finish' | 'next' | 'previous' | 'open' | 'unknown' | 'reroute' | 'first' | 'second' | 'openFirst' | 'openSecond' }
  | { kind: 'search'; query: string };

export function destinationText(value: string) {
  return searchText(value).replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي')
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
    if (/^(?:(?:افتح |اختار )?(?:النتيجه )?(?:الثانيه|التانيه|رقم 2)|second result)$/.test(text)) return {kind:/^افتح /.test(text)?'openSecond':'second'};
    if (/^(?:(?:افتح |اختار )?(?:النتيجه )?(?:الاولي|رقم 1)|first result)$/.test(text)) return {kind:/^افتح /.test(text)?'openFirst':'first'};
    if (/^(?:(?:النتيجه )?التالي(?:ه)?|التاليه من فضلك|اللي بعدها|بعدها|اللي بعده|كمل|next(?: result)?)$/.test(text)) return { kind: 'next' };
    if (/^(?:(?:النتيجه )?السابق(?:ه)?|اللي قبلها|اللي قبلها من فضلك|قبلها|اللي قبله|ارجع|previous(?: result)?)$/.test(text)) return { kind: 'previous' };
    if (/^(?:افتح (?:النتيجه|التفاصيل)|اعرض التفاصيل|افتحها|افتحه|اختارها|افتح الوجهه|open (?:result|details))$/.test(text)) return { kind: 'open' };
  }
  // Recognition may transcribe the first syllable of أحتاج as يحتاج.
  // Both phrases may open the help screen, neither can confirm a request.
  if (/^(?:(?:(?:انا )?احتاج|يحتاج) (?:الي |ل)?مساعده|اطلب المساعده|ساعدني|طواري|طوارئ|i need help|help me|emergency)$/.test(text)) return { kind: 'help' };
  if (/^(?:اين انا|وين انا|حدد موقعي|where am i|locate me)$/.test(text)) return { kind: 'locate' };
  if (/^(?:(?:اعد|كرر) (?:التعليمات|الارشادات|الخطوه)|repeat(?: the)? instructions)$/.test(text)) return { kind: 'repeat' };
  if (screen==='walk') {
    if (/^(?:اعد حساب (?:الطريق|المسار)|احسب المسار من جديد|غير (?:الطريق|المسار)|ضعت|انا تهت|reroute|recalculate(?: route)?)$/.test(text)) return {kind:'reroute'};
    if (/^(?:اعد|كرر|عيد|عيد التعليمات|ايش الاتجاه|فين اروح|repeat)$/.test(text)) return {kind:'repeat'};
    if (/^(?:كم (?:باقي|تبقي)(?: علي الوجهه| علي الوصول| للوصول| للوجهه)?|كم المسافه|فاضل قد ايه|how far|distance left|remaining distance)$/.test(text)) return {kind:'remaining'};
    if (/^(?:(?:اوقف|وقف|انه|الغ) (?:الرحله|التتبع|الارشاد)|stop navigation|end trip)$/.test(text)) return {kind:'stop'};
    return unknown;
  }
  if (screen === 'navigation') {
    if (/^(?:(?:انا |احس اني )?(?:ضعت|تايه|توهت)|i(?: am|'m) lost)$/.test(text)) return { kind: 'lost' };
    if (/^(?:بلغ عن عايق|ابلغ عن عايق|بلغ عن عائق|ابلغ عن عائق|report (?:an )?obstacle)$/.test(text)) return { kind: 'report' };
    if (/^(?:(?:هل )?(?:فيه|في|يوجد) (?:درج|سلالم)(?: بالطريق| في الطريق| في المسار)?|are there stairs)$/.test(text)) return { kind: 'stairs' };
    if (/^(?:كم (?:تبقي|باقي)(?: للوصول| علي الوصول)?|how far(?: is left| to go| to my destination)?|remaining distance)$/.test(text)) return { kind: 'remaining' };
    if (/^(?:(?:اوقف|انه|الغ) الرحله|(?:stop|cancel|end) (?:the trip|navigation))$/.test(text)) return { kind: 'stop' };
    return unknown;
  }
  const prefix = text.match(/^(?:(?:اريد الذهاب|اذهب|خذني|وديني|وصلني|روح|(?:ودي|ابي|ابغي|عايز|عاوز) اروح)(?: الي| ل)?|ابحث(?: لي)? عن|(?:دور|دوري) (?:لي )?علي|go to|take me to|search for|i want to go to) /);
  if (!prefix && screen !== 'destination') return unknown;
  let name = prefix ? raw.split(' ').slice(prefix[0].trim().split(' ').length).join(' ') : raw;
  if(prefix) name=name.replace(/^لل(?=مبنى|بواب|مكتب|جامع|كلي|مسجد|معهد|مدرج|قاع)/,'ال')
    .replace(/^ل(?=كلي|مبنى|بواب|جامع|قسم|مدرج|قاع)/,'');
  const query = name.replace(/^the /i, '');
  return query && query.length <= 90 ? { kind: 'search', query } : unknown;
}

// Speech engines commonly expand letters and numbers into words. Keep the
// canonical names for display, disambiguate numbered points before opening.
export function directoryKey(value:string) {
  return destinationText(value).replace(/[·:،,.!?؟-]/g,' ')
    .replace(/مبني (?:الف|اي)(?= |$)/g,'مبني ا')
    .replace(/مبني (?:باء|بي)(?= |$)/g,'مبني ب')
    .replace(/مبني (?:جيم|جي)(?= |$)/g,'مبني ج')
    .replace(/(?:النقطه|نقطه)(?: رقم)? (?:واحد|الاولي|واحده)(?= |$)/g,'نقطه 1')
    .replace(/(?:النقطه|نقطه)(?: رقم)? (?:اثنين|اتنين|الثانيه|التانيه)(?= |$)/g,'نقطه 2')
    .replace(/نقطه رقم /g,'نقطه ').replace(/بكليه /g,'كليه ').replace(/\s+/g,' ').trim();
}
