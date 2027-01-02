export type VoiceInput =
  | { text: string; alternatives?: string[] }
  | { error: 'denied' | 'empty' | 'unavailable' | 'network' | 'microphone' | 'language' | 'busy' };

export function recognitionLocale(language:'ar'|'en') {
  if (language === 'en') return 'en-US';
  const locale = typeof navigator !== 'undefined' && navigator.language || Intl.DateTimeFormat().resolvedOptions().locale;
  return /^ar[-_]EG/i.test(locale) ? 'ar-EG' : 'ar-SA';
}

export function recognitionError(error:string): VoiceInput {
  switch (error) {
    case 'not-allowed': case 'service-not-allowed': case 'NotAllowedError': case 'SecurityError': return {error:'denied'};
    case 'no-speech': case 'nomatch': return {error:'empty'};
    case 'network': case 'NetworkError': return {error:'network'};
    case 'audio-capture': case 'NotFoundError': case 'NotReadableError': return {error:'microphone'};
    case 'language-not-supported': return {error:'language'};
    case 'busy': case 'InvalidStateError': return {error:'busy'};
    default: return {error:'unavailable'};
  }
}

export type Hypothesis = { transcript: string };
export function finalInput(text:string, candidates?:ArrayLike<Hypothesis>): VoiceInput {
  if (!text) return {error:'empty'};
  const alternatives = candidates && Array.from(candidates).slice(1,3)
    .map(item=>item?.transcript?.trim()).filter(value=>value && value!==text && value.length<=140);
  return alternatives?.length ? {text,alternatives} : {text};
}
