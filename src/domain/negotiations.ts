import type { Campaign, Negotiation, PlanLine } from './types';

/**
 * TV & Radio negotiations: annual terms per client × channel (TV) or station (radio), and how far
 * the planned investment has consumed them. Planned figures come from the TV/Radio insertions
 * of the client's campaigns in that year on that channel/station.
 */

export const TV_SUPPLIERS = ['Impresa', 'Media Capital', 'RTP'];
export const RADIO_SUPPLIERS = ['Grupo Renascença', 'Media Capital', 'RTP', 'Global Media'];

/** Group that sells each channel/station. */
export const STATION_GROUP: Record<string, string> = {
  SIC: 'Impresa', 'SIC Notícias': 'Impresa', TVI: 'Media Capital', 'CNN Portugal': 'Media Capital', RTP1: 'RTP',
  RFM: 'Grupo Renascença', Renascença: 'Grupo Renascença', 'Mega Hits': 'Grupo Renascença', 'Rádio Comercial': 'Media Capital', 'Antena 1': 'RTP', TSF: 'Global Media',
};
export const groupOf = (station: string, platforms?: Record<string, string[]>) =>
  (platforms && Object.entries(platforms).find(([, ps]) => ps.includes(station))?.[0]) || STATION_GROUP[station] || '';

export const TV_BANDS = ['Manhã', 'Tarde', 'Access', 'Prime-time', 'Noite'];
export const RADIO_BANDS = ['Manhã', 'Dia', 'Drive-time', 'Noite'];

export function seedNegotiations(clientIds: string[]): Negotiation[] {
  const out: Negotiation[] = [];
  const tvBands = (prime: number) => ({ Manhã: prime + 9, Tarde: prime + 7, Access: prime + 3, 'Prime-time': prime, Noite: prime + 8 });
  const radioBands = (drive: number) => ({ Manhã: drive, Dia: drive + 8, 'Drive-time': drive + 2, Noite: drive + 12 });
  const mk = (clientId: string, year: number, media: 'TV' | 'Rádio', station: string, base: number, bands: Record<string, number>, commitment: number, extra: Partial<Negotiation> = {}): Negotiation => ({
    id: `neg_${clientId}_${year}_${media}_${station}`.replace(/\s+/g, ''), clientId, year, media, station, supplier: groupOf(station),
    status: year >= 2027 ? 'Em negociação' : 'Fechado', baseDiscount: base,
    tiers: media === 'TV' ? [{ minGross: 1000000, extraDiscount: 1 }, { minGross: 1800000, extraDiscount: 2 }] : [{ minGross: 250000, extraDiscount: 1 }, { minGross: 450000, extraDiscount: 2 }],
    bonusPct: media === 'TV' ? 8 : 12, target: 'A25-54', commitment, positionSurchargePct: 15, notes: '', log: [],
    discountMatrix: { [station]: bands }, ...extra,
  });
  for (const c of clientIds) {
    for (const year of [2026, 2027]) {
      out.push(mk(c, year, 'TV', 'SIC', 78, tvBands(75), 180000, { cppGuaranteed: 340, minSharePct: 30 }));
      out.push(mk(c, year, 'TV', 'SIC Notícias', 80, tvBands(80), 40000, { cppGuaranteed: 380 }));
      out.push(mk(c, year, 'TV', 'TVI', 79, tvBands(76), 190000, { cppGuaranteed: 320, minSharePct: 30 }));
      out.push(mk(c, year, 'TV', 'CNN Portugal', 80, tvBands(80), 40000, { cppGuaranteed: 370 }));
      out.push(mk(c, year, 'TV', 'RTP1', 74, tvBands(71), 80000, { cppGuaranteed: 300 }));
      out.push(mk(c, year, 'Rádio', 'RFM', 50, radioBands(48), 60000, { cppGuaranteed: 140 }));
      out.push(mk(c, year, 'Rádio', 'Renascença', 50, radioBands(50), 35000, { cppGuaranteed: 145 }));
      out.push(mk(c, year, 'Rádio', 'Mega Hits', 52, radioBands(52), 25000, { cppGuaranteed: 150 }));
      out.push(mk(c, year, 'Rádio', 'Rádio Comercial', 52, radioBands(50), 60000, { cppGuaranteed: 135 }));
    }
  }
  const vela = out.find((n) => n.id === 'neg_cli_vela_2027_TV_SIC');
  if (vela) {
    vela.notes = 'Proposta de 78% + escalões de 1% e 2% acima de 1 M€ e 1,8 M€ bruto. Contraproposta: 80% e bónus de 10%.';
    vela.log = [
      { at: '2026-10-14T10:00:00Z', text: 'Pedido de proposta enviado à SIC para 2027.' },
      { at: '2026-10-28T15:30:00Z', text: 'Proposta recebida: 78% de desconto base, bónus 8%, CPP garantido 340 € A25-54.' },
      { at: '2026-11-12T11:00:00Z', text: 'Contraproposta enviada: 80% e bónus 10% com compromisso de 180 mil € líquidos.' },
    ];
  }
  return out;
}

/**
 * Agreements saved before negotiations were per channel/station were per group (supplier):
 * split each into one agreement per channel/station of that group, sharing the commitment.
 */
export function migrateNegotiations(list: Negotiation[], platforms?: Record<string, string[]>, stationsOf?: (media: 'TV' | 'Rádio') => string[]): Negotiation[] {
  return list.flatMap((n) => {
    if (n.station) return [n];
    const own = Object.keys(n.discountMatrix ?? {});
    const fromGroup = (stationsOf?.(n.media) ?? []).filter((st) => groupOf(st, platforms) === n.supplier);
    const stations = own.length ? own : fromGroup;
    if (!stations.length) return [{ ...n, station: n.supplier }];
    return stations.map((st) => ({
      ...structuredClone(n), id: `${n.id}_${st}`.replace(/\s+/g, ''), station: st,
      commitment: Math.round(n.commitment / stations.length),
      discountMatrix: n.discountMatrix?.[st] ? { [st]: { ...n.discountMatrix[st] } } : {},
    }));
  });
}

export function findNegotiation(all: Negotiation[], clientId: string, year: number, media: string, station: string) {
  return all.find((n) => n.clientId === clientId && n.year === year && n.media === media && n.station === station);
}

/** Lowest–highest discount by daypart of an agreement (or its base), as text. */
export function discountRange(n: Negotiation, extra = 0) {
  const vals = Object.values(n.discountMatrix?.[n.station] ?? {});
  if (!vals.length) return `${n.baseDiscount + extra}%`;
  const lo = Math.min(...vals) + extra, hi = Math.max(...vals) + extra;
  return lo === hi ? `${lo}%` : `${lo}–${hi}%`;
}

export interface NegotiationUsage {
  lines: PlanLine[];
  gross: number;
  net: number;
  grp: number;
  cpp?: number;
  mediaNet: number; // client's total net in that medium and year
  share: number; // channel/station share of mediaNet
  consumption: number; // net / commitment
  effectiveDiscount: number;
  tierReached?: { minGross: number; extraDiscount: number };
}

const yearOf = (l: PlanLine) => Number(l.start.slice(0, 4));

export function negotiationUsage(n: Negotiation, campaigns: Campaign[], lines: PlanLine[]): NegotiationUsage {
  const ids = new Set(campaigns.filter((c) => c.clientId === n.clientId).map((c) => c.id));
  const media = lines.filter((l) => ids.has(l.campaignId) && l.media === n.media && yearOf(l) === n.year);
  const mine = media.filter((l) => l.platform === n.station);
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

/** Terms to apply when planning a new break plan on this channel/station. */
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
