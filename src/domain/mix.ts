import type { PlanLine } from './types';

/** Branding/Performance is set per insertion; a campaign's type is the mix of its insertions. */
export function campaignMix(lines: PlanLine[]) {
  let b = 0, p = 0;
  for (const l of lines) { const v = l.values.total ?? 0; if (l.campaignType === 'Performance') p += v; else b += v; }
  const hasB = lines.some((l) => l.campaignType === 'Branding');
  const hasP = lines.some((l) => l.campaignType === 'Performance');
  const label = hasB && hasP ? 'Branding + Performance' : hasP ? 'Performance' : hasB ? 'Branding' : 'Sem inserções';
  const tone = hasB && hasP ? 'neutral' : hasP ? 'good' : hasB ? 'brand' : 'neutral';
  const brandingShare = b + p ? b / (b + p) : 0;
  return { label, tone, brandingShare, branding: b, performance: p };
}
