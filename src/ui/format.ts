import { loc, onLang } from '../i18n';
import type { MetricKey } from '../domain/types';

export type Kind = 'money' | 'money4' | 'int' | 'pct' | 'dec';

export const METRICS: Record<MetricKey, { label: string; short: string; kind: Kind; group: 'cost' | 'volume' | 'rate' | 'unit' }> = {
  gross: { label: 'Investimento bruto', short: 'Bruto', kind: 'money', group: 'cost' },
  discountPct: { label: 'Desconto', short: 'Desc.', kind: 'pct', group: 'cost' },
  net: { label: 'Investimento líquido', short: 'Líquido', kind: 'money', group: 'cost' },
  techCost: { label: 'Custos de tecnologia', short: 'Tecnol.', kind: 'money', group: 'cost' },
  otherCost: { label: 'Outros custos', short: 'Outros', kind: 'money', group: 'cost' },
  total: { label: 'Investimento total', short: 'Total', kind: 'money', group: 'cost' },
  impressions: { label: 'Impressões', short: 'Impressões', kind: 'int', group: 'volume' },
  reach: { label: 'Reach / Alcance', short: 'Reach', kind: 'int', group: 'volume' },
  frequency: { label: 'Frequência', short: 'Freq.', kind: 'dec', group: 'rate' },
  clicks: { label: 'Cliques', short: 'Cliques', kind: 'int', group: 'volume' },
  views: { label: 'Views', short: 'Views', kind: 'int', group: 'volume' },
  leads: { label: 'Leads', short: 'Leads', kind: 'int', group: 'volume' },
  conversions: { label: 'Conversões', short: 'Conv.', kind: 'int', group: 'volume' },
  ctr: { label: 'CTR', short: 'CTR', kind: 'pct', group: 'rate' },
  vtr: { label: 'VTR', short: 'VTR', kind: 'pct', group: 'rate' },
  cvr: { label: 'Taxa de conversão', short: 'CVR', kind: 'pct', group: 'rate' },
  cpm: { label: 'CPM', short: 'CPM', kind: 'money', group: 'unit' },
  cpc: { label: 'CPC', short: 'CPC', kind: 'money', group: 'unit' },
  cpv: { label: 'CPV', short: 'CPV', kind: 'money4', group: 'unit' },
  cpl: { label: 'CPL', short: 'CPL', kind: 'money', group: 'unit' },
  cpa: { label: 'CPA', short: 'CPA', kind: 'money', group: 'unit' },
  grp: { label: 'GRP', short: 'GRP', kind: 'dec', group: 'volume' },
  cpp: { label: 'CPP (custo por ponto)', short: 'CPP', kind: 'money', group: 'unit' },
  reachPct: { label: 'Reach % do target', short: 'Reach %', kind: 'pct', group: 'rate' },
  insertions: { label: 'Inserções / spots', short: 'Inserções', kind: 'int', group: 'volume' },
  unitPrice: { label: 'Preço unitário', short: 'Preço un.', kind: 'money', group: 'unit' },
};

/** Always group thousands (the TS lib still types useGrouping as boolean). */
export const GROUP = { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions;
// pt-PT only groups numbers with 5+ digits by default ("3769 €" next to "90 165 €"); always group thousands.
const nf = (opts: Intl.NumberFormatOptions) => new Intl.NumberFormat(loc(), { ...GROUP, ...opts });
const makeF = () => ({
  money: nf({ style: 'currency', currency: 'EUR', maximumFractionDigits: 2, minimumFractionDigits: 2 }),
  money0: nf({ style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }),
  money4: nf({ style: 'currency', currency: 'EUR', maximumFractionDigits: 4, minimumFractionDigits: 3 }),
  int: nf({ maximumFractionDigits: 0 }),
  dec: nf({ maximumFractionDigits: 2, minimumFractionDigits: 1 }),
  pct: nf({ maximumFractionDigits: 2, minimumFractionDigits: 1 }),
  compact: nf({ notation: 'compact', maximumFractionDigits: 1 }),
});
// formatters follow the interface language (numbers and dates in pt-PT or en-US)
let F = makeF();
onLang(() => { F = makeF(); });

export function fmt(v: number | undefined, kind: Kind): string {
  if (v === undefined || !Number.isFinite(v)) return '—';
  switch (kind) {
    case 'money': return Math.abs(v) >= 1000 ? F.money0.format(v) : F.money.format(v);
    case 'money4': return F.money4.format(v);
    case 'int': return F.int.format(v);
    case 'dec': return F.dec.format(v);
    case 'pct': return F.pct.format(v) + '%';
  }
}

export const eur = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? '—' : F.money0.format(v));
// pt-PT abbreviates thousands of millions as "mM", which reads badly; use "mil M" instead
const cmp = (v: number) => (Math.abs(v) >= 1e9 && loc() === 'pt-PT' ? `${F.dec.format(v / 1e9)} mil M` : F.compact.format(v));
export const compact = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? '—' : cmp(v));
export const compactEur = (v: number) => (loc() === 'pt-PT' ? cmp(v) + ' €' : '€' + cmp(v));
export const int = (v: number | undefined) => fmt(v, 'int');

/** Parse user input in pt-PT or plain format: "1 234,5", "1.234,5", "1234.5", "12%". */
export function parseNum(s: string): number | undefined {
  const t = s.replace(/[€%\s ]/g, '');
  if (!t) return undefined;
  let n: string;
  if (loc() === 'en-US') n = t.replace(/,/g, '');
  else if (t.includes(',')) n = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) n = t.replace(/\./g, '');
  else n = t;
  const v = Number(n);
  return Number.isFinite(v) ? v : undefined;
}

export const shortDate = (iso: string) => {
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString(loc(), { day: '2-digit', month: 'short' }).replace('.', '');
};
export const longDate = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString(loc(), { day: 'numeric', month: 'long', year: 'numeric' });
export const monthLabel = (ym: string) => new Date(ym + '-01T00:00:00').toLocaleDateString(loc(), { month: 'short', year: '2-digit' }).replace('.', '');

/** Decimal with comma and thousands separators, fixed number of decimals. */
export const decN = (v: number | undefined, d = 1) => (v === undefined || !Number.isFinite(v) ? '—' : nf({ minimumFractionDigits: d, maximumFractionDigits: d }).format(v));
