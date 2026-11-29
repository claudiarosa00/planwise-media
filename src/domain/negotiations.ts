import type { Campaign, Negotiation, PlanLine } from './types';

/**
 * TV & Radio negotiations: annual terms per client × supplier × medium, and how far the
 * planned investment has consumed them. Planned figures come from the TV/Radio insertions
 * of the client's campaigns in that year.
 */

export const TV_SUPPLIERS = ['Impresa', 'Media Capital', 'RTP'];
export const RADIO_SUPPLIERS = ['Grupo Renascença', 'Media Capital', 'RTP', 'Global Media'];

export function seedNegotiations(clientIds: string[]): Negotiation[] {
  const out: Negotiation[] = [];
  const mk = (clientId: string, year: number, media: 'TV' | 'Rádio', supplier: string, base: number, commitment: number, extra: Partial<Negotiation> = {}): Negotiation => ({
    id: `neg_${clientId}_${year}_${media}_${supplier}`.replace(/\s+/g, ''), clientId, year, media, supplier,
    status: year >= 2027 ? 'Em negociação' : 'Fechado', baseDiscount: base,
    tiers: media === 'TV' ? [{ minGross: 1500000, extraDiscount: 1 }, { minGross: 2500000, extraDiscount: 2 }] : [{ minGross: 400000, extraDiscount: 1 }, { minGross: 700000, extraDiscount: 2 }],
    bonusPct: media === 'TV' ? 8 : 12, target: 'A25-54', commitment, positionSurchargePct: 15, notes: '', log: [],
    discountMatrix: structuredClone(MATRIX[`${media}|${supplier}`] ?? {}), ...extra,
  });
  const tvBands = (prime: number) => ({ Manhã: prime + 9, Tarde: prime + 7, Access: prime + 3, 'Prime-time': prime, Noite: prime + 8 });
  const radioBands = (drive: number) => ({ Manhã: drive, Dia: drive + 8, 'Drive-time': drive + 2, Noite: drive + 12 });
  const MATRIX: Record<string, Record<string, Record<string, number>>> = {
    'TV|Impresa': { SIC: tvBands(75), 'SIC Notícias': tvBands(80) },
    'TV|Media Capital': { TVI: tvBands(76), 'CNN Portugal': tvBands(80) },
    'TV|RTP': { RTP1: tvBands(71) },
    'Rádio|Grupo Renascença': { RFM: radioBands(48), Renascença: radioBands(50), 'Mega Hits': radioBands(52) },
    'Rádio|Media Capital': { 'Rádio Comercial': radioBands(50) },
  };
  for (const c of clientIds) {
    for (const year of [2026, 2027]) {
      out.push(mk(c, year, 'TV', 'Impresa', 78, 250000, { cppGuaranteed: 340, minSharePct: 35 }));
      out.push(mk(c, year, 'TV', 'Media Capital', 79, 250000, { cppGuaranteed: 320, minSharePct: 35 }));
      out.push(mk(c, year, 'TV', 'RTP', 74, 80000, { cppGuaranteed: 300 }));
      out.push(mk(c, year, 'Rádio', 'Grupo Renascença', 50, 120000, { cppGuaranteed: 140 }));
      out.push(mk(c, year, 'Rádio', 'Media Capital', 52, 60000, { cppGuaranteed: 135 }));
    }
  }
  const vela = out.find((n) => n.id === 'neg_cli_vela_2027_TV_Impresa');
  if (vela) {
    vela.notes = 'Proposta de 78% + escalões de 1% e 2% acima de 1,5 M€ e 2,5 M€ bruto. Contraproposta: 80% e bónus de 10%.';
    vela.log = [
      { at: '2026-10-14T10:00:00Z', text: 'Pedido de proposta enviado à Impresa para 2027.' },
      { at: '2026-10-28T15:30:00Z', text: 'Proposta recebida: 78% de desconto base, bónus 8%, CPP garantido 340 € A25-54.' },
      { at: '2026-11-12T11:00:00Z', text: 'Contraproposta enviada: 80% e bónus 10% com compromisso de 250 mil € líquidos.' },
    ];
  }
  return out;
}

export function findNegotiation(all: Negotiation[], clientId: string, year: number, media: string, supplier: string) {
  return all.find((n) => n.clientId === clientId && n.year === year && n.media === media && n.supplier === supplier);
}

export interface NegotiationUsage {
  lines: PlanLine[];
  gross: number;
  net: number;
  grp: number;
  cpp?: number;
  mediaNet: number; // client's total net in that medium and year
  share: number; // supplier share of mediaNet
  consumption: number; // net / commitment
  effectiveDiscount: number;
  tierReached?: { minGross: number; extraDiscount: number };
}

const yearOf = (l: PlanLine) => Number(l.start.slice(0, 4));

export function negotiationUsage(n: Negotiation, campaigns: Campaign[], lines: PlanLine[]): NegotiationUsage {
  const ids = new Set(campaigns.filter((c) => c.clientId === n.clientId).map((c) => c.id));
  const media = lines.filter((l) => ids.has(l.campaignId) && l.media === n.media && yearOf(l) === n.year);
  const mine = media.filter((l) => l.supplier === n.supplier);
  const sum = (ls: PlanLine[], k: 'gross' | 'net' | 'grp') => ls.reduce((a, l) => a + (l.values[k] ?? 0), 0);
  const gross = sum(mine, 'gross');
  const net = sum(mine, 'net');
  const grp = sum(mine, 'grp');
  // CPP only over insertions that carry GRPs (planned by breaks or by CPP)
  const withGrp = mine.filter((l) => (l.values.grp ?? 0) > 0);
  const netWithGrp = sum(withGrp, 'net');
  const mediaNet = sum(media, 'net');
  const tierReached = [...n.tiers].sort((a, b) => b.minGross - a.minGross).find((t) => gross >= t.minGross);
  return {
    lines: mine, gross, net, grp, cpp: grp ? netWithGrp / grp : undefined, mediaNet, share: mediaNet ? net / mediaNet : 0,
    consumption: n.commitment ? net / n.commitment : 0, effectiveDiscount: n.baseDiscount + (tierReached?.extraDiscount ?? 0), tierReached,
  };
}

/** Terms to apply when planning a new break plan for this supplier. */
export function effectiveTerms(n: Negotiation | undefined, usage: NegotiationUsage | undefined) {
  if (!n) return undefined;
  return { discount: usage?.effectiveDiscount ?? n.baseDiscount, tierExtra: usage?.tierReached?.extraDiscount ?? 0, bonusPct: n.bonusPct, surcharge: n.positionSurchargePct, cppGuaranteed: n.cppGuaranteed, status: n.status };
}

/** Discount for one spot: channel × daypart value from the agreement (or the base), plus the volume tier reached. */
export function spotDiscount(n: Negotiation | undefined, station: string, daypart: string, tierExtra = 0, fallback = 0) {
  if (!n) return fallback;
  const v = n.discountMatrix?.[station]?.[daypart];
  return (v ?? n.baseDiscount) + tierExtra;
}
