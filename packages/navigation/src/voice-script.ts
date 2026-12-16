// New files carry a text revision in their *filename*. Phrase IDs and existing
// storage objects never need to be rewritten when a script changes.
export function scriptRevision(text: string): string {
  let hash = 2166136261;
  const normalized = text.trim().replace(/\s+/g, ' ');
  for (let i = 0; i < normalized.length; i++) {
    hash = Math.imul(hash ^ normalized.charCodeAt(i), 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

// Some old prompts promised dispatch, assumed elevator doors were open,
// or described functionality that the current application does not provide.
const unsafeLegacy = new Set([
  'navigation.elevator_notice', 'navigation.deviation_warning',
  'settings.route_fastest', 'destination.preference_fastest',
  'destination.need_start_point', 'report.submit_success',
  'where.location_template', 'qr.success_template',
]);

export function recordingStatus(key: string, url: string, text: string) {
  const revision = /-script-([a-f0-9]{8})-[a-f0-9-]{36}\.[a-z0-9]+$/i.exec(url.split(/[?#]/)[0]);
  if (revision) return revision[1] === scriptRevision(text) ? 'current' : 'changed';
  if (unsafeLegacy.has(key) || key.startsWith('emergency.') ||
      /^(point|building|route|route_step)\./.test(key)) return 'review';
  return 'legacy';
}

export function recordingLanguage(key: string) {
  return key === 'onboarding.language_en_enabled' || key === 'settings.switched_en' ? 'en' : 'ar';
}
