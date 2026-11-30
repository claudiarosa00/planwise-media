import type { BillingRecord, BillingStatus, Campaign, Client, FeeKind, FeeRule, PlanLine } from './types';

/**
 * Billing (faturação) and reporting for one client.
 *
 * Billing items are computed, not stored: each insertion's net media and technology costs
 * are spread over the months it runs (pro rata by days), and the client's fees are applied
 * on top. Only the status of each item (invoiced / paid, invoice number) is stored, keyed by
 * the item's stable key, so the items follow the plan when it changes.
 */

export const FEE_KINDS: { kind: FeeKind; label: string; unit: '%' | '€'; hint: string }[] = [
  { kind: 'commission', label: 'Comissão sobre media', unit: '%', hint: '% do investimento líquido em media dos meios escolhidos, faturado mensalmente' },
  { kind: 'techPct', label: 'Fee sobre custos técnicos', unit: '%', hint: '% dos custos de tecnologia e outros custos (ad serving, verificação…)' },
  { kind: 'retainer', label: 'Fee mensal fixo', unit: '€', hint: 'valor fixo por mês durante a validade' },
  { kind: 'campaign', label: 'Fee por campanha', unit: '€', hint: 'valor fixo por campanha, faturado no mês de início' },
];
export const feeKindLabel = (k: FeeKind) => FEE_KINDS.find((f) => f.kind === k)?.label ?? k;

export const VAT = 0.23;

export type BillingKind = 'media' | 'tech' | 'fee';

export interface BillingItem {
  key: string;
  month: string; // YYYY-MM
  campaignId: string; // '' for client-level fees (retainer)
  campaignName: string;
  kind: BillingKind;
  label: string;
  supplier?: string;
  /** Base the fee was computed on (for % fees). */
  base?: number;
  amount: number;
  status: BillingStatus;
  record?: BillingRecord;
}

const DAY = 86400000;
const t = (iso: string) => Date.parse(iso + 'T00:00:00Z');
const monthStart = (m: string) => t(m + '-01');
const monthEnd = (m: string) => { const [y, mo] = m.split('-').map(Number); return Date.UTC(y, mo, 0); };
export const monthsBetween = (a: string, b: string) => {
  const out: string[] = [];
  let [y, m] = a.slice(0, 7).split('-').map(Number);
  const [y2, m2] = b.slice(0, 7).split('-').map(Number);
  while (y < y2 || (y === y2 && m <= m2)) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } }
  return out;
};

/** Share of an insertion's days that fall in each month. */
export function monthShares(start: string, end: string): Record<string, number> {
  const s = t(start), e = t(end);
  if (!(e >= s)) return { [start.slice(0, 7)]: 1 };
  const total = (e - s) / DAY + 1;
  const out: Record<string, number> = {};
  for (const m of monthsBetween(start, end)) {
    const a = Math.max(s, monthStart(m)), b = Math.min(e, monthEnd(m));
    if (b >= a) out[m] = ((b - a) / DAY + 1) / total;
  }
  return out;
}

const inRange = (month: string, f: FeeRule) => (!f.start || month >= f.start.slice(0, 7)) && (!f.end || month <= f.end.slice(0, 7));
const feeApplies = (f: FeeRule, media: string) => !f.media?.length || f.media.includes(media);
const round2 = (v: number) => Math.round(v * 100) / 100;

export function billingItems(client: Client, campaigns: Campaign[], lines: PlanLine[], records: Record<string, BillingRecord>): BillingItem[] {
  const fees = client.fees ?? [];
  const items: BillingItem[] = [];
  const camp = new Map(campaigns.map((c) => [c.id, c]));
  // per campaign × month: media by supplier, media by medium (for commissions), tech
  type Agg = { media: Map<string, number>; byMedium: Map<string, number>; tech: number };
  const agg = new Map<string, Agg>();
  const get = (cid: string, m: string) => { const k = `${cid}|${m}`; let a = agg.get(k); if (!a) { a = { media: new Map(), byMedium: new Map(), tech: 0 }; agg.set(k, a); } return a; };
  for (const l of lines) {
    if (!camp.has(l.campaignId)) continue;
    const net = l.values.net ?? 0;
    const tech = (l.values.techCost ?? 0) + (l.values.otherCost ?? 0);
    for (const [m, sh] of Object.entries(monthShares(l.start, l.end))) {
      const a = get(l.campaignId, m);
      const sup = l.supplier || l.platform || '—';
      a.media.set(sup, (a.media.get(sup) ?? 0) + net * sh);
      a.byMedium.set(l.media, (a.byMedium.get(l.media) ?? 0) + net * sh);
      a.tech += tech * sh;
    }
  }
  const push = (it: Omit<BillingItem, 'status' | 'record' | 'amount'> & { amount: number }) => {
    const amount = round2(it.amount);
    if (Math.abs(amount) < 0.005) return;
    const record = records[it.key];
    items.push({ ...it, amount, status: record?.status ?? 'Por faturar', record });
  };
  for (const [k, a] of agg) {
    const [cid, m] = k.split('|');
    const c = camp.get(cid)!;
    const cname = `${c.number} · ${c.name}`;
    for (const [sup, v] of a.media) push({ key: `media|${cid}|${m}|${sup}`, month: m, campaignId: cid, campaignName: cname, kind: 'media', label: `Media · ${sup}`, supplier: sup, amount: v });
    if (a.tech) push({ key: `tech|${cid}|${m}`, month: m, campaignId: cid, campaignName: cname, kind: 'tech', label: 'Custos técnicos e outros', amount: a.tech });
    for (const f of fees) {
      if (!inRange(m, f)) continue;
      if (f.kind === 'commission' && f.pct) {
        const base = [...a.byMedium].filter(([md]) => feeApplies(f, md)).reduce((s, [, v]) => s + v, 0);
        if (base) push({ key: `fee|${f.id}|${cid}|${m}`, month: m, campaignId: cid, campaignName: cname, kind: 'fee', label: `${f.label} (${f.pct}%)`, base: round2(base), amount: (base * f.pct) / 100 });
      }
      if (f.kind === 'techPct' && f.pct && a.tech) push({ key: `fee|${f.id}|${cid}|${m}`, month: m, campaignId: cid, campaignName: cname, kind: 'fee', label: `${f.label} (${f.pct}%)`, base: round2(a.tech), amount: (a.tech * f.pct) / 100 });
    }
  }
  // per-campaign fees, billed in the month the campaign starts
  for (const c of campaigns) {
    const m = c.start.slice(0, 7);
    for (const f of fees) {
      if (f.kind !== 'campaign' || !f.amount || !inRange(m, f)) continue;
      if (!lines.some((l) => l.campaignId === c.id && feeApplies(f, l.media))) continue;
      push({ key: `fee|${f.id}|${c.id}|${m}`, month: m, campaignId: c.id, campaignName: `${c.number} · ${c.name}`, kind: 'fee', label: f.label, amount: f.amount });
    }
  }
  // retainers: every month of validity (open-ended fees run to the end of the last campaign's year)
  const lastMonth = [...campaigns.map((c) => c.end), ...lines.map((l) => l.end)].sort().pop()?.slice(0, 4);
  const firstMonth = [...campaigns.map((c) => c.start), ...lines.map((l) => l.start)].sort()[0]?.slice(0, 7);
  for (const f of fees) {
    if (f.kind !== 'retainer' || !f.amount) continue;
    const from = f.start?.slice(0, 7) ?? firstMonth;
    const to = f.end?.slice(0, 7) ?? (lastMonth ? `${lastMonth}-12` : undefined);
    if (!from || !to) continue;
    for (const m of monthsBetween(from, to)) push({ key: `fee|${f.id}||${m}`, month: m, campaignId: '', campaignName: 'Cliente (sem campanha)', kind: 'fee', label: f.label, amount: f.amount });
  }
  return items.sort((a, b) => a.month.localeCompare(b.month) || a.campaignName.localeCompare(b.campaignName) || kindOrder(a.kind) - kindOrder(b.kind) || a.label.localeCompare(b.label));
}
const kindOrder = (k: BillingKind) => (k === 'media' ? 0 : k === 'tech' ? 1 : 2);

export function billingTotals(items: BillingItem[]) {
  const sum = (f: (i: BillingItem) => boolean) => round2(items.filter(f).reduce((a, i) => a + i.amount, 0));
  return {
    total: sum(() => true), media: sum((i) => i.kind === 'media'), tech: sum((i) => i.kind === 'tech'), fees: sum((i) => i.kind === 'fee'),
    toBill: sum((i) => i.status === 'Por faturar'), billed: sum((i) => i.status !== 'Por faturar'), paid: sum((i) => i.status === 'Pago'),
  };
}

/** Days elapsed of an insertion at `today` (0–1). */
export function elapsedShare(start: string, end: string, today: string) {
  const s = t(start), e = t(end) + DAY, n = t(today) + DAY;
  if (n <= s) return 0;
  if (n >= e) return 1;
  return (n - s) / (e - s);
}

export type Pacing = 'Não iniciada' | 'Sem dados' | 'Em linha' | 'Abaixo' | 'Acima' | 'Concluída';

/** Delivery vs. the plan pro rata to the time elapsed. */
export function pacing(l: PlanLine, today: string): { elapsed: number; execution?: number; expected: number; status: Pacing } {
  const elapsed = elapsedShare(l.start, l.end, today);
  const net = l.values.net ?? 0;
  const spend = l.actual?.spend;
  const execution = spend !== undefined && net ? spend / net : undefined;
  if (elapsed === 0 && !spend) return { elapsed, execution, expected: 0, status: 'Não iniciada' };
  if (execution === undefined) return { elapsed, execution, expected: elapsed, status: 'Sem dados' };
  if (elapsed >= 1 && execution >= 0.95) return { elapsed, execution, expected: 1, status: 'Concluída' };
  const ratio = elapsed ? execution / elapsed : 1;
  return { elapsed, execution, expected: elapsed, status: ratio < 0.9 ? 'Abaixo' : ratio > 1.1 ? 'Acima' : 'Em linha' };
}

export const today = () => new Date().toISOString().slice(0, 10);

/** Example fees for the demo clients. */
export function sampleFees(clientId: string): FeeRule[] {
  const f = (id: string, r: Omit<FeeRule, 'id'>): FeeRule => ({ id: `fee_${clientId}_${id}`, ...r });
  if (clientId === 'cli_vela') return [
    f('dig', { kind: 'commission', label: 'Comissão Digital', pct: 8, media: ['Digital'], start: '2026-01-01' }),
    f('off', { kind: 'commission', label: 'Comissão Offline', pct: 3, media: ['TV', 'Rádio', 'Imprensa', 'Exterior', 'Cinema'], start: '2026-01-01' }),
    f('tech', { kind: 'techPct', label: 'Fee de ad serving', pct: 10, start: '2026-01-01' }),
    f('ret', { kind: 'retainer', label: 'Fee de estratégia e research', amount: 4500, start: '2026-07-01', end: '2027-12-31' }),
  ];
  if (clientId === 'cli_nortiva') return [
    f('all', { kind: 'commission', label: 'Comissão de media', pct: 5, start: '2026-01-01' }),
    f('cmp', { kind: 'campaign', label: 'Fee de planeamento por campanha', amount: 3500, start: '2026-01-01' }),
  ];
  return [
    f('all', { kind: 'commission', label: 'Comissão de media', pct: 6, start: '2026-01-01' }),
    f('ret', { kind: 'retainer', label: 'Fee mensal de gestão', amount: 2000, start: '2027-01-01', end: '2027-12-31' }),
  ];
}

export const sampleClientFile: Record<string, Partial<Client>> = {
  cli_vela: { legalName: 'Grupo Vela Comunicações, S.A.', nif: '509123456', billingAddress: 'Av. da Liberdade 200, 1250-147 Lisboa', billingEmail: 'faturas@grupovela.pt', paymentDays: 60, poRequired: true, accountOwnerId: 'usr_marta', contractStart: '2026-01-01', contractEnd: '2027-12-31',
    contacts: [{ id: 'ct_vela1', name: 'Sofia Rocha', role: 'Diretora de Marketing', email: 'sofia.rocha@grupovela.pt' }, { id: 'ct_vela2', name: 'Tiago Lopes', role: 'Brand Manager Vela Mobile', email: 'tiago.lopes@grupovela.pt' }] },
  cli_nortiva: { legalName: 'Nortiva Seguros, S.A.', nif: '503987654', billingAddress: 'Rua do Ouro 88, 1100-062 Lisboa', billingEmail: 'contas.pagar@nortiva.pt', paymentDays: 45, poRequired: false, accountOwnerId: 'usr_marta', contractStart: '2026-01-01',
    contacts: [{ id: 'ct_nor1', name: 'Helena Matos', role: 'Head of Brand', email: 'helena.matos@nortiva.pt' }] },
  cli_fresko: { legalName: 'Fresko Alimentar, Lda.', nif: '514555777', billingAddress: 'Zona Industrial de Ovar, Lote 12, 3880-102 Ovar', billingEmail: 'financeiro@fresko.pt', paymentDays: 30, poRequired: true, accountOwnerId: 'usr_marta', contractStart: '2027-01-01',
    contacts: [{ id: 'ct_fre1', name: 'Rui Antunes', role: 'Diretor Comercial e Marketing', email: 'rui.antunes@fresko.pt' }] },
};

// ---------- demo data: delivered figures and invoice statuses ----------

const hash01 = (s: string) => { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10000) / 10000; };

/** Delivered figures for insertions that have started, close to the plan with some variation. */
export function seedActuals(lines: PlanLine[], day = today()): PlanLine[] {
  return lines.map((l) => {
    if (l.actual) return l;
    const el = elapsedShare(l.start, l.end, day);
    if (el <= 0) return l;
    const f = el * (0.82 + hash01(l.id) * 0.26);
    const v = l.values;
    const r = (x?: number) => (x === undefined ? undefined : Math.round(x * f * (0.92 + hash01(l.id + 'k') * 0.16)));
    return { ...l, actual: { spend: Math.round((v.net ?? 0) * f), impressions: r(v.impressions), clicks: r(v.clicks), views: r(v.views), leads: r(v.leads), conversions: r(v.conversions), grp: v.grp === undefined ? undefined : Math.round(v.grp * f * 10) / 10, insertions: r(v.insertions), updatedAt: day + 'T09:00:00Z', updatedBy: 'usr_ines' } };
  });
}

/** Months before the current one are invoiced; two months back and earlier are paid. */
export function seedBillingRecords(clients: Client[], campaigns: Campaign[], lines: PlanLine[], day = today()): Record<string, BillingRecord> {
  const out: Record<string, BillingRecord> = {};
  const cur = day.slice(0, 7);
  const prev = monthsBetween(`${Number(cur.slice(0, 4)) - 1}-01`, cur).slice(-2)[0];
  let n = 1;
  for (const c of clients) {
    const cs = campaigns.filter((x) => x.clientId === c.id);
    const ids = new Set(cs.map((x) => x.id));
    for (const it of billingItems(c, cs, lines.filter((l) => ids.has(l.campaignId)), {})) {
      if (it.month >= cur) continue;
      const inv = `FT ${it.month.slice(0, 4)}/${String(n++).padStart(4, '0')}`;
      out[it.key] = { status: it.month < prev ? 'Pago' : 'Faturado', invoice: inv, date: `${it.month}-28`, by: 'usr_ines' };
    }
  }
  return out;
}
