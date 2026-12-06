import { lineLengthMeters, type EdgeFeature, type NodeFeature, type Position } from '@baser/navigation';

export function toMapCoordinates([longitude, latitude]: Position): [number, number] {
  return [latitude, longitude];
}

export function toGeoJSONPosition({ lat, lng }: { lat: number; lng: number }): Position {
  return [lng, lat];
}

export function drawWalkway(from: NodeFeature, to: NodeFeature, turns: Position[], previous?: EdgeFeature): EdgeFeature {
  const coordinates = [from.geometry.coordinates, ...turns, to.geometry.coordinates];
  const length = lineLengthMeters(coordinates);
  if (from.properties.id === to.properties.id || !Number.isFinite(length) || length <= 0) {
    throw new Error('اختر نقطتين مختلفتين لممر له طول قابل للقياس.');
  }
  const properties = previous?.properties ?? {
    id: 'e_' + crypto.randomUUID(),
    survey_source: null, surveyed_by: null, surveyed_at: null, valid_until: null, photo_refs: [],
    status: 'unknown' as const, closure_reason: null, closed_at: null,
    steps: null, step_height_cm: null, incline_pct: null, width_m: null,
    handrail: null, covered: null, tactile_paving: null, lighting: 'unknown' as const, surface: 'unknown',
    oneway: false, landmarks_ar: [], hazards_ar: [], guidance_forward: null, guidance_reverse: null,
  };
  return {
    type: 'Feature', geometry: { type: 'LineString', coordinates },
    properties: {
      ...properties, from: from.properties.id, to: to.properties.id, length_m: Math.max(1, Math.round(length)),
      // Existing measurements and instructions can be reviewed against the redrawn alignment.
      survey_status: 'imagery', wheelchair: 'unknown', steps: properties.steps === 0 ? null : properties.steps,
    },
  };
}
