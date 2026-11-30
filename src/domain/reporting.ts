import type { PlanLine } from './types';
import { ALL_MEDIA } from './media';
import { pacing, type Pacing } from './billing';
import { breaksFor, durationIndex, ratingOf } from './audiences';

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

// ---------- detail by dimension (format, theme, spot, daypart…) ----------


export interface Dimension {
  key: string;
  label: string;
  /** Below insertion level: real figures are split by the weight in the plan. */
  allocated?: boolean;
  /** Values of a line in this dimension, with their weight (summing to 1). */
  of: (l: PlanLine) => { k: string; w: number }[];
}

const one = (k: string | undefined) => [{ k: k || '—', w: 1 }];
const even = (ks: string[]) => (ks.length ? ks.map((k) => ({ k, w: 1 / ks.length })) : one('—'));

/** GRP weights of a TV/radio line by spot (copy) or by daypart, from its break plan. */
function breakWeights(l: PlanLine, by: 'copy' | 'daypart') {
  const plan = l.breakPlan;
  if (!plan) return one(by === 'copy' ? l.format : l.placement);
  const cat = new Map(breaksFor(l.platform, l.media).map((b) => [b.id, b]));
  const m = new Map<string, number>();
  let tot = 0;
  for (const [key, n] of Object.entries(plan.spots)) {
    if (!n) continue;
    const [id, date, copyId] = key.split('|');
    const b = cat.get(id);
    if (!b) continue;
    const copy = plan.copies?.find((c) => c.id === copyId);
    const w = ratingOf(b, plan.target, date) * n * durationIndex(copy?.duration ?? l.duration ?? 30);
    const k = by === 'copy' ? (copy ? `${copy.name} · ${copy.duration}"` : l.format) : b.daypart;
    m.set(k, (m.get(k) ?? 0) + w); tot += w;
  }
  return tot ? [...m].map(([k, w]) => ({ k, w: w / tot })) : one(l.format);
}

export function dimensionsFor(media: string): Dimension[] {
  const themes = (l: PlanLine) => even(l.themes?.length ? l.themes : l.theme ? [l.theme] : []);
  if (media === 'Digital') return [
    { key: 'platform', label: 'Plataforma', of: (l) => one(l.platform) },
    { key: 'format', label: 'Formato', of: (l) => one(`${l.format} · ${l.platform}`) },
    { key: 'channel', label: 'Canal', of: (l) => one(l.channel) },
    { key: 'theme', label: 'Tema', allocated: true, of: themes },
    { key: 'segment', label: 'Segmentação', allocated: true, of: (l) => even(l.segments) },
    { key: 'creative', label: 'Criatividade', allocated: true, of: (l) => even(l.creatives) },
    { key: 'funnel', label: 'Fase do funil', of: (l) => one(l.funnel) },
    { key: 'type', label: 'Branding / Performance', of: (l) => one(l.campaignType) },
    { key: 'buy', label: 'Tipo de compra', of: (l) => one(l.buyType) },
  ];
  if (media === 'TV' || media === 'Rádio') return [
    { key: 'platform', label: media === 'TV' ? 'Canal' : 'Estação', of: (l) => one(l.platform) },
    { key: 'copy', label: 'Spot', allocated: true, of: (l) => breakWeights(l, 'copy') },
    { key: 'daypart', label: 'Faixa horária', allocated: true, of: (l) => breakWeights(l, 'daypart') },
    { key: 'supplier', label: 'Grupo', of: (l) => one(l.supplier) },
    { key: 'theme', label: 'Tema', allocated: true, of: themes },
  ];
  return [
    { key: 'platform', label: 'Suporte', of: (l) => one(l.platform) },
    { key: 'format', label: 'Formato', of: (l) => one(l.format) },
    { key: 'placement', label: media === 'Exterior' ? 'Local / circuito' : media === 'Imprensa' ? 'Secção / posição' : 'Sessão / posição', of: (l) => one(l.placement) },
    { key: 'creative', label: 'Criatividade', allocated: true, of: (l) => even(l.creatives) },
    { key: 'theme', label: 'Tema', allocated: true, of: themes },
  ];
}

export interface BreakdownRow { value: string; lines: number; planned: Figures; real: Figures; expected: Figures }

/** Planned, expected and real figures of a medium split by one dimension. */
export function breakdown(lines: LineReport[], dim: Dimension): BreakdownRow[] {
  const m = new Map<string, BreakdownRow>();
  for (const r of lines) {
    for (const { k, w } of dim.of(r.line)) {
      const row = m.get(k) ?? { value: k, lines: 0, planned: zero(), real: zero(), expected: zero() };
      row.lines++;
      for (const key of Object.keys(row.planned) as RKey[]) { row.planned[key] += r.planned[key] * w; row.real[key] += r.real[key] * w; row.expected[key] += r.expected[key] * w; }
      m.set(k, row);
    }
  }
  return [...m.values()].sort((a, b) => b.planned.spend - a.planned.spend);
}
