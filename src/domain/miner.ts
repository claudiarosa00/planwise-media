import type { Campaign, Client, PlanLine } from './types';
import { monthShares } from './billing';

/**
 * Miner: a flat, table-shaped mirror of every investment the platform holds — one row per
 * insertion and month (amounts spread pro rata over the days of each month), plus the agency
 * fees, for every client. Everything else (grouping, filters, exports) works on these rows.
 */

export interface MinerRow {
  id: string;
  year: string;
  month: string; // YYYY-MM
  clientNo: number;
  client: string;
  brand: string;
  campaignNo: number;
  campaign: string;
  campaignStatus: string;
  media: string;
  channel: string;
  supplier: string;
  vehicle: string;
  format: string;
  funnel: string;
  type: string; // Branding / Performance
  buyType: string;
  kind: 'Media' | 'Fee';
  gross: number; // valor de tabela
  net: number; // investimento negociado
  tech: number; // custos técnicos e outros
  fee: number;
  total: number; // net + tech + fee
  real: number; // executado (real), spread like the plan
  impressions: number;
  clicks: number;
  views: number;
  leads: number;
  grp: number;
  insertions: number;
}

export type MinerDim = 'year' | 'month' | 'client' | 'brand' | 'campaign' | 'campaignStatus' | 'media' | 'channel' | 'supplier' | 'vehicle' | 'format' | 'funnel' | 'type' | 'buyType' | 'kind';
export type MinerMeasure = 'gross' | 'net' | 'saving' | 'discount' | 'tech' | 'fee' | 'total' | 'real' | 'impressions' | 'clicks' | 'views' | 'leads' | 'grp' | 'insertions' | 'cpm' | 'cpp';

export const DIMS: { k: MinerDim; label: string }[] = [
  { k: 'year', label: 'Ano' }, { k: 'month', label: 'Mês' }, { k: 'client', label: 'Cliente' }, { k: 'brand', label: 'Marca' }, { k: 'campaign', label: 'Campanha' },
  { k: 'campaignStatus', label: 'Estado da campanha' }, { k: 'media', label: 'Meio' }, { k: 'channel', label: 'Canal' }, { k: 'supplier', label: 'Fornecedor' },
  { k: 'vehicle', label: 'Suporte' }, { k: 'format', label: 'Formato' }, { k: 'funnel', label: 'Funil' }, { k: 'type', label: 'Branding / Perf.' }, { k: 'buyType', label: 'Compra' }, { k: 'kind', label: 'Tipo de valor' },
];

export const MEASURES: { k: MinerMeasure; label: string; kind: 'money' | 'int' | 'dec' | 'pct' }[] = [
  { k: 'gross', label: 'Valor de tabela', kind: 'money' },
  { k: 'net', label: 'Investimento negociado', kind: 'money' },
  { k: 'saving', label: 'Poupança negociada', kind: 'money' },
  { k: 'discount', label: 'Desconto', kind: 'pct' },
  { k: 'tech', label: 'Custos técnicos', kind: 'money' },
  { k: 'fee', label: 'Fee da agência', kind: 'money' },
  { k: 'total', label: 'Total (líq. + técn. + fee)', kind: 'money' },
  { k: 'real', label: 'Executado (real)', kind: 'money' },
  { k: 'impressions', label: 'Impressões', kind: 'int' },
  { k: 'clicks', label: 'Cliques', kind: 'int' },
  { k: 'views', label: 'Views', kind: 'int' },
  { k: 'leads', label: 'Leads', kind: 'int' },
  { k: 'grp', label: 'GRP', kind: 'dec' },
  { k: 'insertions', label: 'Inserções / spots', kind: 'int' },
  { k: 'cpm', label: 'CPM', kind: 'money' },
  { k: 'cpp', label: 'CPP', kind: 'money' },
];

const inRange = (m: string, start?: string, end?: string) => (!start || m >= start.slice(0, 7)) && (!end || m <= end.slice(0, 7));
const applies = (media: string, list?: string[]) => !list?.length || list.includes(media);

export function minerRows(clients: Client[], campaigns: Campaign[], lines: PlanLine[]): MinerRow[] {
  const rows: MinerRow[] = [];
  for (const cl of clients) {
    const fees = cl.fees ?? [];
    const cs = campaigns.filter((c) => c.clientId === cl.id);
    for (const c of cs) {
      const ls = lines.filter((l) => l.campaignId === c.id);
      const startMonth = c.start.slice(0, 7);
      // per-campaign fees are spread over the campaign's insertions (by net) in its first month
      const campaignFees = fees.filter((f) => f.kind === 'campaign' && f.amount && inRange(startMonth, f.start, f.end));
      for (const l of ls) {
        const shares = monthShares(l.start, l.end);
        const net = l.values.net ?? 0, gross = l.values.gross ?? 0, tech = (l.values.techCost ?? 0) + (l.values.otherCost ?? 0);
        for (const [m, sh] of Object.entries(shares)) {
          let fee = 0;
          for (const f of fees) {
            if (!inRange(m, f.start, f.end)) continue;
            if (f.kind === 'commission' && f.pct && applies(l.media, f.media)) fee += (net * sh * f.pct) / 100;
            if (f.kind === 'techPct' && f.pct) fee += (tech * sh * f.pct) / 100;
          }
          if (m === startMonth) for (const f of campaignFees) {
            const base = ls.filter((x) => applies(x.media, f.media)).reduce((a, x) => a + (x.values.net ?? 0), 0);
            if (base && applies(l.media, f.media)) fee += (f.amount! * net) / base;
          }
          rows.push({
            id: `${l.id}|${m}`, year: m.slice(0, 4), month: m, clientNo: cl.number, client: cl.name, brand: c.brand, campaignNo: c.number, campaign: c.name, campaignStatus: c.status,
            media: l.media, channel: l.channel, supplier: l.supplier, vehicle: l.platform, format: l.format, funnel: l.funnel, type: l.campaignType, buyType: l.buyType, kind: 'Media',
            gross: gross * sh, net: net * sh, tech: tech * sh, fee, total: net * sh + tech * sh + fee, real: (l.actual?.spend ?? 0) * sh,
            impressions: (l.values.impressions ?? 0) * sh, clicks: (l.values.clicks ?? 0) * sh, views: (l.values.views ?? 0) * sh, leads: (l.values.leads ?? 0) * sh,
            grp: (l.values.grp ?? 0) * sh, insertions: (l.values.insertions ?? 0) * sh,
          });
        }
      }
    }
    // monthly retainers belong to the client, not to a campaign
    const months = [...new Set(rows.filter((r) => r.client === cl.name).map((r) => r.month))].sort();
    for (const f of fees.filter((x) => x.kind === 'retainer' && x.amount)) {
      const from = f.start?.slice(0, 7) ?? months[0];
      const to = f.end?.slice(0, 7) ?? (months.length ? `${months[months.length - 1].slice(0, 4)}-12` : undefined);
      if (!from || !to) continue;
      for (let [y, mo] = from.split('-').map(Number); y * 100 + mo <= Number(to.replace('-', '')); mo === 12 ? (y++, mo = 1) : mo++) {
        const m = `${y}-${String(mo).padStart(2, '0')}`;
        rows.push({
          id: `fee|${f.id}|${m}`, year: String(y), month: m, clientNo: cl.number, client: cl.name, brand: '—', campaignNo: 0, campaign: 'Fee mensal do cliente', campaignStatus: '—',
          media: '—', channel: '—', supplier: '—', vehicle: '—', format: f.label, funnel: '—', type: '—', buyType: '—', kind: 'Fee',
          gross: 0, net: 0, tech: 0, fee: f.amount!, total: f.amount!, real: 0, impressions: 0, clicks: 0, views: 0, leads: 0, grp: 0, insertions: 0,
        });
      }
    }
  }
  return rows.sort((a, b) => a.month.localeCompare(b.month) || a.clientNo - b.clientNo || a.campaignNo - b.campaignNo);
}

export interface Agg { gross: number; net: number; tech: number; fee: number; total: number; real: number; impressions: number; clicks: number; views: number; leads: number; grp: number; insertions: number; n: number }
export const emptyAgg = (): Agg => ({ gross: 0, net: 0, tech: 0, fee: 0, total: 0, real: 0, impressions: 0, clicks: 0, views: 0, leads: 0, grp: 0, insertions: 0, n: 0 });
export function sum(rows: MinerRow[]): Agg {
  const a = emptyAgg();
  for (const r of rows) { a.gross += r.gross; a.net += r.net; a.tech += r.tech; a.fee += r.fee; a.total += r.total; a.real += r.real; a.impressions += r.impressions; a.clicks += r.clicks; a.views += r.views; a.leads += r.leads; a.grp += r.grp; a.insertions += r.insertions; a.n++; }
  return a;
}
/** Value of a measure for an aggregate (derived measures computed from the sums). */
export function measure(a: Agg, k: MinerMeasure): number | undefined {
  switch (k) {
    case 'saving': return a.gross - a.net;
    case 'discount': return a.gross ? (1 - a.net / a.gross) * 100 : undefined;
    case 'cpm': return a.impressions ? (a.net / a.impressions) * 1000 : undefined;
    case 'cpp': return a.grp ? a.net / a.grp : undefined;
    default: return a[k];
  }
}

export interface Group { key: string; label: string; depth: number; agg: Agg; children: Group[]; rows: MinerRow[] }

/** Nested grouping by the chosen dimensions. */
export function group(rows: MinerRow[], dims: MinerDim[], depth = 0): Group[] {
  if (!dims.length) return [];
  const [d, ...rest] = dims;
  const m = new Map<string, MinerRow[]>();
  for (const r of rows) { const k = String(r[d]); m.set(k, [...(m.get(k) ?? []), r]); }
  return [...m].map(([k, rs]) => ({ key: `${depth}|${k}`, label: k, depth, agg: sum(rs), children: group(rs, rest, depth + 1), rows: rs }));
}
