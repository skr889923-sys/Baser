import type { VoiceInput } from './voice-input';

export type TurnBudget = { remaining: number; expires: number };
export function budget(multiple: boolean): TurnBudget {
  return { remaining: multiple ? 5 : 1, expires: Date.now() + 60000 };
}

// Only the home search may transfer the remaining turns. Never persist this
// permission in navigation parameters, a deep link or device storage.
let pending: { query: string; language: string; turns: TurnBudget; revision: number; until: number; alternatives?: string[] } | undefined;
export function clearTransfer() { pending = undefined; }
export function transfer(query: string, language: string, turns: TurnBudget, revision: number, alternatives?: string[]) {
  pending = turns.remaining || alternatives?.length ? { query, language, turns, revision, alternatives, until: Date.now() + 8000 } : undefined;
}
export function takeTransfer(query: string, language: string, revision: number) {
  const request = pending;
  pending = undefined;
  if (request && request.query === query && request.language === language && request.revision === revision &&
      Date.now() < Math.min(request.until, request.turns.expires)) return {...request.turns, alternatives:request.alternatives};
}

type Session = {
  active: () => boolean;
  revision: () => number;
  hear: () => Promise<VoiceInput | undefined>;
  respond: (input: VoiceInput, turns: TurnBudget) => Promise<void> | undefined;
};

// A reply that takes the user elsewhere returns undefined. Only awaitable,
// in-place replies may arm the microphone again.
export async function runTurns(turns: TurnBudget, session: Session, initialReply?: Promise<void>) {
  let reply = initialReply;
  while (session.active() && Date.now() < turns.expires) {
    if (reply) {
      const revision = session.revision();
      await reply;
      if (!turns.remaining || revision !== session.revision() || !session.active() || Date.now() >= turns.expires) return;
      // Leave a short gap for speaker echo. Native audio release is also
      // checked separately before every microphone start.
      await new Promise(resolve => setTimeout(resolve, 200));
      if (revision !== session.revision() || !session.active() || Date.now() >= turns.expires) return;
    }
    if (!turns.remaining) return;
    turns.remaining--;
    // Opening the microphone changes the revision synchronously. A newer
    // prompt (e.g. a turn warning) must win even after recognition resolves.
    const hearing = session.hear();
    const listeningRevision = session.revision();
    const input = await hearing;
    if (!input || listeningRevision !== session.revision() || !session.active() || Date.now() >= turns.expires) return;
    reply = session.respond(input, turns);
    if (!reply || 'error' in input) return;
  }
}
