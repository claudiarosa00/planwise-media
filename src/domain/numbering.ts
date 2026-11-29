import type { Campaign, Client } from './types';

export const CLIENT_NUMBER_START = 101;
export const CAMPAIGN_NUMBER_START = 24001;

export const nextNumber = (items: { number?: number }[], start: number) =>
  Math.max(start - 1, ...items.map((i) => i.number ?? 0)) + 1;

export const fmtCampaignNumber = (n?: number) => (n ? `#${n}` : '');

/**
 * Give every client and campaign a number. Campaigns without one are numbered in order
 * of start date, so numbers read chronologically. Used for generated data and for
 * data saved before numbers existed.
 */
export function ensureNumbers<T extends { clients: Client[]; campaigns: Campaign[] }>(s: T): T {
  let cn = nextNumber(s.clients, CLIENT_NUMBER_START);
  const clients = s.clients.map((c) => (c.number ? c : { ...c, number: cn++ }));
  let pn = nextNumber(s.campaigns, CAMPAIGN_NUMBER_START);
  const missing = s.campaigns.filter((c) => !c.number).sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  const assigned = new Map(missing.map((c) => [c.id, pn++]));
  const campaigns = s.campaigns.map((c) => (c.number ? c : { ...c, number: assigned.get(c.id)! }));
  return { ...s, clients, campaigns };
}
