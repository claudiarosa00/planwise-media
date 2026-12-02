import { loc } from '../i18n';
import { GROUP } from '../ui/format';
import type { BuyType, MetricKey, MetricValues, PlanLine } from '../domain/types';

/**
 * Calculation engine.
 *
 * Every metric is linked to others by standard media formulas. Each formula is
 * written in all of its solvable directions (e.g. CPM = Net/Imp×1000, Imp = Net/CPM×1000,
 * Net = Imp×CPM/1000). The solver takes the fields the user typed (`manual`) as fixed
 * and propagates through the relations until nothing new can be derived. Whatever
 * the user chooses to enter, the rest is filled in when the maths allows it.
 */

type Ctx = Pick<PlanLine, 'buyType' | 'campaignType' | 'format' | 'channel'> & { media?: string };

interface Relation {
  target: MetricKey;
  inputs: MetricKey[];
  fn: (v: Required<MetricValues>) => number;
  label: string;
  when?: (c: Ctx) => boolean;
}

const isLeadBuy = (c: Ctx) => c.buyType === 'CPL';

export const RELATIONS: Relation[] = [
  // Costs
  { target: 'net', inputs: ['gross', 'discountPct'], fn: (v) => v.gross * (1 - v.discountPct / 100), label: 'Líquido = Bruto × (1 − Desconto)' },
  { target: 'gross', inputs: ['net', 'discountPct'], fn: (v) => v.net / (1 - v.discountPct / 100), label: 'Bruto = Líquido ÷ (1 − Desconto)' },
  { target: 'discountPct', inputs: ['gross', 'net'], fn: (v) => (1 - v.net / v.gross) * 100, label: 'Desconto = 1 − Líquido ÷ Bruto' },
  // Delivery from unit cost
  { target: 'impressions', inputs: ['net', 'cpm'], fn: (v) => (v.net / v.cpm) * 1000, label: 'Impressões = Investimento ÷ CPM × 1.000' },
  { target: 'clicks', inputs: ['net', 'cpc'], fn: (v) => v.net / v.cpc, label: 'Cliques = Investimento ÷ CPC' },
  { target: 'views', inputs: ['net', 'cpv'], fn: (v) => v.net / v.cpv, label: 'Views = Investimento ÷ CPV' },
  { target: 'leads', inputs: ['net', 'cpl'], fn: (v) => v.net / v.cpl, label: 'Leads = Investimento ÷ CPL' },
  { target: 'conversions', inputs: ['net', 'cpa'], fn: (v) => v.net / v.cpa, label: 'Conversões = Investimento ÷ CPA' },
  // Funnel ratios (forward)
  { target: 'clicks', inputs: ['impressions', 'ctr'], fn: (v) => (v.impressions * v.ctr) / 100, label: 'Cliques = Impressões × CTR' },
  { target: 'views', inputs: ['impressions', 'vtr'], fn: (v) => (v.impressions * v.vtr) / 100, label: 'Views = Impressões × VTR' },
  { target: 'leads', inputs: ['clicks', 'cvr'], fn: (v) => (v.clicks * v.cvr) / 100, label: 'Leads = Cliques × Taxa de conversão', when: isLeadBuy },
  { target: 'conversions', inputs: ['clicks', 'cvr'], fn: (v) => (v.clicks * v.cvr) / 100, label: 'Conversões = Cliques × Taxa de conversão', when: (c) => !isLeadBuy(c) },
  { target: 'reach', inputs: ['impressions', 'frequency'], fn: (v) => v.impressions / v.frequency, label: 'Reach = Impressões ÷ Frequência' },
  { target: 'frequency', inputs: ['impressions', 'reach'], fn: (v) => v.impressions / v.reach, label: 'Frequência = Impressões ÷ Reach' },
  // Funnel ratios (backward)
  { target: 'impressions', inputs: ['clicks', 'ctr'], fn: (v) => (v.clicks * 100) / v.ctr, label: 'Impressões = Cliques ÷ CTR' },
  { target: 'impressions', inputs: ['views', 'vtr'], fn: (v) => (v.views * 100) / v.vtr, label: 'Impressões = Views ÷ VTR' },
  { target: 'impressions', inputs: ['reach', 'frequency'], fn: (v) => v.reach * v.frequency, label: 'Impressões = Reach × Frequência' },
  { target: 'clicks', inputs: ['leads', 'cvr'], fn: (v) => (v.leads * 100) / v.cvr, label: 'Cliques = Leads ÷ Taxa de conversão', when: isLeadBuy },
  { target: 'clicks', inputs: ['conversions', 'cvr'], fn: (v) => (v.conversions * 100) / v.cvr, label: 'Cliques = Conversões ÷ Taxa de conversão', when: (c) => !isLeadBuy(c) },
  // Investment from volume × unit cost
  { target: 'net', inputs: ['impressions', 'cpm'], fn: (v) => (v.impressions * v.cpm) / 1000, label: 'Investimento = Impressões × CPM ÷ 1.000' },
  { target: 'net', inputs: ['clicks', 'cpc'], fn: (v) => v.clicks * v.cpc, label: 'Investimento = Cliques × CPC' },
  { target: 'net', inputs: ['views', 'cpv'], fn: (v) => v.views * v.cpv, label: 'Investimento = Views × CPV' },
  { target: 'net', inputs: ['leads', 'cpl'], fn: (v) => v.leads * v.cpl, label: 'Investimento = Leads × CPL' },
  { target: 'net', inputs: ['conversions', 'cpa'], fn: (v) => v.conversions * v.cpa, label: 'Investimento = Conversões × CPA' },
  // Derived KPIs
  { target: 'cpm', inputs: ['net', 'impressions'], fn: (v) => (v.net / v.impressions) * 1000, label: 'CPM = Investimento ÷ Impressões × 1.000' },
  { target: 'ctr', inputs: ['clicks', 'impressions'], fn: (v) => (v.clicks / v.impressions) * 100, label: 'CTR = Cliques ÷ Impressões × 100' },
  { target: 'vtr', inputs: ['views', 'impressions'], fn: (v) => (v.views / v.impressions) * 100, label: 'VTR = Views ÷ Impressões × 100' },
  { target: 'cpc', inputs: ['net', 'clicks'], fn: (v) => v.net / v.clicks, label: 'CPC = Investimento ÷ Cliques' },
  { target: 'cpv', inputs: ['net', 'views'], fn: (v) => v.net / v.views, label: 'CPV = Investimento ÷ Views' },
  { target: 'cpl', inputs: ['net', 'leads'], fn: (v) => v.net / v.leads, label: 'CPL = Investimento ÷ Leads' },
  { target: 'cpa', inputs: ['net', 'conversions'], fn: (v) => v.net / v.conversions, label: 'CPA = Investimento ÷ Conversões' },
  { target: 'cvr', inputs: ['leads', 'clicks'], fn: (v) => (v.leads / v.clicks) * 100, label: 'Taxa de conversão = Leads ÷ Cliques', when: isLeadBuy },
  { target: 'cvr', inputs: ['conversions', 'clicks'], fn: (v) => (v.conversions / v.clicks) * 100, label: 'Taxa de conversão = Conversões ÷ Cliques', when: (c) => !isLeadBuy(c) },
  // Offline media: GRPs × cost per point, insertions × unit price, reach % × frequency
  { target: 'net', inputs: ['grp', 'cpp'], fn: (v) => v.grp * v.cpp, label: 'Investimento = GRP × CPP' },
  { target: 'grp', inputs: ['net', 'cpp'], fn: (v) => v.net / v.cpp, label: 'GRP = Investimento ÷ CPP' },
  { target: 'cpp', inputs: ['net', 'grp'], fn: (v) => v.net / v.grp, label: 'CPP = Investimento ÷ GRP' },
  { target: 'net', inputs: ['insertions', 'unitPrice'], fn: (v) => v.insertions * v.unitPrice, label: 'Investimento = Inserções × Preço unitário' },
  { target: 'insertions', inputs: ['net', 'unitPrice'], fn: (v) => v.net / v.unitPrice, label: 'Inserções = Investimento ÷ Preço unitário' },
  { target: 'unitPrice', inputs: ['net', 'insertions'], fn: (v) => v.net / v.insertions, label: 'Preço unitário = Investimento ÷ Inserções' },
  { target: 'frequency', inputs: ['grp', 'reachPct'], fn: (v) => v.grp / v.reachPct, label: 'Frequência = GRP ÷ Reach %' },
  { target: 'reachPct', inputs: ['grp', 'frequency'], fn: (v) => v.grp / v.frequency, label: 'Reach % = GRP ÷ Frequência' },
  { target: 'grp', inputs: ['reachPct', 'frequency'], fn: (v) => v.reachPct * v.frequency, label: 'GRP = Reach % × Frequência' },
  // Total cost (tech and other costs default to 0)
  { target: 'total', inputs: ['net', 'techCost', 'otherCost'], fn: (v) => v.net + v.techCost + v.otherCost, label: 'Total = Líquido + Tecnologia + Outros' },
];

export interface CalcWarning {
  field: MetricKey;
  message: string;
  severity: 'error' | 'warning';
}

export interface CalcResult {
  values: MetricValues;
  /** How each auto field was obtained (formula label). */
  derivedBy: Partial<Record<MetricKey, string>>;
  warnings: CalcWarning[];
}

const valid = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

export function solve(line: Pick<PlanLine, 'values' | 'manual' | 'buyType' | 'campaignType' | 'format' | 'channel'> & { media?: string }): CalcResult {
  const known: MetricValues = {};
  const derivedBy: CalcResult['derivedBy'] = {};
  const warnings: CalcWarning[] = [];
  const manual = new Set(line.manual);

  for (const k of manual) {
    const v = line.values[k];
    if (valid(v)) known[k] = v;
  }
  // Optional cost components: absent means zero.
  if (!valid(known.techCost)) known.techCost = 0;
  if (!valid(known.otherCost)) known.otherCost = 0;
  if (!valid(known.discountPct) && !manual.has('discountPct')) {
    // discount is only derived if gross and net are both typed; otherwise assume none
    if (!(manual.has('gross') && manual.has('net'))) known.discountPct = 0;
  }

  const active = RELATIONS.filter((r) => !r.when || r.when(line));
  const divZero = new Set<string>();
  let progress = true;
  let guard = 0;
  while (progress && guard++ < 50) {
    progress = false;
    for (const r of active) {
      if (valid(known[r.target])) continue;
      if (!r.inputs.every((i) => valid(known[i]))) continue;
      const out = r.fn(known as Required<MetricValues>);
      if (!valid(out)) {
        if (!divZero.has(r.label)) {
          divZero.add(r.label);
          warnings.push({ field: r.target, severity: 'warning', message: `Não foi possível calcular (${r.label}): divisão por zero ou valor inválido.` });
        }
        continue;
      }
      known[r.target] = out;
      derivedBy[r.target] = r.label;
      progress = true;
    }
  }

  // Over-determination: a typed value must agree with what the other known values imply.
  for (const r of active) {
    if (!manual.has(r.target) || !r.inputs.every((i) => valid(known[i]))) continue;
    const expected = r.fn(known as Required<MetricValues>);
    const actual = known[r.target];
    if (valid(expected) && valid(actual) && Math.abs(expected - actual) > Math.max(0.01, Math.abs(expected) * 0.01)) {
      if (warnings.some((w) => w.field === r.target && w.severity === 'error')) continue;
      warnings.push({ field: r.target, severity: 'error', message: `Valores incompatíveis: ${r.label} daria ${round(expected)}, mas foi introduzido ${round(actual)}. Passe um dos campos a automático.` });
    }
  }

  // Sanity checks
  const v = known;
  const chk = (cond: boolean, field: MetricKey, message: string, severity: 'error' | 'warning' = 'error') => {
    if (cond) warnings.push({ field, message, severity });
  };
  (Object.keys(v) as MetricKey[]).forEach((k) => chk((v[k] as number) < 0, k, 'Valor negativo.'));
  chk(valid(v.ctr) && v.ctr! > 100, 'ctr', 'CTR acima de 100%.');
  chk(valid(v.vtr) && v.vtr! > 100, 'vtr', 'VTR acima de 100%.');
  chk(valid(v.cvr) && v.cvr! > 100, 'cvr', 'Taxa de conversão acima de 100%.');
  chk(valid(v.discountPct) && (v.discountPct! >= 100), 'discountPct', 'Desconto tem de ser inferior a 100%.');
  chk(valid(v.frequency) && v.frequency! < 1, 'frequency', 'Frequência inferior a 1.');
  chk(valid(v.reachPct) && v.reachPct! > 100, 'reachPct', 'Reach acima de 100% do target.');
  chk(valid(v.reach) && valid(v.impressions) && v.reach! > v.impressions!, 'reach', 'Reach superior às impressões.');
  chk(valid(v.ctr) && v.ctr! > 15, 'ctr', 'CTR invulgarmente alto (>15%). Confirme o benchmark.', 'warning');
  chk(!valid(v.net), 'net', 'Investimento indefinido: introduza o bruto ou um volume com custo unitário.', 'warning');

  return { values: known, derivedBy, warnings };
}

/** Apply a user edit: the field becomes manual and the line is recalculated. */
export function editValue(line: PlanLine, field: MetricKey, value: number | undefined): PlanLine {
  const values = { ...line.values, [field]: value };
  let manual = line.manual.includes(field) ? line.manual : [...line.manual, field];
  if (value === undefined) manual = manual.filter((m) => m !== field);
  return recalc({ ...line, values, manual });
}

export function toggleManual(line: PlanLine, field: MetricKey): PlanLine {
  const isManual = line.manual.includes(field);
  const manual = isManual ? line.manual.filter((m) => m !== field) : [...line.manual, field];
  return recalc({ ...line, manual });
}

export function recalc(line: PlanLine): PlanLine {
  const res = solve(line);
  // keep manual values exactly as typed; replace the rest with solver output
  const values: MetricValues = {};
  for (const m of line.manual) if (line.values[m] !== undefined) values[m] = line.values[m];
  for (const [k, val] of Object.entries(res.values)) if (!line.manual.includes(k as MetricKey)) values[k as MetricKey] = val;
  return { ...line, values };
}

export const UNIT_COST_FIELD: Record<BuyType, MetricKey> = {
  CPM: 'cpm', vCPM: 'cpm', CPC: 'cpc', CPV: 'cpv', CPCV: 'cpv', CPL: 'cpl', CPA: 'cpa', CPP: 'cpp', 'Por inserção': 'unitPrice', 'Flat Fee': 'net',
};

/** Default manual inputs per buy type, used when a line is created or its buy type changes. */
export const DEFAULT_INPUTS: Record<BuyType, MetricKey[]> = {
  CPM: ['gross', 'discountPct', 'cpm', 'ctr', 'frequency'],
  vCPM: ['gross', 'discountPct', 'cpm', 'ctr', 'frequency'],
  CPC: ['gross', 'discountPct', 'cpc', 'ctr', 'cvr'],
  CPV: ['gross', 'discountPct', 'cpv', 'vtr', 'frequency'],
  CPCV: ['gross', 'discountPct', 'cpv', 'vtr', 'frequency'],
  CPL: ['gross', 'discountPct', 'cpl', 'cvr', 'ctr'],
  CPA: ['gross', 'discountPct', 'cpa', 'cvr', 'ctr'],
  CPP: ['gross', 'discountPct', 'cpp', 'reachPct'],
  'Por inserção': ['discountPct', 'insertions', 'unitPrice'],
  'Flat Fee': ['gross', 'discountPct', 'impressions', 'ctr', 'frequency'],
};

export const OFFLINE_MEDIA = ['TV', 'Rádio', 'Imprensa', 'Exterior', 'Cinema'];
/** A line is planned with offline metrics when bought by GRP/insertion, or flat fee in an offline medium. */
export const isOfflineLine = (c: { media: string; buyType: BuyType }) =>
  c.buyType === 'CPP' || c.buyType === 'Por inserção' || (c.buyType === 'Flat Fee' && OFFLINE_MEDIA.includes(c.media));

const VIDEO_RE = /v[ií]deo|bumper|in-?stream|ctv|reels|topview|spot|pre-?roll|shorts/i;

/** Which metrics make sense for a line, so irrelevant fields are hidden or greyed out. */
export function relevantMetrics(c: Ctx): Set<MetricKey> {
  const s = new Set<MetricKey>(['gross', 'discountPct', 'net', 'techCost', 'otherCost', 'total']);
  const add = (...k: MetricKey[]) => k.forEach((x) => s.add(x));
  if (isOfflineLine({ media: c.media ?? 'Digital', buyType: c.buyType })) {
    add('insertions', 'unitPrice');
    if (c.buyType === 'CPP' || c.media === 'TV' || c.media === 'Rádio') add('grp', 'cpp', 'reachPct', 'frequency');
    return s;
  }
  switch (c.buyType) {
    case 'CPM': case 'vCPM': case 'Flat Fee': add('impressions', 'cpm', 'reach', 'frequency', 'clicks', 'ctr', 'cpc'); break;
    case 'CPC': add('clicks', 'cpc', 'impressions', 'ctr', 'cpm', 'conversions', 'cvr', 'cpa'); break;
    case 'CPV': case 'CPCV': add('views', 'vtr', 'cpv', 'impressions', 'cpm', 'reach', 'frequency'); break;
    case 'CPL': add('leads', 'cpl', 'clicks', 'cvr', 'ctr', 'impressions', 'cpc', 'cpm'); break;
    case 'CPA': add('conversions', 'cpa', 'cvr', 'clicks', 'cpc', 'impressions', 'ctr', 'cpm'); break;
  }
  if (VIDEO_RE.test(c.format)) add('views', 'vtr', 'cpv');
  if (c.campaignType === 'Performance' && c.buyType !== 'CPL') add('conversions', 'cvr', 'cpa');
  if (/search|pesquisa/i.test(c.channel)) { s.delete('reach'); s.delete('frequency'); }
  return s;
}

/** Switch buy type: reset manual inputs to the type's defaults, carrying over known values. */
export function changeBuyType(line: PlanLine, buyType: BuyType): PlanLine {
  const manual = DEFAULT_INPUTS[buyType];
  const values: MetricValues = {};
  for (const m of manual) if (line.values[m] !== undefined) values[m] = line.values[m];
  return recalc({ ...line, buyType, manual, values });
}

function round(n: number) {
  return Math.abs(n) >= 100 ? Math.round(n).toLocaleString(loc(), GROUP) : n.toLocaleString(loc(), { ...GROUP, maximumFractionDigits: 3 });
}

// ---------- Aggregation ----------

export interface Totals {
  gross: number; net: number; total: number; techCost: number; otherCost: number;
  impressions: number; reach: number; clicks: number; views: number; leads: number; conversions: number;
  grp: number; insertions: number;
  cpm?: number; cpc?: number; ctr?: number; cpv?: number; vtr?: number; cpl?: number; cpa?: number;
}

export function aggregate(lines: PlanLine[]): Totals {
  const t: Totals = { gross: 0, net: 0, total: 0, techCost: 0, otherCost: 0, impressions: 0, reach: 0, clicks: 0, views: 0, leads: 0, conversions: 0, grp: 0, insertions: 0 };
  // Unit costs are weighted only over the lines that deliver that volume
  // (e.g. CPL = net of lead-generating lines ÷ leads), so blended KPIs stay meaningful.
  const netFor = { impressions: 0, clicks: 0, views: 0, leads: 0, conversions: 0 };
  const impFor = { clicks: 0, views: 0 };
  for (const l of lines) {
    const rel = relevantMetrics(l);
    const v = l.values;
    (['gross', 'net', 'total', 'techCost', 'otherCost'] as const).forEach((k) => { if (valid(v[k])) t[k] += v[k]!; });
    if (rel.has('grp') && valid(v.grp)) t.grp += v.grp!;
    if (rel.has('insertions') && valid(v.insertions)) t.insertions += v.insertions!;
    (['impressions', 'reach', 'clicks', 'views', 'leads', 'conversions'] as const).forEach((k) => {
      if (rel.has(k) && valid(v[k])) {
        t[k] += v[k]!;
        if (k !== 'reach' && valid(v.net)) netFor[k] += v.net!;
        if ((k === 'clicks' || k === 'views') && valid(v.impressions)) impFor[k] += v.impressions!;
      }
    });
  }
  const div = (a: number, b: number, m = 1) => (b > 0 ? (a / b) * m : undefined);
  t.cpm = div(netFor.impressions, t.impressions, 1000);
  t.cpc = div(netFor.clicks, t.clicks);
  t.ctr = div(t.clicks, impFor.clicks, 100);
  t.cpv = div(netFor.views, t.views);
  t.vtr = div(t.views, impFor.views, 100);
  t.cpl = div(netFor.leads, t.leads);
  t.cpa = div(netFor.conversions, t.conversions);
  return t;
}

/** Spread each line's total investment evenly over its days and bucket by week (Monday) or month. */
export function spendOverTime(lines: PlanLine[], bucket: 'week' | 'month', groupBy: (l: PlanLine) => string) {
  const map = new Map<string, Record<string, number>>();
  for (const l of lines) {
    const s = new Date(l.start + 'T00:00:00');
    const e = new Date(l.end + 'T00:00:00');
    const days = Math.round((e.getTime() - s.getTime()) / 86400000) + 1;
    if (!(days > 0) || !valid(l.values.total)) continue;
    const perDay = l.values.total! / days;
    const g = groupBy(l);
    for (let i = 0; i < days; i++) {
      const d = new Date(s.getTime() + i * 86400000);
      const key = bucket === 'month' ? toISO(d).slice(0, 7) : mondayOf(d);
      const row = map.get(key) ?? {};
      row[g] = (row[g] ?? 0) + perDay;
      map.set(key, row);
    }
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([period, row]) => ({ period, ...row }));
}

export function mondayOf(d: Date) {
  const x = new Date(d);
  const day = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - day);
  return toISO(x);
}

export function toISO(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}
