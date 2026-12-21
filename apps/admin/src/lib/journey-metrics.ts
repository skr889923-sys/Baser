export type JourneyDay = {
  day: string; mode: 'indoor' | 'campus'; arrived: number; cancelled: number;
  location: number; availability: number; arrival_seconds: number; steps: number;
};

export function summarizeJourneys(rows: JourneyDay[], days: number, mode: 'all' | JourneyDay['mode'], now = Date.now()) {
  const series = Array.from({length: days}, (_, i) => ({
    day: new Date(now - (days - i - 1) * 86400000).toISOString().slice(0,10), arrived: 0, stopped: 0,
  }));
  let arrived = 0, cancelled = 0, location = 0, availability = 0, seconds = 0, steps = 0;
  for (const row of rows) {
    if (mode !== 'all' && mode !== row.mode) continue;
    const today = series.find(point=>point.day === row.day);
    if (!today) continue;
    today.arrived += row.arrived;
    today.stopped += row.cancelled + row.location + row.availability;
    arrived += row.arrived;
    cancelled += row.cancelled;
    location += row.location;
    availability += row.availability;
    seconds += row.arrival_seconds;
    steps += row.steps;
  }
  const total = arrived + cancelled + location + availability;
  return { series, arrived, cancelled, location, availability, total,
    rate: total ? Math.round(100*arrived/total) : null,
    averageSeconds: arrived ? Math.round(seconds/arrived) : null,
    meanFinalStep: total ? (steps / total).toFixed(1) : null };
}
