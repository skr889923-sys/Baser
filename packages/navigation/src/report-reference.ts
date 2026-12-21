import type { NetworkPlan } from './adapter';

// Reports are user-editable. A reference is only a lookup hint for human review.
export function segmentReference(network: NetworkPlan['network'], index: number) {
  const edge = network.edgeIds[index];
  if (!edge || network.id.length > 128 || edge.length > 128) return '';
  return `[BASER ${network.id} ${network.revision} ${encodeURIComponent(edge)}]`;
}

export function readSegmentReference(description: string) {
  const match = /^\[BASER ([a-zA-Z0-9_-]{1,128}) ([1-9]\d{0,14}) ([^\s\]]{1,1536})\](?:\s|$)/.exec(description);
  if (!match) return null;
  try {
    const edge = decodeURIComponent(match[3]);
    if (!edge || edge.length > 128) return null;
    return { network: match[1], revision: match[2], edge };
  } catch { return null; }
}
