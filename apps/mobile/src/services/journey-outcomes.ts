export type Outcome = {
  attempt_id: string;
  journey_mode: 'campus' | 'indoor';
  result: 'arrived' | 'cancelled' | 'location' | 'availability';
  elapsed_seconds: number;
  step_count: number;
};

type Snapshot = {
  analyticsEnabled: boolean;
  activeRoute: { id: string } | null;
  activeNetwork: unknown;
  currentStepIndex: number;
  isGuiding: boolean;
  deviationCount: number;
  routeError: string;
};

// Track one confirmed guidance leg. A preview, an interrupted app process and
// an opt-in made mid-leg must never create a spurious completion.
export function observeJourney(send: (result: Outcome) => void, uuid: () => string, clock = Date.now) {
  let started: number | undefined;
  return (state: Snapshot, previous: Snapshot) => {
    if (!state.analyticsEnabled) { started = undefined; return; }
    const replaced = state.activeRoute !== previous.activeRoute;
    if (started !== undefined && previous.isGuiding && (replaced || !state.isGuiding)) {
      const elapsed = Math.round((clock() - started) / 1000);
      started = undefined;
      if (elapsed >= 0 && elapsed <= 86400) {
        try {
          send({
            attempt_id: uuid(),
            journey_mode: previous.activeNetwork ? 'campus' : 'indoor',
            result: replaced ? 'cancelled' : state.deviationCount ? 'location'
              : state.routeError ? 'availability' : 'arrived',
            elapsed_seconds: elapsed,
            step_count: previous.currentStepIndex + 1,
          });
        } catch { /* Measurement cannot interrupt guidance. */ }
      }
    }
    if (state.isGuiding && state.activeRoute && (replaced || !previous.isGuiding)) started = clock();
  };
}
