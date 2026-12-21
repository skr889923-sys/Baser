import { distance, Position } from './network';

export type WalkFix = { coords: { latitude: number; longitude: number; accuracy: number | null }; timestamp: number };
export type WalkState = 'uncertain' | 'tracking' | 'approaching' | 'deviated' | 'checkpoint';

// Project onto each finite part of the walked polyline, including bends and endpoints.
export function segmentDistance(point: Position, line: Position[]) {
  const scale = Math.cos(point[1] * Math.PI / 180);
  let nearest = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    const x = (b[0] - a[0]) * scale, y = b[1] - a[1];
    const dot = (point[0] - a[0]) * scale * x + (point[1] - a[1]) * y;
    const fraction = Math.max(0, Math.min(1, dot / (x*x + y*y || 1)));
    nearest = Math.min(nearest, distance(point, [a[0]+fraction*(b[0]-a[0]), a[1]+fraction*y]));
  }
  return nearest;
}

// Pilot thresholds only. Each instance belongs to a single step and foreground session.
export function watchLeg(line: Position[]) {
  let last = -Infinity, away = 0, near = 0, approached = false;
  let state: WalkState = 'uncertain';
  function reset() {
    away = near = 0;
    approached = false;
    return state = 'uncertain' as const;
  }
  return (fix: WalkFix, now = Date.now()): WalkState => {
    const { latitude, longitude, accuracy } = fix.coords;
    const time = fix.timestamp;
    if (line.length < 2 || !Number.isFinite(time) || time > now || now - time > 8000 ||
        !Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) ||
        Math.abs(longitude) > 180 || !accuracy || accuracy < 0 || accuracy > 10) return reset();
    const position: Position = [longitude, latitude];
    const offset = segmentDistance(position, line);
    const end = distance(position, line[line.length - 1]);
    // Rate-limit evidence for progression, never evidence against a pending checkpoint.
    if (time - last < 1000) {
      if (near && (accuracy > 5 || end > 5)) return reset();
      if (offset <= 15 + accuracy) away = 0;
      return state;
    }
    if (time-last > 8000) reset();
    last = time;
    away = offset > 15 + accuracy ? away + 1 : 0;
    if (away >= 3) return state = 'deviated';
    if (offset > 8 || accuracy > 5) {
      near = 0;
      approached = false;
      return state = 'uncertain';
    }
    if (end > 15) approached = true;
    near = approached && end <= 5 ? near + 1 : 0;
    if (near >= 3) return state = 'checkpoint';
    return state = end <= 12 ? 'approaching' : 'tracking';
  };
}
