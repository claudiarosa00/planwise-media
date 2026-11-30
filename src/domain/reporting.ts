import type { PlanLine } from './types';
import { ALL_MEDIA } from './media';
import { pacing, type Pacing } from './billing';

/**
 * Campaign reporting: planned (estimated in the plan) vs. real (delivered, entered in the
 * reporting step) for investment and the delivery KPIs of each medium.
 */

export type RKey = 'spend' | 'impressions' | 'clicks' | 'views' | 'leads' | 'conversions' | 'grp' | 'insertions';

export const RKEYS: { k: RKey; label: string; money?: boolean; dec?: boolean }[] = [
  { k: 'spend', label: 'Investimento', money: true },
  { k: 'impressions', label: 'Impressões' },
  { k: 'clicks', label: 'Cliques' },
  { k: 'views', label: 'Views' },
  { k: 'leads', label: 'Leads' },
  { k: 'conversions', label: 'Conversões' },
  { k: 'grp', label: 'GRP', dec: true },
  { k: 'insertions', label: 'Inserções / spots' },
];

/** KPIs followed for each medium (besides investment). */
export const MEDIA_KPIS: Record<string, RKey[]> = {
  Digital: ['impressions', 'clicks', 'views', 'leads', 'conversions'],
  TV: ['grp', 'insertions'],
  Rádio: ['grp', 'insertions'],
  Imprensa: ['insertions'],
  Exterior: ['insertions', 'impressions'],
  Cinema: ['insertions'],
};

export type Figures = Record<RKey, number>;
const zero = (): Figures => ({ spend: 0, impressions: 0, clicks: 0, views: 0, leads: 0, conversions: 0, grp: 0, insertions: 0 });

export const plannedOf = (l: PlanLine): Figures => ({
  spend: l.values.net ?? 0, impressions: l.values.impressions ?? 0, clicks: l.values.clicks ?? 0, views: l.values.views ?? 0,
  leads: l.values.leads ?? 0, conversions: l.values.conversions ?? 0, grp: l.values.grp ?? 0, insertions: l.values.insertions ?? 0,
});
export const realOf = (l: PlanLine): Figures => ({
  spend: l.actual?.spend ?? 0, impressions: l.actual?.impressions ?? 0, clicks: l.actual?.clicks ?? 0, views: l.actual?.views ?? 0,
  leads: l.actual?.leads ?? 0, conversions: l.actual?.conversions ?? 0, grp: l.actual?.grp ?? 0, insertions: l.actual?.insertions ?? 0,
});
const add = (a: Figures, b: Figures) => { for (const k of Object.keys(a) as RKey[]) a[k] += b[k]; return a; };

export interface ReportRow { planned: Figures; real: Figures; expected: Figures; hasReal: boolean }
export interface LineReport extends ReportRow { line: PlanLine; status: Pacing; elapsed: number }
export interface MediaReport extends ReportRow { media: string; lines: LineReport[]; alerts: number }

/** Derived unit KPIs (CPM, CTR, CPC, CPL, CPP) of a set of figures. */
export function ratios(f: Figures) {
  const d = (a: number, b: number, m = 1) => (b ? (a / b) * m : undefined);
  return { cpm: d(f.spend, f.impressions, 1000), ctr: d(f.clicks, f.impressions, 100), cpc: d(f.spend, f.clicks), cpl: d(f.spend, f.leads), cpa: d(f.spend, f.conversions), cpp: d(f.spend, f.grp) };
}

export function campaignReport(lines: PlanLine[], day: string) {
  const byMedia: MediaReport[] = [];
  const total: ReportRow = { planned: zero(), real: zero(), expected: zero(), hasReal: false };
  for (const m of ALL_MEDIA) {
    const ls = lines.filter((l) => l.media === m);
    if (!ls.length) continue;
    const mr: MediaReport = { media: m, lines: [], planned: zero(), real: zero(), expected: zero(), hasReal: false, alerts: 0 };
    for (const l of ls) {
      const p = pacing(l, day);
      const planned = plannedOf(l), real = realOf(l);
      const expected = zero(); for (const k of Object.keys(planned) as RKey[]) expected[k] = planned[k] * p.elapsed;
      const hasReal = !!l.actual && Object.entries(l.actual).some(([k, v]) => k !== 'updatedAt' && k !== 'updatedBy' && v !== undefined);
      mr.lines.push({ line: l, planned, real, expected, hasReal, status: p.status, elapsed: p.elapsed });
      add(mr.planned, planned); add(mr.real, real); add(mr.expected, expected);
      mr.hasReal ||= hasReal;
      if (p.status === 'Abaixo' || p.status === 'Acima') mr.alerts++;
    }
    add(total.planned, mr.planned); add(total.real, mr.real); add(total.expected, mr.expected);
    total.hasReal ||= mr.hasReal;
    byMedia.push(mr);
  }
  const last = lines.map((l) => l.actual?.updatedAt).filter(Boolean).sort().pop();
  return { byMedia, total, alerts: byMedia.reduce((a, m) => a + m.alerts, 0), lastUpdate: last, lastBy: lines.find((l) => l.actual?.updatedAt === last)?.actual?.updatedBy };
}

/** Delivery of real vs. a reference (planned or expected to date), as a share. */
export const delivery = (real: number, ref: number) => (ref ? real / ref : undefined);
