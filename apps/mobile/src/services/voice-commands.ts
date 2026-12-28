import { searchText } from '@baser/navigation';

export type VoiceContext = 'home' | 'destination' | 'navigation' | 'emergency';
export type VoiceCommand =
  | { kind: 'lost' | 'report' | 'stairs' | 'locate' | 'help' | 'confirm' | 'repeat' | 'remaining' | 'stop' | 'finish' | 'next' | 'previous' | 'open' | 'unknown' }
  | { kind: 'search'; query: string };

export function destinationText(value: string) {
  return searchText(value).replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه').replace(/[٠-٩]/g, n => String(n.charCodeAt(0) - 1632)).replace(/\s+/g, ' ');
}

export function parseCommand(input: string, screen: VoiceContext): VoiceCommand {
  const raw = input.trim().replace(/[.?!؟،,]+$/, '').trim().replace(/\s+/g, ' ');
  const unknown = { kind: 'unknown' } as const;
  if (!raw || raw.length > 140) return unknown;
  const text = destinationText(raw);
  // A dedicated, separate listening session is required on the confirmation screen.
  if (screen === 'emergency') {
    return /^(?:اكد طلب المساعده|تاكيد طلب المساعده|confirm help request)$/.test(text)
      ? { kind: 'confirm' } : unknown;
  }
  if (/^(?:اوقف الاستماع|وقف الاستماع|توقف عن الاستماع|انه الاستماع|خلاص|stop listening|end conversation)$/.test(text)) return { kind: 'finish' };
  if (screen === 'destination') {
    if (/^(?:(?:النتيجه )?التالي(?:ه)?|التاليه من فضلك|اللي بعدها|بعدها|next(?: result)?)$/.test(text)) return { kind: 'next' };
    if (/^(?:(?:النتيجه )?السابق(?:ه)?|اللي قبلها|قبلها|previous(?: result)?)$/.test(text)) return { kind: 'previous' };
    if (/^(?:افتح (?:النتيجه|التفاصيل)|اعرض التفاصيل|open (?:result|details))$/.test(text)) return { kind: 'open' };
  }
  // Recognition may transcribe the first syllable of أحتاج as يحتاج.
  // Both phrases may open the help screen, neither can confirm a request.
  if (/^(?:(?:(?:انا )?احتاج|يحتاج) (?:الي |ل)?مساعده|اطلب المساعده|ساعدني|طواري|طوارئ|i need help|help me|emergency)$/.test(text)) return { kind: 'help' };
  if (/^(?:اين انا|وين انا|حدد موقعي|where am i|locate me)$/.test(text)) return { kind: 'locate' };
  if (/^(?:(?:اعد|كرر) (?:التعليمات|الارشادات|الخطوه)|repeat(?: the)? instructions)$/.test(text)) return { kind: 'repeat' };
  if (screen === 'navigation') {
    if (/^(?:(?:انا |احس اني )?(?:ضعت|تايه|توهت)|i(?: am|'m) lost)$/.test(text)) return { kind: 'lost' };
    if (/^(?:بلغ عن عايق|ابلغ عن عايق|بلغ عن عائق|ابلغ عن عائق|report (?:an )?obstacle)$/.test(text)) return { kind: 'report' };
    if (/^(?:(?:هل )?(?:فيه|في|يوجد) (?:درج|سلالم)(?: بالطريق| في الطريق| في المسار)?|are there stairs)$/.test(text)) return { kind: 'stairs' };
    if (/^(?:كم (?:تبقي|باقي)(?: للوصول| علي الوصول)?|how far(?: is left| to go| to my destination)?|remaining distance)$/.test(text)) return { kind: 'remaining' };
    if (/^(?:(?:اوقف|انه|الغ) الرحله|(?:stop|cancel|end) (?:the trip|navigation))$/.test(text)) return { kind: 'stop' };
    return unknown;
  }
  const prefix = text.match(/^(?:(?:اريد الذهاب|اذهب|خذني) الي|ابحث عن|(?:ودي|ابي|ابغي|عايز|عاوز) اروح|go to|take me to|search for|i want to go to) /);
  if (!prefix && screen !== 'destination') return unknown;
  const name = prefix ? raw.split(' ').slice(prefix[0].trim().split(' ').length).join(' ') : raw;
  const query = name.replace(/^the /i, '');
  return query && query.length <= 90 ? { kind: 'search', query } : unknown;
}
