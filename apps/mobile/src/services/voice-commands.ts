import { searchText } from '@baser/navigation';

export type VoiceContext = 'home' | 'destination' | 'navigation' | 'emergency';
export type VoiceCommand =
  | { kind: 'locate' | 'help' | 'confirm' | 'repeat' | 'remaining' | 'stop' | 'unknown' }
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
  // Recognition may transcribe the first syllable of أحتاج as يحتاج.
  // Both phrases may open the help screen, neither can confirm a request.
  if (/^(?:(?:(?:انا )?احتاج|يحتاج) (?:الي |ل)?مساعده|اطلب المساعده|ساعدني|طواري|طوارئ|i need help|help me|emergency)$/.test(text)) return { kind: 'help' };
  if (/^(?:اين انا|وين انا|حدد موقعي|where am i|locate me)$/.test(text)) return { kind: 'locate' };
  if (/^(?:(?:اعد|كرر) (?:التعليمات|الارشادات|الخطوه)|repeat(?: the)? instructions)$/.test(text)) return { kind: 'repeat' };
  if (screen === 'navigation') {
    if (/^(?:كم (?:تبقي|باقي)(?: للوصول| علي الوصول)?|how far(?: is left| to go| to my destination)?|remaining distance)$/.test(text)) return { kind: 'remaining' };
    if (/^(?:(?:اوقف|انه|الغ) الرحله|(?:stop|cancel|end) (?:the trip|navigation))$/.test(text)) return { kind: 'stop' };
    return unknown;
  }
  const prefix = text.match(/^(?:(?:اريد الذهاب|اذهب|خذني) الي|ابحث عن|ودي اروح|ابي اروح|go to|take me to|search for|i want to go to) /);
  if (!prefix && screen !== 'destination') return unknown;
  const name = prefix ? raw.split(' ').slice(prefix[0].trim().split(' ').length).join(' ') : raw;
  const query = name.replace(/^the /i, '');
  return query && query.length <= 90 ? { kind: 'search', query } : unknown;
}
