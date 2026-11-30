import type { BreakPlan, PlanLine } from './types';

/**
 * Break-level planning for TV and Radio, in the style of Yumi (Marktest).
 *
 * The catalogue below is ILLUSTRATIVE: ratings and rate-card prices are generated
 * deterministically per station, daypart and target so the planner can be demoed.
 * In production this module is replaced by an import of real audience data
 * (Yumi / MediaMonitor exports) and the stations' rate cards.
 */

export interface Target { id: string; label: string; universe: number /* thousands of individuals */ }
export const TARGETS: Target[] = [
  { id: 'A25-54', label: 'Adultos 25-54', universe: 4050 },
  { id: 'I4+', label: 'Indivíduos 4+', universe: 9650 },
  { id: 'A18-34', label: 'Adultos 18-34', universe: 2010 },
  { id: 'RC', label: 'Responsáveis de compras', universe: 3480 },
  { id: 'ABC1', label: 'Classe ABC1 25-54', universe: 1720 },
];

export interface Break {
  id: string;
  /** Break code, e.g. SIC-2140 */
  code: string;
  station: string;
  time: string;
  programme: string;
  daypart: string;
  prime: boolean;
  /** rating % in the reference target (I4+) on a weekday */
  baseRating: number;
  /** rate-card price for a 30s spot (€) */
  price30: number;
}

type Slot = Omit<Break, 'id' | 'code' | 'station'>;
const TV_SLOTS: Slot[] = [
  { time: '07:45', programme: 'Informação da manhã', daypart: 'Manhã', prime: false, baseRating: 1.1, price30: 850 },
  { time: '10:30', programme: 'Magazine da manhã', daypart: 'Manhã', prime: false, baseRating: 2.1, price30: 1500 },
  { time: '12:10', programme: 'Magazine da manhã (fim)', daypart: 'Manhã', prime: false, baseRating: 2.6, price30: 1900 },
  { time: '13:20', programme: 'Jornal da tarde', daypart: 'Tarde', prime: false, baseRating: 4.2, price30: 3300 },
  { time: '14:30', programme: 'Ficção da tarde', daypart: 'Tarde', prime: false, baseRating: 3.4, price30: 2600 },
  { time: '15:30', programme: 'Talk-show da tarde', daypart: 'Tarde', prime: false, baseRating: 3.0, price30: 2300 },
  { time: '18:45', programme: 'Concurso (access)', daypart: 'Access', prime: false, baseRating: 4.6, price30: 4300 },
  { time: '19:55', programme: 'Pré-jornal', daypart: 'Access', prime: false, baseRating: 5.6, price30: 6600 },
  { time: '20:40', programme: 'Jornal da noite', daypart: 'Prime-time', prime: true, baseRating: 7.6, price30: 11800 },
  { time: '21:15', programme: 'Jornal da noite (fim)', daypart: 'Prime-time', prime: true, baseRating: 8.1, price30: 12900 },
  { time: '21:40', programme: 'Ficção nacional', daypart: 'Prime-time', prime: true, baseRating: 8.4, price30: 14600 },
  { time: '22:20', programme: 'Ficção nacional (2.º break)', daypart: 'Prime-time', prime: true, baseRating: 7.4, price30: 12400 },
  { time: '22:50', programme: 'Entretenimento prime', daypart: 'Prime-time', prime: true, baseRating: 6.4, price30: 10600 },
  { time: '00:20', programme: 'Late night', daypart: 'Noite', prime: false, baseRating: 2.2, price30: 2500 },
];
const RADIO_SLOTS: Slot[] = [
  { time: '07:00', programme: 'Manhãs 07-08', daypart: 'Manhã', prime: true, baseRating: 1.5, price30: 420 },
  { time: '08:00', programme: 'Manhãs 08-09', daypart: 'Manhã', prime: true, baseRating: 1.9, price30: 480 },
  { time: '09:00', programme: 'Manhãs 09-10', daypart: 'Manhã', prime: true, baseRating: 1.4, price30: 400 },
  { time: '11:00', programme: 'Meio da manhã', daypart: 'Dia', prime: false, baseRating: 0.9, price30: 240 },
  { time: '13:00', programme: 'Almoço 13-14', daypart: 'Dia', prime: false, baseRating: 1.0, price30: 260 },
  { time: '15:00', programme: 'Tarde', daypart: 'Dia', prime: false, baseRating: 0.7, price30: 190 },
  { time: '17:00', programme: 'Drive-time 17-18', daypart: 'Drive-time', prime: true, baseRating: 1.2, price30: 360 },
  { time: '18:00', programme: 'Drive-time 18-19', daypart: 'Drive-time', prime: true, baseRating: 1.3, price30: 380 },
  { time: '19:00', programme: 'Drive-time 19-20', daypart: 'Drive-time', prime: false, baseRating: 0.9, price30: 280 },
  { time: '21:00', programme: 'Noite', daypart: 'Noite', prime: false, baseRating: 0.4, price30: 120 },
];

/** Station strength (audience) and price level, relative to a reference station. */
const STATION: Record<string, { aud: number; price: number }> = {
  SIC: { aud: 1.0, price: 1.0 }, TVI: { aud: 1.06, price: 1.04 }, RTP1: { aud: 0.86, price: 0.82 },
  'SIC Notícias': { aud: 0.17, price: 0.16 }, 'CNN Portugal': { aud: 0.15, price: 0.15 },
  RFM: { aud: 1.0, price: 1.0 }, 'Rádio Comercial': { aud: 1.12, price: 1.1 }, Renascença: { aud: 0.62, price: 0.6 },
  'Mega Hits': { aud: 0.45, price: 0.42 }, 'Antena 1': { aud: 0.5, price: 0.45 }, TSF: { aud: 0.35, price: 0.38 },
};

/** How each target over/under-indexes vs. Indivíduos 4+ in each daypart. */
const TARGET_INDEX: Record<string, Record<string, number>> = {
  'A25-54': { Manhã: 0.75, Tarde: 0.7, Access: 0.9, 'Prime-time': 1.0, Noite: 1.15, Dia: 1.05, 'Drive-time': 1.2 },
  'I4+': {},
  'A18-34': { Manhã: 0.45, Tarde: 0.45, Access: 0.6, 'Prime-time': 0.75, Noite: 1.2, Dia: 1.1, 'Drive-time': 1.15 },
  RC: { Manhã: 1.25, Tarde: 1.3, Access: 1.15, 'Prime-time': 1.05, Noite: 0.8, Dia: 1.1, 'Drive-time': 0.95 },
  ABC1: { Manhã: 0.6, Tarde: 0.55, Access: 0.8, 'Prime-time': 0.95, Noite: 1.25, Dia: 1.0, 'Drive-time': 1.3 },
};

/** Spot length from a format name such as "Spot 20s". */
export const durationFromFormat = (format: string) => { const m = /(\d+)\s*s\b/.exec(format); return m ? Number(m[1]) : undefined; };

export const isBreakMedia = (media: string) => media === 'TV' || media === 'Rádio';

export function breaksFor(station: string, media: string): Break[] {
  const st = STATION[station] ?? { aud: media === 'TV' ? 0.3 : 0.5, price: media === 'TV' ? 0.3 : 0.5 };
  const slots = media === 'Rádio' ? RADIO_SLOTS : TV_SLOTS;
  // ids are station + time, so a saved plan keeps pointing to the same break
  return slots.map((s) => ({ ...s, id: `${station}-${s.time}`, code: `${stationCode(station)}-${s.time.replace(':', '')}`, station, baseRating: s.baseRating * st.aud, price30: Math.round((s.price30 * st.price) / 10) * 10 }));
}

/** Rating % for a break, target and date (weekends lift prime-time and lower daytime). */
/** Structural (expected) rating of a break for a target and weekday — the basis of the simulated audience history. */
export function modelRating(b: Break, target: string, date: string) {
  const idx = TARGET_INDEX[target]?.[b.daypart] ?? 1;
  const dow = new Date(date + 'T00:00:00').getDay();
  const weekend = dow === 0 || dow === 6 ? (b.prime ? 1.06 : 0.88) : 1;
  return b.baseRating * idx * weekend;
}

/**
 * Rating % used for planning a break on a date: the average of the same weekday in the
 * last 3 weeks of (simulated) audiences, up to the reference date. See audience history below.
 */
export function ratingOf(b: Break, target: string, date: string) {
  return forecastRating(b, target, date).rat;
}

const DURATION_INDEX: [number, number][] = [[5, 0.4], [10, 0.6], [15, 0.75], [20, 0.85], [25, 0.93], [30, 1], [40, 1.3], [45, 1.45], [60, 1.85]];
/** Price index for spot length (30s = 1.00), interpolated between rate-card steps. */
export function durationIndex(sec = 30) {
  if (sec <= DURATION_INDEX[0][0]) return DURATION_INDEX[0][1];
  for (let i = 1; i < DURATION_INDEX.length; i++) {
    const [s1, v1] = DURATION_INDEX[i - 1]; const [s2, v2] = DURATION_INDEX[i];
    if (sec <= s2) return v1 + ((sec - s1) / (s2 - s1)) * (v2 - v1);
  }
  return (sec / 60) * 1.85;
}

/** Net reach from GRPs: diminishing-returns curve, saturating at a medium-specific maximum. */
export function reachFromGrp(grp: number, media: string) {
  const [max, k] = media === 'Rádio' ? [58, 95] : [88, 190];
  return grp > 0 ? max * (1 - Math.exp(-grp / k)) : 0;
}

export interface BreakTotals { spots: number; paidGrp: number; bonusGrp: number; grp: number; primeGrp: number; gross: number; reach: number; frequency: number; impacts: number }

export function breakTotals(line: Pick<PlanLine, 'platform' | 'media' | 'duration' | 'breakPlan'>): BreakTotals {
  const plan = line.breakPlan;
  const t: BreakTotals = { spots: 0, paidGrp: 0, bonusGrp: 0, grp: 0, primeGrp: 0, gross: 0, reach: 0, frequency: 0, impacts: 0 };
  if (!plan) return t;
  const cat = new Map(breaksFor(line.platform, line.media).map((b) => [b.id, b]));
  const di = durationIndex(line.duration ?? 30);
  const universe = TARGETS.find((x) => x.id === plan.target)?.universe ?? 0;
  for (const [key, n] of Object.entries(plan.spots)) {
    if (!n) continue;
    const [id, date, copyId] = key.split('|');
    const b = cat.get(id);
    if (!b) continue;
    const r = ratingOf(b, plan.target, date);
    // each spot is priced for its own copy length (falls back to the insertion's duration)
    const copy = plan.copies?.find((c) => c.id === copyId);
    t.spots += n; t.grp += r * n; if (b.prime) t.primeGrp += r * n;
    t.gross += b.price30 * (copy ? durationIndex(copy.duration) : di) * n;
  }
  // negotiated terms: bonus GRPs on top of the paid ones; surcharge on spots in preferred positions
  t.paidGrp = t.grp;
  t.bonusGrp = t.paidGrp * ((plan.bonusPct ?? 0) / 100);
  t.grp = t.paidGrp + t.bonusGrp;
  t.gross *= 1 + ((plan.prefPct ?? 0) / 100) * ((plan.prefSurcharge ?? 0) / 100);
  t.reach = reachFromGrp(t.grp, line.media);
  t.frequency = t.reach ? t.grp / t.reach : 0;
  t.impacts = (t.grp / 100) * universe; // thousands
  return t;
}

/**
 * Seed a break plan: spreads spots over the period, favouring the best-rated breaks,
 * until the net budget is reached. Used for example data and as a "suggest" action.
 */
export function suggestBreakPlan(line: Pick<PlanLine, 'platform' | 'media' | 'duration' | 'start' | 'end'>, target: string, netBudget: number, discountPct: number): BreakPlan {
  // a realistic mix: prime-time breaks first, then the most cost-efficient of the rest
  const all = breaksFor(line.platform, line.media);
  const eff = (b: Break) => b.baseRating / b.price30;
  const cat = [...all.filter((b) => b.prime).sort((a, b) => eff(b) - eff(a)), ...all.filter((b) => !b.prime).sort((a, b) => eff(b) - eff(a))];
  const di = durationIndex(line.duration ?? 30);
  const days: string[] = [];
  for (let d = new Date(line.start + 'T00:00:00'); d <= new Date(line.end + 'T00:00:00'); d.setDate(d.getDate() + 1)) {
    days.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  const spots: Record<string, number> = {};
  let net = 0;
  const top = cat.slice(0, Math.max(4, Math.ceil(cat.length * 0.6)));
  for (let round = 0; round < 6 && net < netBudget; round++) {
    for (let i = 0; i < days.length && net < netBudget; i++) {
      const b = top[(i + round) % top.length];
      const cost = b.price30 * di * (1 - discountPct / 100);
      if (net + cost > netBudget * 1.02) continue;
      const k = `${b.id}|${days[i]}`;
      spots[k] = (spots[k] ?? 0) + 1;
      net += cost;
    }
  }
  return { target, spots };
}

/**
 * Combined reach of several channels/stations. Audiences overlap, so the independent estimate
 * (1 − Π(1 − reach_i)) overstates it: when the total GRP is known, the result is capped by the
 * reach curve of that total GRP (never below the best single channel). Also an approximate
 * frequency distribution: among people reached, contacts follow 1 + Poisson(OTS − 1).
 */
export function combinedReach(reaches: number[], totalGrp?: number, media = 'TV') {
  const indep = 100 * (1 - reaches.reduce((a, r) => a * (1 - Math.min(99, r) / 100), 1));
  if (!totalGrp) return indep;
  return Math.max(0, ...reaches, Math.min(indep, reachFromGrp(totalGrp, media)));
}

export function frequencyDistribution(reach: number, grp: number, upTo = 6) {
  const f = reach ? grp / reach : 0;
  const lambda = Math.max(0, f - 1);
  const p = (k: number) => Math.exp(-lambda) * Math.pow(lambda, k) / [1, 1, 2, 6, 24, 120, 720, 5040][k];
  const out: { k: number; reach: number }[] = [];
  let cum = 0;
  for (let k = 1; k <= upTo; k++) {
    out.push({ k, reach: reach * (1 - cum) });
    cum += p(k - 1);
  }
  return out;
}

const STATION_CODES: Record<string, string> = { SIC: 'SIC', TVI: 'TVI', RTP1: 'RTP1', 'SIC Notícias': 'SICN', 'CNN Portugal': 'CNN', RFM: 'RFM', 'Rádio Comercial': 'COM', Renascença: 'RR', 'Mega Hits': 'MEGA', 'Antena 1': 'A1', TSF: 'TSF' };
export const stationCode = (s: string) => STATION_CODES[s] ?? s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]/g, '').slice(0, 5).toUpperCase();

export const TV_STATIONS = ['SIC', 'TVI', 'RTP1', 'SIC Notícias', 'CNN Portugal'];
export const RADIO_STATIONS = ['RFM', 'Rádio Comercial', 'Renascença', 'Mega Hits', 'Antena 1', 'TSF'];

/** People using TV / listening to radio (% of universe) per daypart: the base for share. */
const PUT: Record<string, number> = { Manhã: 14, Tarde: 22, Access: 31, 'Prime-time': 44, Noite: 24, Dia: 9, 'Drive-time': 11 };

export interface BreakMetrics {
  rat: number; // rating % in the target
  ratUniverse: number; // rating % in Indivíduos 4+
  share: number; // % of the target viewing/listening at that time
  aud000: number; // average audience, thousands (target)
  affinity: number; // target rating ÷ universe rating × 100
}

/** All audience metrics of one break, for a target and date. */
export function breakMetrics(b: Break, target: string, date: string): BreakMetrics {
  const rat = ratingOf(b, target, date);
  const ratUniverse = ratingOf(b, 'I4+', date);
  const universe = TARGETS.find((t) => t.id === target)?.universe ?? 0;
  const put = (PUT[b.daypart] ?? 20) * (TARGET_INDEX[target]?.[b.daypart] ?? 1);
  return { rat, ratUniverse, share: put ? (rat / put) * 100 : 0, aud000: (rat / 100) * universe, affinity: ratUniverse ? (rat / ratUniverse) * 100 : 0 };
}


// ---------------------------------------------------------------------------
// Simulated audience history ("últimas 3 semanas")
//
// Planning works with the audiences of the last 3 weeks up to the day the plan is made:
// for every channel, break and day, the minute the break actually aired and the rating %
// it achieved. This data is a deterministic FICTION (seeded per channel, break, day and
// target) that imitates real day-to-day variation, weekday/weekend patterns and one-off
// events. In production it is replaced by the MediaMonitor/Yumi export of those 21 days.
// ---------------------------------------------------------------------------

export const HISTORY_DAYS = 21;

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Reference date of the audience base: today (the day the plan is being made). */
export function referenceDate() { return isoDay(new Date()); }

/** The 21 days of history: from 3 weeks before the reference date up to the day before. */
export function historyWindow(ref = referenceDate()) {
  const out: string[] = [];
  const r = new Date(ref + 'T00:00:00');
  for (let i = HISTORY_DAYS; i >= 1; i--) { const d = new Date(r); d.setDate(r.getDate() - i); out.push(isoDay(d)); }
  return out;
}

function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}

/** One-off events that lift (or drop) audiences on a given day and station. */
function eventFactor(b: Break, date: string): { f: number; label?: string } {
  const dow = new Date(date + 'T00:00:00').getDay();
  const h = hash(`evt|${b.station}|${date}`);
  // a big football match on a weekend night lifts prime and late breaks of one generalist channel
  if ((dow === 0 || dow === 6) && h < 0.22 && (b.prime || b.daypart === 'Noite') && ['SIC', 'TVI', 'RTP1'].includes(b.station)) return { f: 1.35, label: 'Futebol em direto' };
  // a special news night (e.g. election debate) lifts the evening news
  if (h > 0.96 && /Jornal/.test(b.programme)) return { f: 1.25, label: 'Edição especial' };
  // programme replaced by a weaker one
  if (h > 0.9 && h <= 0.93) return { f: 0.8, label: 'Programação alterada' };
  return { f: 1 };
}

export interface AudienceObs {
  date: string;
  /** Actual air time of the break that day (hh:mm:ss). */
  airTime: string;
  rat: number;
  ratUniverse: number;
  share: number;
  aud000: number;
  event?: string;
}

const histCache = new Map<string, AudienceObs>();

/** Simulated measured audience of one break on one past day. */
export function observedAudience(b: Break, target: string, date: string): AudienceObs {
  const key = `${b.id}|${target}|${date}`;
  const hit = histCache.get(key);
  if (hit) return hit;
  const ev = eventFactor(b, date);
  const noise = (seed: string, spread: number) => 1 + (hash(seed) - 0.5) * 2 * spread;
  const dayNoise = noise(`day|${b.station}|${date}`, 0.07); // whole-channel good/bad day
  const brkNoise = noise(`brk|${b.id}|${date}`, 0.12); // this break that day
  const tgtNoise = noise(`tgt|${b.id}|${date}|${target}`, 0.05);
  const rat = Math.max(0.05, modelRating(b, target, date) * dayNoise * brkNoise * tgtNoise * ev.f);
  const ratUniverse = Math.max(0.05, modelRating(b, 'I4+', date) * dayNoise * brkNoise * ev.f);
  const universe = TARGETS.find((t) => t.id === target)?.universe ?? 0;
  const put = (PUT[b.daypart] ?? 20) * (TARGET_INDEX[target]?.[b.daypart] ?? 1) * (ev.f > 1 ? 1.08 : 1);
  // breaks rarely air at the scheduled minute: typically a few minutes late, sometimes early
  const [hh, mm] = b.time.split(':').map(Number);
  const shift = Math.round((hash(`air|${b.id}|${date}`) - 0.25) * 12);
  const secs = Math.floor(hash(`sec|${b.id}|${date}`) * 60);
  const total = (hh * 60 + mm + shift + 24 * 60) % (24 * 60);
  const airTime = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const obs: AudienceObs = { date, airTime, rat: Math.round(rat * 100) / 100, ratUniverse: Math.round(ratUniverse * 100) / 100, share: put ? (rat / put) * 100 : 0, aud000: (rat / 100) * universe, event: ev.label };
  histCache.set(key, obs);
  return obs;
}

/** The 21 observations of a break for a target. */
export function audienceHistory(b: Break, target: string, ref = referenceDate()) {
  return historyWindow(ref).map((d) => observedAudience(b, target, d));
}

const fcCache = new Map<string, { rat: number; n: number; basis: string }>();

/**
 * Forecast for a future date: average of the observations on the same weekday in the last
 * 3 weeks (3 values). The planner's ranking also offers WD / WE / per-day averages.
 */
export function forecastRating(b: Break, target: string, date: string, ref = referenceDate()) {
  const dow = new Date(date + 'T00:00:00').getDay();
  const key = `${b.id}|${target}|${dow}|${ref}`;
  const hit = fcCache.get(key);
  if (hit) return hit;
  const obs = audienceHistory(b, target, ref).filter((o) => new Date(o.date + 'T00:00:00').getDay() === dow);
  const rat = obs.length ? obs.reduce((a, o) => a + o.rat, 0) / obs.length : modelRating(b, target, date);
  const res = { rat: Math.round(rat * 100) / 100, n: obs.length, basis: obs.map((o) => o.date).join(', ') };
  fcCache.set(key, res);
  return res;
}
