import type { PlanLine } from './types';
import { breaksFor, breakTotals, combinedReach, durationIndex, frequencyDistribution, ratingOf, TARGETS, type Break } from './audiences';

/**
 * Evaluation of a TV or radio plan (sumário): target and its universe, reach and the number of
 * people of the target we expect to reach, GRP, OTS, frequency, costs — in total and per station.
 */

export interface StationEval { station: string; supplier: string; spots: number; grp: number; reach: number; contacted: number; ots: number; primePct: number; gross: number; net: number; cpp?: number }

export interface BroadcastEval {
  targetId: string;
  targetLabel: string;
  /** People in the target universe (individuals, not thousands). */
  universe: number;
  /** Combined reach 1+ (% of the target). */
  reach: number;
  reach3: number;
  /** People of the target expected to be reached at least once. */
  contacted: number;
  contacted3: number;
  grp: number;
  bonusGrp: number;
  spots: number;
  ots: number;
  primePct: number;
  gross: number;
  net: number;
  discountPct: number;
  cpp?: number;
  /** Cost per thousand people of the target reached. */
  costPerThousandReached?: number;
  stations: StationEval[];
}

export function broadcastEval(lines: PlanLine[]): BroadcastEval {
  const targetId = lines.find((l) => l.breakPlan)?.breakPlan?.target ?? 'A25-54';
  const tgt = TARGETS.find((t) => t.id === targetId) ?? TARGETS[0];
  const universe = tgt.universe * 1000;
  const per = lines.map((l) => ({ l, t: breakTotals(l) }));
  const grp = lines.reduce((a, l) => a + (l.values.grp ?? 0), 0);
  const bonusGrp = per.reduce((a, x) => a + x.t.bonusGrp, 0);
  const prime = per.reduce((a, x) => a + x.t.primeGrp, 0);
  const spots = lines.reduce((a, l) => a + (l.values.insertions ?? 0), 0);
  const gross = lines.reduce((a, l) => a + (l.values.gross ?? 0), 0);
  const net = lines.reduce((a, l) => a + (l.values.net ?? 0), 0);
  const media = lines[0]?.media ?? 'TV';
  const reach = combinedReach(lines.map((l) => l.values.reachPct ?? 0), grp, media);
  const dist = frequencyDistribution(reach, grp);
  const reach3 = dist[2]?.reach ?? 0;
  const stations = [...new Set(lines.map((l) => l.platform))].map((st): StationEval => {
    const ls = lines.filter((l) => l.platform === st);
    const g = ls.reduce((a, l) => a + (l.values.grp ?? 0), 0);
    const r = combinedReach(ls.map((l) => l.values.reachPct ?? 0), g, media);
    const pr = ls.reduce((a, l) => a + breakTotals(l).primeGrp, 0);
    const n = ls.reduce((a, l) => a + (l.values.net ?? 0), 0);
    return { station: st, supplier: ls[0].supplier, spots: ls.reduce((a, l) => a + (l.values.insertions ?? 0), 0), grp: g, reach: r, contacted: Math.round((r / 100) * universe), ots: r ? g / r : 0, primePct: g ? (pr / g) * 100 : 0, gross: ls.reduce((a, l) => a + (l.values.gross ?? 0), 0), net: n, cpp: g ? n / g : undefined };
  });
  const contacted = Math.round((reach / 100) * universe);
  return {
    targetId, targetLabel: tgt.label, universe, reach, reach3, contacted, contacted3: Math.round((reach3 / 100) * universe), grp, bonusGrp, spots, ots: reach ? grp / reach : 0,
    primePct: grp ? (prime / grp) * 100 : 0, gross, net, discountPct: gross ? (1 - net / gross) * 100 : 0, cpp: grp ? net / grp : undefined,
    costPerThousandReached: contacted ? (net / contacted) * 1000 : undefined, stations,
  };
}

export interface BreakRow { station: string; supplier: string; b: Break; copy: string; duration: number; spots: number; grp: number; gross: number; net: number; perDay: Record<string, number> }

/** The plan by break: one row per station × break × spot, with the number of spots per day. */
export function breakRows(lines: PlanLine[]): { rows: BreakRow[]; days: string[] } {
  const rows = new Map<string, BreakRow>();
  const days = new Set<string>();
  for (const l of lines) {
    const plan = l.breakPlan;
    if (!plan) continue;
    const cat = new Map(breaksFor(l.platform, l.media).map((b) => [b.id, b]));
    const disc = (l.values.discountPct ?? 0) / 100;
    for (const [key, n] of Object.entries(plan.spots)) {
      if (!n) continue;
      const [id, date, copyId] = key.split('|');
      const b = cat.get(id);
      if (!b) continue;
      const copy = plan.copies?.find((c) => c.id === copyId);
      const dur = copy?.duration ?? l.duration ?? 30;
      const k = `${l.platform}|${id}|${copy?.id ?? ''}`;
      const row = rows.get(k) ?? { station: l.platform, supplier: l.supplier, b, copy: copy?.name ?? l.format, duration: dur, spots: 0, grp: 0, gross: 0, net: 0, perDay: {} };
      const price = b.price30 * durationIndex(dur);
      row.spots += n;
      row.grp += ratingOf(b, plan.target, date) * n;
      row.gross += price * n;
      row.net += price * n * (1 - disc);
      row.perDay[date] = (row.perDay[date] ?? 0) + n;
      rows.set(k, row);
      days.add(date);
    }
  }
  // continuous calendar from the first to the last day with spots
  const sorted = [...days].sort();
  const all: string[] = [];
  if (sorted.length) for (let d = new Date(sorted[0] + 'T00:00:00Z'); d.toISOString().slice(0, 10) <= sorted[sorted.length - 1]; d = new Date(d.getTime() + 86400000)) all.push(d.toISOString().slice(0, 10));
  return { rows: [...rows.values()].sort((a, b) => a.station.localeCompare(b.station) || a.b.time.localeCompare(b.b.time) || a.copy.localeCompare(b.copy)), days: all };
}
