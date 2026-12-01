import type { Campaign, Client, PlanLine, PurchaseOrder } from './types';

/**
 * Ordens de publicidade (OP / insertion orders): the document the agency sends to each publisher
 * to buy the campaign. One OP covers one supplier of one campaign; it can hold one format or every
 * format bought from that supplier. Re-issuing an OP keeps its number and raises the version.
 */
export type OrderStatus = 'Emitida' | 'Enviada' | 'Confirmada' | 'Anulada';
export const ORDER_STATUSES: OrderStatus[] = ['Emitida', 'Enviada', 'Confirmada', 'Anulada'];

export interface InsertionOrder {
  id: string;
  /** OP-{CLIENTE}-{ANO}-{NNNN} */
  ref: string;
  version: number;
  clientId: string;
  campaignId: string;
  supplier: string;
  media: string;
  lineIds: string[];
  /** Net value at the time of issue (to show changes since). */
  net: number;
  /** Fingerprint of the lines at the time of issue: a change after issue asks for a new version. */
  stamp: string;
  status: OrderStatus;
  poId?: string;
  issuedAt: string;
  issuedBy: string;
  history: { at: string; by: string; text: string }[];
}

/** How bulk exports split the lines into documents. */
export type OrderGrouping = 'supplier' | 'line';

export const lineStamp = (ls: PlanLine[]) => ls.map((l) => [l.id, l.platform, l.format, l.start, l.end, l.duration ?? '', l.placement ?? '', Math.round(l.values.net ?? 0), Math.round(l.values.gross ?? 0), l.values.insertions ?? '', Math.round(l.values.impressions ?? 0), JSON.stringify(l.breakPlan ?? {})].join('~')).join('|');

export function nextOrderRef(client: Client, orders: InsertionOrder[], year: number) {
  const prefix = `OP-${client.code}-${year}-`;
  const n = orders.filter((o) => o.ref.startsWith(prefix)).reduce((m, o) => Math.max(m, Number(o.ref.slice(prefix.length)) || 0), 0);
  return `${prefix}${String(n + 1).padStart(4, '0')}`;
}

/** Splits the chosen lines into the OPs to issue. */
export function orderGroups(lines: PlanLine[], grouping: OrderGrouping): PlanLine[][] {
  if (grouping === 'line') return lines.map((l) => [l]);
  const m = new Map<string, PlanLine[]>();
  for (const l of lines) { const k = `${l.media}|${l.supplier}`; m.set(k, [...(m.get(k) ?? []), l]); }
  return [...m.values()];
}

/** The OP that currently covers a line (latest, not cancelled). */
export function orderOfLine(orders: InsertionOrder[], lineId: string) {
  return orders.filter((o) => o.status !== 'Anulada' && o.lineIds.includes(lineId)).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt))[0];
}

/** Issued, but the plan changed afterwards. */
export function orderOutdated(o: InsertionOrder, lines: PlanLine[]) {
  const ls = o.lineIds.map((id) => lines.find((l) => l.id === id)).filter(Boolean) as PlanLine[];
  return ls.length !== o.lineIds.length || lineStamp(ls) !== o.stamp;
}

/** Finds the existing OP for exactly the same supplier and set of lines, to re-issue it as a new version. */
export function sameOrder(orders: InsertionOrder[], campaignId: string, ls: PlanLine[]) {
  const ids = ls.map((l) => l.id).sort().join(',');
  return orders.find((o) => o.campaignId === campaignId && o.status !== 'Anulada' && o.supplier === ls[0].supplier && [...o.lineIds].sort().join(',') === ids);
}

/** A client PO that matches the campaign and medium, to quote on the OP. */
export function poFor(pos: PurchaseOrder[], campaign: Campaign, media: string) {
  return pos.find((p) => p.clientId === campaign.clientId && p.campaignId === campaign.id && (p.media.length === 0 || p.media.includes(media)) && p.status !== 'Anulada')
    ?? pos.find((p) => p.clientId === campaign.clientId && !p.campaignId && (p.media.length === 0 || p.media.includes(media)) && p.status === 'Recebida');
}

/** Plain ASCII names: publishers' mail systems and some browsers drop accented file names. */
const ascii = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');

export const orderFileName = (o: InsertionOrder, campaign: Campaign) =>
  `${o.ref}${o.version > 1 ? `_v${o.version}` : ''}_${ascii(campaign.code)}_${ascii(o.supplier)}.xlsx`;

/** Sub-folders for every document of a campaign. */
export const campaignFolder = (client: { name: string } | undefined, campaign: Campaign, kind: string) =>
  [client?.name ?? campaign.client, `${campaign.number} ${campaign.name}`, kind];
