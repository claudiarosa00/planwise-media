import { Fragment, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Eraser, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { useStore } from '../store/store';
import {
  audienceHistory, breakMetrics, breaksFor, combinedReach, durationIndex, frequencyDistribution, historyWindow, RADIO_STATIONS, reachFromGrp, referenceDate, suggestBreakPlan, TARGETS, TV_STATIONS,
  type Break,
} from '../domain/audiences';
import { negotiationUsage, spotDiscount } from '../domain/negotiations';
import { profileOf } from '../domain/media';
import { uid } from '../domain/sampleData';
import { eur } from '../ui/format';
import type { BroadcastPlanMeta, Campaign, Negotiation, SpotCopy } from '../domain/types';

const WD = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const WD_LONG = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const n1 = (v: number, d = 1) => (Number.isFinite(v) ? v.toFixed(d).replace('.', ',') : '—');
const CH_COLORS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s7)', 'var(--s5)'];

type Step = 'setup' | 'ranking' | 'calendar' | 'summary';
type View = 'costs' | 'list';
const WD_ORDER = [1, 2, 3, 4, 5, 6, 0];
const WD_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const same = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));

interface Row { b: Break; date: string; copy: SpotCopy; n: number; rat: number; ratU: number; share: number; aud: number; aff: number; price: number; gross: number; net: number; disc: number }
interface RankRow { b: Break; rat: number; ratU: number; share: number; aud: number; aff: number; price: number; disc: number; netPrice: number; cpr: number; cpm: number; grpPer1k: number; index: number; planned: number }

/**
 * TV / Radio planning in three steps:
 *  1. Setup: plan name, target, channels, the negotiation used per supplier, the campaign's spots (name + length), period.
 *  2. Ranking: every break of the chosen channels with Rat%, Shr%, 000, affinity, net price, CPR, CPM and an
 *     efficiency index, plus a Rat% × CPR map, to decide where to place insertions.
 *  3. Insertions: channel › break × day grid, spot list and channel summary.
 * On "Aplicar", each channel becomes one insertion of the campaign with its break plan.
 */
export default function BroadcastPlanner({ campaign, media, onClose }: { campaign: Campaign; media: 'TV' | 'Rádio'; onClose: () => void }) {
  const allLines = useStore((s) => s.lines);
  const allCampaigns = useStore((s) => s.campaigns);
  const negotiations = useStore((s) => s.negotiations);
  const tx = useStore((s) => s.settings.taxonomy);
  const applyPlan = useStore((s) => s.applyBroadcastPlan);
  const notify = useStore((s) => s.notify);
  const existing = allLines.filter((l) => l.campaignId === campaign.id && l.media === media);
  const allStations = media === 'TV' ? TV_STATIONS : RADIO_STATIONS;
  const supplierOf = (st: string) => Object.entries(tx.platforms).find(([, ps]) => ps.includes(st))?.[0] ?? '';
  const saved = campaign.broadcast?.[media];
  const clientNegs = negotiations.filter((n) => n.clientId === campaign.clientId && n.media === media);

  // ---------- setup state ----------
  const defaultCopies = (): SpotCopy[] => {
    const fromLines = [...new Set(existing.flatMap((l) => l.breakPlan?.copies ?? []).map((c) => JSON.stringify(c)))].map((c) => JSON.parse(c) as SpotCopy);
    if (fromLines.length) return fromLines;
    const d = existing.find((l) => l.duration)?.duration ?? (media === 'TV' ? 30 : 20);
    return [{ id: 'c1', name: existing.find((l) => l.creatives[0])?.creatives[0] ?? `Spot ${d}s`, duration: d }];
  };
  const [name, setName] = useState(saved?.name ?? `${campaign.name} · ${media}`);
  const [target, setTarget] = useState(saved?.target ?? existing.find((l) => l.breakPlan)?.breakPlan?.target ?? 'A25-54');
  const [stations, setStations] = useState<string[]>(() => {
    if (saved?.stations.length) return saved.stations;
    const used = [...new Set(existing.map((l) => l.platform))].filter((p) => allStations.includes(p));
    return used.length ? used : allStations.slice(0, 3);
  });
  const [copies, setCopies] = useState<SpotCopy[]>(saved?.copies ?? defaultCopies());
  const [start, setStart] = useState(saved?.start ?? (existing.length ? existing.map((l) => l.start).sort()[0] : campaign.start));
  const [end, setEnd] = useState(saved?.end ?? (existing.length ? existing.map((l) => l.end).sort().slice(-1)[0] : campaign.end));
  const suppliers = [...new Set(stations.map(supplierOf))];
  const [negIds, setNegIds] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = { ...(saved?.negotiationIds ?? {}) };
    for (const sup of new Set(allStations.map(supplierOf))) {
      if (out[sup]) continue;
      const year = Number((saved?.start ?? campaign.start).slice(0, 4));
      const n = clientNegs.find((x) => x.supplier === sup && x.year === year) ?? clientNegs.find((x) => x.supplier === sup);
      if (n) out[sup] = n.id;
    }
    return out;
  });
  const [step, setStep] = useState<Step>(saved ? 'ranking' : 'setup');

  // ---------- plan state ----------
  const [spots, setSpots] = useState<Record<string, number>>(() => {
    const merged: Record<string, number> = {};
    const first = copies[0]?.id ?? 'c1';
    for (const l of existing) for (const [k, n] of Object.entries(l.breakPlan?.spots ?? {})) {
      const key = k.split('|').length === 2 ? `${k}|${first}` : k;
      merged[key] = (merged[key] ?? 0) + n;
    }
    return merged;
  });
  const [activeCopy, setActiveCopy] = useState(copies[0]?.id ?? 'c1');
  const [view, setView] = useState<View>('costs');
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [budget, setBudget] = useState(Math.round(existing.reduce((a, l) => a + (l.values.net ?? 0), 0)) || 50000);
  // ranking state
  // days of the week used by the ranking and by 'Inserir' (0 = Sunday)
  const [wdays, setWdays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [showAll, setShowAll] = useState(false);
  const [rankSort, setRankSort] = useState<{ k: keyof RankRow; dir: 1 | -1 }>({ k: 'index', dir: -1 });
  const [rankChannel, setRankChannel] = useState('Todos');
  const [rankDaypart, setRankDaypart] = useState('Todos');
  const [minAff, setMinAff] = useState(0);
  const [rankView, setRankView] = useState<'ranking' | 'history'>('ranking');
  // shortlist of breaks chosen in the ranking; the calendar shows these rows
  const [selected, setSelected] = useState<string[]>(() => saved?.shortlist ?? [...new Set(existing.flatMap((l) => Object.keys(l.breakPlan?.spots ?? {}).map((k) => k.split('|')[0])))]);
  const [perDay, setPerDay] = useState(1);

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);

  const days = useMemo(() => {
    const out: string[] = [];
    for (let d = new Date(start + 'T00:00:00'); d <= new Date(end + 'T00:00:00') && out.length < 200; d.setDate(d.getDate() + 1)) out.push(isoOf(d));
    return out;
  }, [start, end]);
  const catalogue = useMemo(() => Object.fromEntries(allStations.map((st) => [st, breaksFor(st, media)])), [media]); // eslint-disable-line react-hooks/exhaustive-deps
  const universe = TARGETS.find((t) => t.id === target)!.universe;
  const copyOf = (id: string) => copies.find((c) => c.id === id) ?? copies[0];
  const active = copyOf(activeCopy);

  // negotiated terms per channel, from the negotiation chosen for its supplier
  const terms = useMemo(() => Object.fromEntries(allStations.map((st) => {
    const neg: Negotiation | undefined = negotiations.find((n) => n.id === negIds[supplierOf(st)]);
    const usage = neg ? negotiationUsage(neg, allCampaigns, allLines) : undefined;
    const fallback = existing.find((l) => l.platform === st)?.values.discountPct ?? profileOf(media).values.discountPct ?? 0;
    return [st, { neg, tierExtra: usage?.tierReached?.extraDiscount ?? 0, base: neg?.baseDiscount ?? fallback, bonus: neg?.bonusPct ?? 0, cprG: neg?.cppGuaranteed, surcharge: neg?.positionSurchargePct ?? 15 }];
  })), [negotiations, negIds, allCampaigns, allLines]); // eslint-disable-line react-hooks/exhaustive-deps
  const discOf = (st: string, daypart: string) => spotDiscount(terms[st].neg, st, daypart, terms[st].tierExtra, terms[st].base);

  // ---------- placed spots ----------
  const rows: Row[] = useMemo(() => {
    const out: Row[] = [];
    for (const [k, n] of Object.entries(spots)) {
      if (!n) continue;
      const [id, date, copyId] = k.split('|');
      const st = stations.find((s) => id.startsWith(s + '-'));
      if (!st || date < start || date > end) continue;
      const b = catalogue[st].find((x) => x.id === id);
      if (!b) continue;
      const copy = copyOf(copyId);
      const m = breakMetrics(b, target, date);
      const disc = discOf(st, b.daypart);
      const price = b.price30 * durationIndex(copy.duration);
      out.push({ b, date, copy, n, rat: m.rat, ratU: m.ratUniverse, share: m.share, aud: m.aud000, aff: m.affinity, price, gross: price * n, net: price * n * (1 - disc / 100), disc });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date) || a.b.time.localeCompare(b.b.time) || a.b.station.localeCompare(b.b.station));
  }, [spots, stations, catalogue, target, terms, start, end, copies]); // eslint-disable-line react-hooks/exhaustive-deps

  const sumBy = (rs: Row[], st?: string) => {
    const spotsN = rs.reduce((a, r) => a + r.n, 0);
    const paid = rs.reduce((a, r) => a + r.rat * r.n, 0);
    const bonus = st ? paid * (terms[st].bonus / 100) : 0;
    const grp = paid + bonus;
    const grp30 = rs.reduce((a, r) => a + r.rat * r.n * (r.copy.duration / 30), 0) * (paid ? grp / paid : 1);
    const gross = rs.reduce((a, r) => a + r.gross, 0);
    const net = rs.reduce((a, r) => a + r.net, 0);
    const ratU = rs.reduce((a, r) => a + r.ratU * r.n, 0);
    const prime = rs.reduce((a, r) => a + (r.b.prime ? r.rat * r.n : 0), 0);
    const share = spotsN ? rs.reduce((a, r) => a + r.share * r.n, 0) / spotsN : 0;
    const contacts = (grp / 100) * universe;
    return { spots: spotsN, paid, bonus, grp, grp30, gross, net, avgRat: spotsN ? paid / spotsN : 0, share, aff: ratU ? (paid / ratU) * 100 : 0, prime: paid ? (prime / paid) * 100 : 0, contacts, cpr: grp ? net / grp : 0, cpm: contacts ? net / contacts : 0 };
  };
  const byStation = stations.map((st) => { const rs = rows.filter((r) => r.b.station === st); const s = sumBy(rs, st); return { st, rs, s, reach: reachFromGrp(s.grp, media) }; });
  const tot = (() => {
    const t = byStation.reduce((a, x) => ({ spots: a.spots + x.s.spots, paid: a.paid + x.s.paid, bonus: a.bonus + x.s.bonus, grp: a.grp + x.s.grp, grp30: a.grp30 + x.s.grp30, gross: a.gross + x.s.gross, net: a.net + x.s.net, prime: a.prime + (x.s.prime / 100) * x.s.paid, contacts: a.contacts + x.s.contacts }), { spots: 0, paid: 0, bonus: 0, grp: 0, grp30: 0, gross: 0, net: 0, prime: 0, contacts: 0 });
    const reach = combinedReach(byStation.map((x) => x.reach));
    const ratU = rows.reduce((a, r) => a + r.ratU * r.n, 0);
    return { ...t, reach, ots: reach ? t.grp / reach : 0, r3: frequencyDistribution(reach, t.grp)[2]?.reach ?? 0, avgRat: t.spots ? t.paid / t.spots : 0, aff: ratU ? (t.paid / ratU) * 100 : 0, primePct: t.paid ? (t.prime / t.paid) * 100 : 0, cpr: t.grp ? t.net / t.grp : 0, cpm: t.contacts ? t.net / t.contacts : 0 };
  })();

  // calendar weeks (Monday to Sunday) and summary groupings
  const weeks = useMemo(() => {
    const out: { i: number; start: string; end: string; n: number; label: string }[] = [];
    for (const d of days) {
      const dt = new Date(d + 'T00:00:00');
      const last = out[out.length - 1];
      if (!last || dt.getDay() === 1) out.push({ i: out.length + 1, start: d, end: d, n: 1, label: '' });
      else { last.end = d; last.n++; }
    }
    out.forEach((w) => { w.label = `${w.start.slice(8, 10)}/${w.start.slice(5, 7)}–${w.end.slice(8, 10)}/${w.end.slice(5, 7)}`; });
    return out;
  }, [days]);
  const groups = (key: (r: Row) => string) => {
    const m = new Map<string, { k: string; spots: number; grp: number; net: number }>();
    for (const r of rows) {
      const k = key(r);
      const g = m.get(k) ?? { k, spots: 0, grp: 0, net: 0 };
      g.spots += r.n; g.grp += r.rat * r.n; g.net += r.net;
      m.set(k, g);
    }
    return [...m.values()];
  };

  // ---------- ranking ----------
  const rankDays = days.filter((d) => wdays.includes(new Date(d + 'T00:00:00').getDay()));
  const ranking: RankRow[] = useMemo(() => {
    const out: RankRow[] = [];
    const ds = rankDays.length ? rankDays : days;
    for (const st of stations) for (const b of catalogue[st]) {
      const ms = ds.map((d) => breakMetrics(b, target, d));
      const avg = (f: (m: ReturnType<typeof breakMetrics>) => number) => ms.reduce((a, m) => a + f(m), 0) / Math.max(1, ms.length);
      const rat = avg((m) => m.rat); const ratU = avg((m) => m.ratUniverse); const share = avg((m) => m.share); const aud = avg((m) => m.aud000);
      const price = b.price30 * durationIndex(active.duration);
      const disc = discOf(st, b.daypart);
      const netPrice = price * (1 - disc / 100);
      const planned = Object.entries(spots).filter(([k]) => k.startsWith(b.id + '|')).reduce((a, [, n]) => a + n, 0);
      out.push({ b, rat, ratU, share, aud, aff: ratU ? (rat / ratU) * 100 : 0, price, disc, netPrice, cpr: rat ? netPrice / rat : 0, cpm: aud ? netPrice / aud : 0, grpPer1k: netPrice ? (rat / netPrice) * 1000 : 0, index: 0, planned });
    }
    const best = Math.max(...out.map((r) => r.grpPer1k), 0.0001);
    out.forEach((r) => { r.index = Math.round((r.grpPer1k / best) * 100); });
    return out;
  }, [stations, catalogue, target, active, terms, rankDays.join(), spots]); // eslint-disable-line react-hooks/exhaustive-deps
  const rankShown = ranking
    .filter((r) => (rankChannel === 'Todos' || r.b.station === rankChannel) && (rankDaypart === 'Todos' || r.b.daypart === rankDaypart) && r.aff >= minAff)
    .sort((a, b) => { const x = a[rankSort.k] as number | Break, y = b[rankSort.k] as number | Break; return (typeof x === 'number' && typeof y === 'number' ? x - y : 0) * rankSort.dir; });
  const scale = (k: 'rat' | 'cpr' | 'aff' | 'share' | 'index' | 'cpm') => { const v = ranking.map((r) => r[k]); return { min: Math.min(...v), max: Math.max(...v) }; };
  const heat = (k: 'rat' | 'cpr' | 'aff' | 'share' | 'index' | 'cpm', v: number, lowIsGood = false) => {
    const { min, max } = scale(k);
    const t = max > min ? (v - min) / (max - min) : 0.5;
    const g = lowIsGood ? 1 - t : t;
    return { background: `color-mix(in srgb, var(--good) ${Math.round(g * 38)}%, transparent)` };
  };
  const dayparts = ['Todos', ...new Set(catalogue[allStations[0]].map((b) => b.daypart))];

  const bump = (k: string, d: number) => setSpots((s) => { const v = Math.max(0, (s[k] ?? 0) + d); const c = { ...s }; if (v) c[k] = v; else delete c[k]; return c; });
  const addFromRanking = (ids: string[]) => {
    setSpots((s) => {
      const c = { ...s };
      for (const id of ids) for (const d of rankDays) { const k = `${id}|${d}|${active.id}`; c[k] = (c[k] ?? 0) + perDay; }
      return c;
    });
    notify(`${ids.length} break(s) × ${rankDays.length} dias · spot ${active.name}`);
  };
  const removeBreak = (id: string) => setSpots((s) => Object.fromEntries(Object.entries(s).filter(([k]) => !k.startsWith(id + '|'))));
  const suggest = () => {
    const weight = (st: string) => catalogue[st].reduce((a, b) => a + b.baseRating, 0);
    const wsum = stations.reduce((a, st) => a + weight(st), 0) || 1;
    const next: Record<string, number> = {};
    for (const st of stations) {
      const sp = suggestBreakPlan({ platform: st, media, duration: active.duration, start, end }, target, (budget * weight(st)) / wsum, discOf(st, 'Prime-time')).spots;
      for (const [k, n] of Object.entries(sp)) next[`${k}|${active.id}`] = n;
    }
    setSpots(next);
  };

  const meta: BroadcastPlanMeta = { name, target, stations, negotiationIds: negIds, copies, start, end, shortlist: selected };
  const apply = () => {
    const plans = allStations.map((st) => {
      const s = byStation.find((x) => x.st === st)?.s;
      return {
        station: st, supplier: supplierOf(st), discount: s && s.gross ? Math.round((1 - s.net / s.gross) * 1000) / 10 : terms[st].base,
        plan: { target, copies, spots: Object.fromEntries(Object.entries(spots).filter(([k]) => k.startsWith(st + '-') && stations.includes(st))), bonusPct: terms[st].bonus, prefPct: 0, prefSurcharge: terms[st].surcharge, negotiationId: terms[st].neg?.id },
      };
    });
    const mainDur = copies.map((c) => ({ c, n: rows.filter((r) => r.copy.id === c.id).reduce((a, r) => a + r.n, 0) })).sort((a, b) => b.n - a.n)[0]?.c.duration ?? copies[0].duration;
    const r = applyPlan(campaign.id, media, plans, { duration: mainDur, start, end, meta });
    notify(`${name}: ${tot.spots} spots · ${n1(tot.grp, 0)} GRP · ${r.created} inserções novas, ${r.updated} atualizadas`);
    onClose();
  };

  const setupProblems = [!name.trim() && 'nome do plano', !stations.length && media === 'TV' ? 'canais' : !stations.length && 'rádios', !copies.length && 'pelo menos um spot', copies.some((c) => !c.name.trim() || !(c.duration > 0)) && 'nome e duração de cada spot', end < start && 'período'].filter(Boolean) as string[];
  const th = (k: keyof RankRow, label: string, title?: string) => (
    <th className="r sortable" title={title} aria-sort={rankSort.k === k ? (rankSort.dir === 1 ? 'ascending' : 'descending') : 'none'}><button type="button" className="th-sort" onClick={() => setRankSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : (k === 'cpr' || k === 'cpm' || k === 'netPrice' ? 1 : -1) }))}>{label}{rankSort.k === k ? (rankSort.dir === 1 ? ' ▲' : ' ▼') : ''}</button></th>
  );

  // scatter map: x = net CPR, y = Rat%
  const map = (() => {
    const pts = rankShown;
    const xs = pts.map((p) => p.cpr), ys = pts.map((p) => p.rat);
    const x0 = Math.min(...xs, 0), x1 = Math.max(...xs, 1), y0 = 0, y1 = Math.max(...ys, 1) * 1.1;
    const W = 420, H = 250, L = 40, B = 26, T = 10, R = 10;
    const sx = (v: number) => L + ((v - x0) / (x1 - x0 || 1)) * (W - L - R);
    const sy = (v: number) => H - B - ((v - y0) / (y1 - y0 || 1)) * (H - B - T);
    const med = (a: number[]) => { const s = [...a].sort((p, q) => p - q); return s[Math.floor(s.length / 2)] ?? 0; };
    return { W, H, L, B, T, R, sx, sy, x0, x1, y1, mx: med(xs), my: med(ys), pts };
  })();

  // ---------- audiences of the last 3 weeks ----------
  const hWindow = historyWindow();
  const fmtD = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  const HistoryView = () => {
    const list = stations.flatMap((st) => catalogue[st]).filter((b) => (rankChannel === 'Todos' || b.station === rankChannel) && (rankDaypart === 'Todos' || b.daypart === rankDaypart));
    const dowOf = (d: string) => new Date(d + 'T00:00:00').getDay();
    const avg = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0);
    const hWeeks: { label: string; n: number }[] = [];
    hWindow.forEach((d, i) => { if (i % 7 === 0) hWeeks.push({ label: `${fmtD(d)}–${fmtD(hWindow[Math.min(i + 6, hWindow.length - 1)])}`, n: Math.min(7, hWindow.length - i) }); });
    return (
      <div className="tbl-wrap bcp-hist" style={{ margin: '12px 16px' }}>
        <table className="tbl bcp-compact">
          <thead>
            <tr className="bcp-weeks">
              <th className="hs h1" aria-hidden="true" /><th className="hs h2" aria-hidden="true" /><th className="hs h3" aria-hidden="true" /><th className="hs h4" aria-hidden="true" />
              {hWeeks.map((w, i) => <th key={i} colSpan={w.n} className="bcp-week">Semana -{3 - i} · {w.label}</th>)}
              <th colSpan={5} className="bcp-week">Médias (Rat% {TARGETS.find((t) => t.id === target)?.label})</th>
            </tr>
            <tr>
              <th className="hs h1" style={{ width: 24 }}><span className="sr-only">Selecionar</span></th><th className="hs h2">{media === 'TV' ? 'Canal' : 'Rádio'}</th><th className="hs h3">Hora</th><th className="hs h4">Break · programa</th>
              {hWindow.map((d) => { const w = dowOf(d); return <th key={d} className={'r hday' + (w === 0 || w === 6 ? ' we' : '')}><span>{WD[w]}</span>{d.slice(8, 10)}</th>; })}
              <th className="r">3 sem.</th><th className="r">WD</th><th className="r">WE</th><th className="r" title="Média dos dias escolhidos no filtro de dias">Dias filtro</th><th className="r" title="Variação entre a semana mais recente e a primeira">Tend.</th>
            </tr>
          </thead>
          <tbody>{list.map((b) => {
            const obs = audienceHistory(b, target);
            const vals = obs.map((o) => o.rat);
            const lo = Math.min(...vals), hi = Math.max(...vals);
            const wd = avg(obs.filter((o) => { const w = dowOf(o.date); return w >= 1 && w <= 5; }).map((o) => o.rat));
            const we = avg(obs.filter((o) => { const w = dowOf(o.date); return w === 0 || w === 6; }).map((o) => o.rat));
            const sel = avg(obs.filter((o) => wdays.includes(dowOf(o.date))).map((o) => o.rat));
            const trend = avg(obs.slice(14).map((o) => o.rat)) / Math.max(0.01, avg(obs.slice(0, 7).map((o) => o.rat))) - 1;
            return (
              <tr key={b.id} className={selected.includes(b.id) ? 'row-on' : ''}>
                <td className="hs h1"><input type="checkbox" aria-label={`Escolher ${b.code}`} checked={selected.includes(b.id)} onChange={() => setSelected((s) => (s.includes(b.id) ? s.filter((x) => x !== b.id) : [...s, b.id]))} /></td>
                <td className="hs h2"><i className="dot" style={{ background: CH_COLORS[stations.indexOf(b.station)] }} /> {b.station}</td>
                <td className="hs h3 num">{b.time}</td>
                <td className="hs h4"><span className="mono muted">{b.code}</span> {b.programme}</td>
                {obs.map((o) => {
                  const t = hi > lo ? (o.rat - lo) / (hi - lo) : 0.5;
                  const w = dowOf(o.date);
                  return (
                    <td key={o.date} className={'r num hcell' + (w === 0 || w === 6 ? ' we' : '') + (o.event ? ' ev' : '')} style={{ background: `color-mix(in srgb, var(--s1) ${Math.round(8 + t * 45)}%, transparent)` }}
                      title={`${WD_LONG[w]} ${fmtD(o.date)} · emitido às ${o.airTime}\nRat% ${n1(o.rat, 2)} (I4+ ${n1(o.ratUniverse, 2)}) · Shr% ${n1(o.share)} · ${Math.round(o.aud000)} mil${o.event ? '\n' + o.event : ''}`}>
                      {n1(o.rat, 1)}{o.event ? '★' : ''}
                    </td>
                  );
                })}
                <td className="r num"><b>{n1(avg(vals), 2)}</b></td><td className="r num">{n1(wd, 2)}</td><td className="r num">{n1(we, 2)}</td><td className="r num"><b>{n1(sel, 2)}</b></td>
                <td className="r num" style={{ color: trend > 0.05 ? 'var(--good)' : trend < -0.05 ? 'var(--bad)' : undefined }}>{trend > 0 ? '+' : ''}{Math.round(trend * 100)}%</td>
              </tr>
            );
          })}</tbody>
        </table>
        <p className="small muted" style={{ margin: '6px 8px' }}>Cada célula é o Rat% medido nesse dia (passe o rato para ver a hora real de emissão do break, Shr% e 000). ★ = evento (futebol, edição especial, programação alterada). As cores comparam os dias de cada break. Marque breaks para os levar para o calendário.</p>
      </div>
    );
  };

  return (
    <div className="bp-overlay bcp" role="dialog" aria-label={`Planeador de ${media}`}>
      <header className="bcp-head">
        <div style={{ minWidth: 0 }}>
          <div className="small muted">{campaign.client} · {campaign.name} · audiências ilustrativas</div>
          <h2>{name || `Plano de ${media}`}</h2>
        </div>
        <nav className="bcp-steps" aria-label="Passos do planeamento">
          {([['setup', '1 · Configuração'], ['ranking', '2 · Ranking'], ['calendar', '3 · Calendário'], ['summary', '4 · Sumário']] as [Step, string][]).map(([k, l]) => (
            <button key={k} className={step === k ? 'on' : ''} disabled={k !== 'setup' && setupProblems.length > 0} onClick={() => setStep(k)}>{l}</button>
          ))}
        </nav>
        <button className="btn icon ghost" onClick={onClose} aria-label="Fechar"><X size={18} /></button>
      </header>

      {step !== 'setup' && (
        <div className="bp-kpis bcp-kpis">
          <div><span>Spots</span><b>{tot.spots}</b></div>
          <div><span>GRP</span><b>{n1(tot.grp)}</b><em className="bp-sub">{n1(tot.paid)} + {n1(tot.bonus)} bónus</em></div>
          <div><span>GRP 30"</span><b>{n1(tot.grp30)}</b></div>
          <div><span>Cob. 1+</span><b>{n1(tot.reach)}%</b></div>
          <div><span>Cob. 3+</span><b>{n1(tot.r3)}%</b></div>
          <div><span>OTS</span><b>{n1(tot.ots, 2)}</b></div>
          <div><span>Contactos (000)</span><b>{Math.round(tot.contacts).toLocaleString('pt-PT')}</b></div>
          <div><span>Rat% méd.</span><b>{n1(tot.avgRat, 2)}</b></div>
          <div><span>Afinidade</span><b>{Math.round(tot.aff)}</b></div>
          <div><span>% Prime</span><b>{Math.round(tot.primePct)}%</b></div>
          <div><span>Bruto</span><b>{eur(tot.gross)}</b></div>
          <div><span>Líquido</span><b style={{ color: budget && tot.net > budget * 1.02 ? 'var(--bad)' : 'var(--accent)' }}>{eur(tot.net)}</b><em className="bp-sub">budget {eur(budget)}</em></div>
          <div><span>CPR</span><b>{tot.grp ? eur(tot.cpr) : '—'}</b></div>
          <div><span>CPM</span><b>{tot.contacts ? `${n1(tot.cpm, 2)} €` : '—'}</b></div>
        </div>
      )}

      <div className="bp-grid-wrap bcp-body">
        {step === 'setup' && (
          <div className="bcp-setup">
            <section className="fsec sec-id">
              <div className="section-t">Plano</div>
              <p className="small muted" style={{ margin: '0 0 8px' }}>Audiências: últimas 3 semanas até {fmtD(referenceDate())} ({fmtD(hWindow[0])}–{fmtD(hWindow[hWindow.length - 1])}), Rat% de cada break em cada dia. O plano usa a média do mesmo dia da semana. Dados simulados.</p>
              <div className="bcp-form">
                <label className="field span2"><span>Nome do plano</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
                <label className="field"><span>Target</span><select className="select" value={target} onChange={(e) => setTarget(e.target.value)}>{TARGETS.map((x) => <option key={x.id} value={x.id}>{x.label} · {x.universe.toLocaleString('pt-PT')} mil</option>)}</select></label>
                <label className="field"><span>Início</span><input className="input" type="date" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} /></label>
                <label className="field"><span>Fim</span><input className="input" type="date" value={end} min={start} onChange={(e) => e.target.value && setEnd(e.target.value)} /></label>
                <label className="field"><span>Budget líquido (€)</span><input className="input num" type="number" step={1000} value={budget} onChange={(e) => setBudget(Number(e.target.value) || 0)} /></label>
              </div>
            </section>
            <section className="fsec sec-seg">
              <div className="section-t">{media === 'TV' ? 'Canais' : 'Rádios'}</div>
              <div className="bcp-chips">
                {allStations.map((st) => (
                  <label key={st} className={'aud-opt' + (stations.includes(st) ? ' on' : '')}>
                    <input type="checkbox" checked={stations.includes(st)} onChange={() => setStations((s) => (s.includes(st) ? s.filter((x) => x !== st) : allStations.filter((x) => x === st || s.includes(x))))} />
                    {st} <span className="muted">· {supplierOf(st)}</span>
                  </label>
                ))}
              </div>
            </section>
            <section className="fsec sec-breaks">
              <div className="section-t">Negociação associada a cada fornecedor</div>
              <table className="tbl bcp-compact">
                <thead><tr><th>Fornecedor</th><th>{media === 'TV' ? 'Canais' : 'Rádios'} no plano</th><th>Negociação</th><th className="r">Desconto</th><th className="r">Bónus</th><th className="r">CPR garantido</th><th>Estado</th></tr></thead>
                <tbody>{suppliers.map((sup) => {
                  const opts = clientNegs.filter((n) => n.supplier === sup);
                  const n = opts.find((x) => x.id === negIds[sup]);
                  const vals = n ? Object.values(n.discountMatrix ?? {}).flatMap((m) => Object.values(m)) : [];
                  return (
                    <tr key={sup}>
                      <td><b>{sup}</b></td>
                      <td>{stations.filter((st) => supplierOf(st) === sup).join(', ')}</td>
                      <td>
                        <select className="select" aria-label={`Negociação ${sup}`} style={{ height: 26, minWidth: 220 }} value={negIds[sup] ?? ''} onChange={(e) => setNegIds((x) => ({ ...x, [sup]: e.target.value }))}>
                          <option value="">Sem negociação (desconto de tabela)</option>
                          {opts.map((o) => <option key={o.id} value={o.id}>{o.year} · {o.status}{o.notes ? ` · ${o.notes.slice(0, 40)}` : ''}</option>)}
                        </select>
                      </td>
                      <td className="r">{n ? (vals.length ? `${Math.min(...vals)}–${Math.max(...vals)}%` : `${n.baseDiscount}%`) : '—'}</td>
                      <td className="r">{n ? `${n.bonusPct}%` : '—'}</td>
                      <td className="r">{n?.cppGuaranteed ? eur(n.cppGuaranteed) : '—'}</td>
                      <td>{n ? <span className={'pill ' + (n.status === 'Fechado' ? 'good' : 'warn')}>{n.status}</span> : <span className="muted small">—</span>}</td>
                    </tr>
                  );
                })}
                {suppliers.length === 0 && <tr><td colSpan={7} className="muted small">Escolha os {media === 'TV' ? 'canais' : 'rádios'} primeiro.</td></tr>}
                </tbody>
              </table>
              {clientNegs.length === 0 && <p className="small muted" style={{ margin: '6px 0 0' }}>Este cliente ainda não tem negociações de {media}. Pode criá-las em Negociações TV & Rádio.</p>}
            </section>
            <section className="fsec sec-cost">
              <div className="section-t">Spots da campanha</div>
              <table className="tbl bcp-compact">
                <thead><tr><th>Nome do spot</th><th className="r">Duração (s)</th><th className="r">Índice de preço</th><th><span className="sr-only">Ações</span></th></tr></thead>
                <tbody>{copies.map((c) => (
                  <tr key={c.id}>
                    <td><input className="input" aria-label="Nome do spot" style={{ height: 26 }} value={c.name} placeholder="Ex.: Hero 30s" onChange={(e) => setCopies((cs) => cs.map((x) => (x.id === c.id ? { ...x, name: e.target.value } : x)))} /></td>
                    <td className="r"><input className="input num" style={{ height: 26, width: 80, textAlign: 'right' }} type="number" min={5} max={120} aria-label={`Duração de ${c.name || 'spot'} (segundos)`} value={c.duration} onChange={(e) => setCopies((cs) => cs.map((x) => (x.id === c.id ? { ...x, duration: Number(e.target.value) || 0 } : x)))} /></td>
                    <td className="r num">{n1(durationIndex(c.duration), 2)}</td>
                    <td><button className="btn icon ghost" disabled={copies.length === 1} aria-label="Remover spot" onClick={() => setCopies((cs) => cs.filter((x) => x.id !== c.id))}><Trash2 size={13} /></button></td>
                  </tr>
                ))}</tbody>
              </table>
              <button className="btn sm" style={{ marginTop: 6 }} onClick={() => setCopies((cs) => [...cs, { id: uid('copy'), name: `Spot ${media === 'TV' ? 15 : 15}s`, duration: 15 }])}><Plus size={13} />Adicionar spot</button>
            </section>
          </div>
        )}

        {step === 'ranking' && (
          <div className="bcp-rank">
            <div className="bcp-base">
              <div className="seg">
                <button className={rankView === 'ranking' ? 'on' : ''} onClick={() => setRankView('ranking')}>Ranking de breaks</button>
                <button className={rankView === 'history' ? 'on' : ''} onClick={() => setRankView('history')}>Audiências das últimas 3 semanas</button>
              </div>
              <span className="small muted">Base de audiências: {fmtD(hWindow[0])} a {fmtD(hWindow[hWindow.length - 1])} (21 dias) · data de referência {fmtD(referenceDate())} · {TARGETS.find((t) => t.id === target)?.label}. Previsão = média do mesmo dia da semana nas 3 semanas. Dados simulados.</span>
            </div>
            <div className="bcp-rank-bar">
              <label className="field"><span>Spot a inserir</span><select className="select" value={activeCopy} onChange={(e) => setActiveCopy(e.target.value)}>{copies.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.duration}"</option>)}</select></label>
              <div className="field"><span>Dias da semana</span>
                <div className="seg wd-seg">
                  <button className={same(wdays, [0, 1, 2, 3, 4, 5, 6]) ? 'on' : ''} onClick={() => setWdays([0, 1, 2, 3, 4, 5, 6])}>Todos</button>
                  <button className={same(wdays, [1, 2, 3, 4, 5]) ? 'on' : ''} onClick={() => setWdays([1, 2, 3, 4, 5])} title="Week days: segunda a sexta">WD</button>
                  <button className={same(wdays, [0, 6]) ? 'on' : ''} onClick={() => setWdays([0, 6])} title="Weekend: sábado e domingo">WE</button>
                  {WD_ORDER.map((d) => (
                    <button key={d} className={'wd' + (wdays.includes(d) ? ' on' : '')} onClick={() => setWdays((w) => (w.includes(d) ? (w.length > 1 ? w.filter((x) => x !== d) : w) : [...w, d]))}>{WD_SHORT[d]}</button>
                  ))}
                </div>
              </div>
              <label className="field"><span>{media === 'TV' ? 'Canal' : 'Rádio'}</span><select className="select" value={rankChannel} onChange={(e) => setRankChannel(e.target.value)}><option>Todos</option>{stations.map((s) => <option key={s}>{s}</option>)}</select></label>
              <label className="field"><span>Faixa horária</span><select className="select" value={rankDaypart} onChange={(e) => setRankDaypart(e.target.value)}>{dayparts.map((d) => <option key={d}>{d}</option>)}</select></label>
              <label className="field"><span>Afinidade mín.</span><input className="input num" type="number" step={5} value={minAff} onChange={(e) => setMinAff(Number(e.target.value) || 0)} style={{ width: 70 }} /></label>
              <label className="field"><span>Spots por dia</span><input className="input num" type="number" min={1} max={5} value={perDay} onChange={(e) => setPerDay(Math.max(1, Math.min(5, Number(e.target.value) || 1)))} style={{ width: 60 }} /></label>
              <div className="row" style={{ marginLeft: 'auto', alignSelf: 'flex-end' }}>
                <span className="small muted">{selected.length} breaks escolhidos · {rankDays.length} dias</span>
                <button className="btn" disabled={!selected.length} onClick={() => addFromRanking(selected)} title="Põe já os spots por dia nos breaks escolhidos, nos dias selecionados"><Plus size={14} />Inserir {perDay}/dia</button>
                <button className="btn primary" disabled={!selected.length} onClick={() => setStep('calendar')}>Abrir calendário<ArrowRight size={14} /></button>
              </div>
            </div>
            {rankView === 'history' ? <HistoryView /> : (
            <div className="bcp-rank-grid">
              <div className="tbl-wrap bcp-rank-table">
                <table className="tbl bcp-compact">
                  <thead><tr>
                    <th style={{ width: 24 }}><input type="checkbox" aria-label="Selecionar todos" checked={rankShown.length > 0 && rankShown.every((r) => selected.includes(r.b.id))} onChange={(e) => setSelected(e.target.checked ? rankShown.map((r) => r.b.id) : [])} /></th>
                    <th>#</th><th>{media === 'TV' ? 'Canal' : 'Rádio'}</th><th>Hora</th><th>Break · programa</th><th>Faixa</th>
                    {th('index', 'Índice', 'Eficiência: GRP por 1.000 € face ao melhor break (100)')}{th('rat', 'Rat%')}{th('ratU', 'Rat% I4+')}{th('share', 'Shr%')}{th('aud', '000')}{th('aff', 'Afin.')}
                    {th('price', `Preço ${active?.duration}"`)}{th('disc', 'Desc.')}{th('netPrice', 'Líquido')}{th('cpr', 'CPR')}{th('cpm', 'CPM')}{th('planned', 'Planeados')}<th><span className="sr-only">Ações</span></th>
                  </tr></thead>
                  <tbody>{rankShown.map((r, i) => (
                    <tr key={r.b.id} className={selected.includes(r.b.id) ? 'row-on' : ''}>
                      <td><input type="checkbox" aria-label={`Selecionar ${r.b.code}`} checked={selected.includes(r.b.id)} onChange={() => setSelected((s) => (s.includes(r.b.id) ? s.filter((x) => x !== r.b.id) : [...s, r.b.id]))} /></td>
                      <td className="muted num">{i + 1}</td>
                      <td><i className="dot" style={{ background: CH_COLORS[stations.indexOf(r.b.station)] }} /> {r.b.station}</td>
                      <td className="num">{r.b.time}</td>
                      <td><span className="mono muted">{r.b.code}</span> {r.b.programme}</td>
                      <td><span className={'dp-tag dp-' + r.b.daypart.replace(/\W/g, '')}>{r.b.daypart}</span></td>
                      <td className="r num" style={heat('index', r.index)}><b>{r.index}</b></td>
                      <td className="r num" style={heat('rat', r.rat)}>{n1(r.rat, 2)}</td>
                      <td className="r num">{n1(r.ratU, 2)}</td>
                      <td className="r num" style={heat('share', r.share)}>{n1(r.share)}</td>
                      <td className="r num">{Math.round(r.aud)}</td>
                      <td className="r num" style={heat('aff', r.aff)}>{Math.round(r.aff)}</td>
                      <td className="r num">{eur(r.price)}</td>
                      <td className="r num">{r.disc}%</td>
                      <td className="r num">{eur(r.netPrice)}</td>
                      <td className="r num" style={heat('cpr', r.cpr, true)}><b>{eur(r.cpr)}</b></td>
                      <td className="r num" style={heat('cpm', r.cpm, true)}>{n1(r.cpm, 2)} €</td>
                      <td className="r num">{r.planned || ''}</td>
                      <td className="nowrap">
                        <button className="btn sm ghost" title={`Inserir ${active?.name} neste break nos dias escolhidos`} onClick={() => addFromRanking([r.b.id])}><Plus size={12} /></button>
                        {r.planned > 0 && <button className="btn sm ghost" title="Retirar todos os spots deste break" onClick={() => removeBreak(r.b.id)}><Trash2 size={12} /></button>}
                      </td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              <aside className="bcp-rank-side">
                <div className="card">
                  <div className="card-h"><h2>Onde inserir</h2><span className="sub">Rat% × CPR líquido</span></div>
                  <div className="card-b">
                    <svg viewBox={`0 0 ${map.W} ${map.H}`} className="bcp-map" role="img" aria-label="Mapa de breaks: rating contra custo por ponto">
                      <rect x={map.L} y={map.T} width={map.sx(map.mx) - map.L} height={map.sy(map.my) - map.T} fill="var(--good-soft)" />
                      <text x={map.L + 4} y={map.T + 12} className="bcp-map-q">rating alto · CPR baixo</text>
                      <line x1={map.sx(map.mx)} x2={map.sx(map.mx)} y1={map.T} y2={map.H - map.B} stroke="var(--line-strong)" strokeDasharray="3 3" />
                      <line x1={map.L} x2={map.W - map.R} y1={map.sy(map.my)} y2={map.sy(map.my)} stroke="var(--line-strong)" strokeDasharray="3 3" />
                      <line x1={map.L} x2={map.W - map.R} y1={map.H - map.B} y2={map.H - map.B} stroke="var(--line-strong)" />
                      <line x1={map.L} x2={map.L} y1={map.T} y2={map.H - map.B} stroke="var(--line-strong)" />
                      <text x={map.W - map.R} y={map.H - 6} textAnchor="end" className="bcp-map-ax">CPR líquido →</text>
                      <text x={map.L - 4} y={map.T + 8} textAnchor="end" className="bcp-map-ax">Rat%</text>
                      <text x={map.L} y={map.H - 10} className="bcp-map-ax">{eur(map.x0)}</text>
                      <text x={map.L - 4} y={map.H - map.B} textAnchor="end" className="bcp-map-ax">0</text>
                      <text x={map.L - 4} y={map.sy(map.y1 / 1.1) + 3} textAnchor="end" className="bcp-map-ax">{n1(map.y1 / 1.1)}</text>
                      {map.pts.map((p) => (
                        <circle key={p.b.id} cx={map.sx(p.cpr)} cy={map.sy(p.rat)} r={selected.includes(p.b.id) ? 6 : 4.5} fill={CH_COLORS[stations.indexOf(p.b.station)]}
                          stroke={selected.includes(p.b.id) ? 'var(--ink)' : 'var(--surface)'} strokeWidth={selected.includes(p.b.id) ? 2 : 1.5} style={{ cursor: 'pointer' }}
                          onClick={() => setSelected((s) => (s.includes(p.b.id) ? s.filter((x) => x !== p.b.id) : [...s, p.b.id]))}>
                          <title>{`${p.b.station} ${p.b.time} · ${p.b.programme}\nRat ${n1(p.rat, 2)}% · CPR ${eur(p.cpr)} · índice ${p.index}`}</title>
                        </circle>
                      ))}
                    </svg>
                    <div className="legend" style={{ marginTop: 6 }}>{stations.map((st, i) => <span key={st}><i className="dot" style={{ background: CH_COLORS[i] }} />{st}</span>)}</div>
                    <p className="small muted" style={{ margin: '6px 0 0' }}>Os melhores breaks estão em cima à esquerda: mais rating por menos custo. Clique num ponto para o selecionar.</p>
                  </div>
                </div>
                <div className="card">
                  <div className="card-h"><h2>Top 5 por eficiência</h2></div>
                  <div className="card-b stack" style={{ gap: 4 }}>
                    {[...ranking].sort((a, b) => b.index - a.index).slice(0, 5).map((r) => (
                      <button key={r.b.id} className="list-btn" onClick={() => setSelected((s) => (s.includes(r.b.id) ? s : [...s, r.b.id]))}>
                        <span style={{ minWidth: 0 }}><span className="ins-t">{r.b.station} {r.b.time} · {r.b.programme}</span><span className="ins-s">Rat {n1(r.rat, 2)}% · CPR {eur(r.cpr)} · afin. {Math.round(r.aff)}</span></span>
                        <b className="num">{r.index}</b>
                      </button>
                    ))}
                  </div>
                </div>
              </aside>
            </div>
            )}
          </div>
        )}

        {step === 'calendar' && (
          <div className="bcp-planview">
            <div className="bcp-rank-bar">
              <label className="field"><span>Spot em edição</span><select className="select" value={activeCopy} onChange={(e) => setActiveCopy(e.target.value)}>{copies.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.duration}"</option>)}</select></label>
              <label className="row small" style={{ alignSelf: 'flex-end', gap: 6, height: 28 }}><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />Mostrar todos os breaks (não só os escolhidos)</label>
              <div className="row" style={{ marginLeft: 'auto', alignSelf: 'flex-end' }}>
                <button className="btn" onClick={suggest} title="Distribui o budget pelos canais e pelos breaks mais eficientes"><Sparkles size={14} />Sugerir plano</button>
                <button className="btn" onClick={() => setSpots({})}><Eraser size={14} />Limpar</button>
                <button className="btn" onClick={() => setStep('ranking')}><ArrowLeft size={14} />Ranking</button>
                <button className="btn primary" onClick={() => setStep('summary')}>Sumário<ArrowRight size={14} /></button>
              </div>
            </div>

            {(
              <table className="bp-grid bcp-grid bcp-cal">
                <thead>
                <tr className="bcp-weeks">
                  <th className="bp-s g1" aria-hidden="true" /><th className="bp-s g2" aria-hidden="true" /><th className="bp-s g3" aria-hidden="true" /><th className="bp-s g4" aria-hidden="true" /><th className="bp-s g5" aria-hidden="true" /><th className="bp-s g6" aria-hidden="true" /><th className="bp-s g7" aria-hidden="true" />
                  {weeks.map((w) => <th key={w.start} colSpan={w.n} className="bcp-week">Semana {w.i} · {w.label}</th>)}
                  <th colSpan={3} aria-hidden="true" />
                </tr>
                <tr>
                  <th className="bp-s g1">Hora</th><th className="bp-s g2">Break · programa</th><th className="bp-s g3 r">Rat%</th><th className="bp-s g4 r">Shr%</th><th className="bp-s g5 r">000</th><th className="bp-s g6 r">Afin.</th><th className="bp-s g7 r">Preço {active?.duration}"</th>
                  {days.map((d) => { const dt = new Date(d + 'T00:00:00'); const we = dt.getDay() === 0 || dt.getDay() === 6; return <th key={d} className={'bp-day' + (we ? ' we' : '') + (dt.getDate() === 1 ? ' m1' : '')} title={dt.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}><span>{WD[dt.getDay()]}</span>{dt.getDate()}</th>; })}
                  <th className="r">Spots</th><th className="r">GRP</th><th className="r">Líquido</th>
                </tr></thead>
                <tbody>{byStation.map(({ st, s, reach }) => {
                  const t = terms[st];
                  const isCol = collapsed.includes(st);
                  return (
                    <Fragment key={st}>
                      <tr className="bcp-ch">
                        <td className="bp-s g1"><button className="btn icon ghost" style={{ width: 18, height: 18 }} onClick={() => setCollapsed((c) => (c.includes(st) ? c.filter((x) => x !== st) : [...c, st]))} aria-label={isCol ? 'Expandir' : 'Recolher'}>{isCol ? '▸' : '▾'}</button></td>
                        <td className="bp-s g2"><b>{st}</b> <span className="muted">{supplierOf(st)}</span></td>
                        <td className="bp-s g3 r">{n1(s.avgRat, 2)}</td><td className="bp-s g4 r">{n1(s.share)}</td><td className="bp-s g5 r" /><td className="bp-s g6 r">{s.spots ? Math.round(s.aff) : ''}</td>
                        <td className="bp-s g7 r">{s.gross ? `desc. ${n1((1 - s.net / s.gross) * 100)}%` : ''}</td>
                        <td colSpan={days.length} className="bcp-ch-info">
                          {t.neg ? <span className={'pill ' + (t.neg.status === 'Fechado' ? 'good' : 'warn')}>{t.neg.year} · {t.neg.status}</span> : <span className="pill neutral">sem negociação</span>}
                          <span>bónus {t.bonus}% · cob. {n1(reach)}% · CPR {s.grp ? eur(s.cpr) : '—'}{t.cprG ? <> (garantido {eur(t.cprG)}{s.grp && s.cpr > t.cprG ? <b style={{ color: 'var(--bad)' }}> acima</b> : null})</> : null}</span>
                        </td>
                        <td className="r num"><b>{s.spots || ''}</b></td><td className="r num"><b>{s.grp ? n1(s.grp) : ''}</b></td><td className="r num"><b>{s.net ? eur(s.net) : ''}</b></td>
                      </tr>
                      {!isCol && catalogue[st].filter((b) => showAll || selected.includes(b.id) || Object.keys(spots).some((k) => k.startsWith(b.id + '|'))).map((b) => {
                        const m = breakMetrics(b, target, days[0] ?? start);
                        const cellN = (d: string) => copies.reduce((a, c) => a + (spots[`${b.id}|${d}|${c.id}`] ?? 0), 0);
                        const rowN = days.reduce((a, d) => a + cellN(d), 0);
                        const rowGrp = days.reduce((a, d) => a + breakMetrics(b, target, d).rat * cellN(d), 0);
                        const rowNet = rows.filter((r) => r.b.id === b.id).reduce((a, r) => a + r.net, 0);
                        return (
                          <tr key={b.id} className={b.prime ? 'prime' : ''}>
                            <td className="bp-s g1 num">{b.time}</td>
                            <td className="bp-s g2"><span className="mono muted">{b.code}</span> {b.programme}</td>
                            <td className="bp-s g3 r num">{n1(m.rat, 2)}</td><td className="bp-s g4 r num">{n1(m.share)}</td><td className="bp-s g5 r num">{Math.round(m.aud000)}</td><td className="bp-s g6 r num">{Math.round(m.affinity)}</td>
                            <td className="bp-s g7 r num" title={`Desconto: ${discOf(st, b.daypart)}%`}>{eur(b.price30 * durationIndex(active?.duration ?? 30))}</td>
                            {days.map((d) => {
                              const n = cellN(d);
                              const dt = new Date(d + 'T00:00:00');
                              const detail = copies.filter((c) => spots[`${b.id}|${d}|${c.id}`]).map((c) => `${spots[`${b.id}|${d}|${c.id}`]}× ${c.name}`).join(', ');
                              return (
                                <td key={d} className={'bp-cell' + (n ? ' on' : '') + (dt.getDay() === 0 || dt.getDay() === 6 ? ' we' : '')} title={`${st} ${b.code} ${b.time} · ${dt.toLocaleDateString('pt-PT')}${detail ? ' · ' + detail : ''}`}>
                                  <input className="cal-in" inputMode="numeric" aria-label={`Spots ${st} ${b.time} ${d}`} value={spots[`${b.id}|${d}|${active.id}`] || ''}
                                    placeholder={n ? String(n) : ''}
                                    onChange={(e) => { const v = Math.max(0, Math.min(9, Number(e.target.value.replace(/\D/g, '').slice(-1)) || 0)); setSpots((s0) => { const c = { ...s0 }; const k = `${b.id}|${d}|${active.id}`; if (v) c[k] = v; else delete c[k]; return c; }); }}
                                    onKeyDown={(e) => { if (e.key === 'ArrowUp') { e.preventDefault(); bump(`${b.id}|${d}|${active.id}`, 1); } if (e.key === 'ArrowDown') { e.preventDefault(); bump(`${b.id}|${d}|${active.id}`, -1); } }} />
                                </td>
                              );
                            })}
                            <td className="r num">{rowN || ''}</td><td className="r num">{rowGrp ? n1(rowGrp) : ''}</td><td className="r num">{rowNet ? eur(rowNet) : ''}</td>
                          </tr>
                        );
                      })}
                    </Fragment>
                  );
                })}</tbody>
              </table>
            )}

          </div>
        )}

        {step === 'summary' && (
          <div className="bcp-planview">
            <div className="bcp-rank-bar">
              <div className="seg" style={{ alignSelf: 'flex-end' }}>
                {([['costs', 'Custos e métricas'], ['list', 'Lista de spots']] as [View, string][]).map(([k, l]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>)}
              </div>
              <div className="row" style={{ marginLeft: 'auto', alignSelf: 'flex-end' }}>
                <button className="btn" onClick={() => setStep('calendar')}><ArrowLeft size={14} />Calendário</button>
              </div>
            </div>
            {view === 'costs' && (
              <div className="bcp-sum">
                <section className="card"><div className="card-h"><h2>Por {media === 'TV' ? 'canal' : 'rádio'}</h2><span className="sub">custos, audiências e cumprimento da negociação</span></div>
                  <div className="card-b" tabIndex={0} role="region" aria-label="Tabela" style={{ overflowX: 'auto' }}><table className="tbl bcp-compact bcp-list">
                <thead><tr>
                  <th>{media === 'TV' ? 'Canal' : 'Rádio'}</th><th>Fornecedor</th><th>Negociação</th><th className="r">Spots</th><th className="r">GRP pagos</th><th className="r">Bónus</th><th className="r">GRP</th><th className="r">GRP 30"</th>
                  <th className="r">Cob. 1+</th><th className="r">OTS</th><th className="r">Rat% méd.</th><th className="r">Shr% méd.</th><th className="r">Afin.</th><th className="r">% Prime</th><th className="r">Contactos (000)</th>
                  <th className="r">Bruto</th><th className="r">Desc.</th><th className="r">Líquido</th><th className="r">CPR</th><th className="r">CPR garantido</th><th className="r">CPM</th><th className="r">Share invest.</th>
                </tr></thead>
                <tbody>{byStation.map(({ st, s, reach }) => {
                  const t = terms[st];
                  return (
                    <tr key={st}>
                      <td><b>{st}</b></td><td>{supplierOf(st)}</td><td>{t.neg ? <span className={'pill ' + (t.neg.status === 'Fechado' ? 'good' : 'warn')}>{t.neg.year} · {t.neg.status}</span> : <span className="muted">—</span>}</td>
                      <td className="r">{s.spots}</td><td className="r">{n1(s.paid)}</td><td className="r">{n1(s.bonus)}</td><td className="r"><b>{n1(s.grp)}</b></td><td className="r">{n1(s.grp30)}</td>
                      <td className="r">{n1(reach)}%</td><td className="r">{reach ? n1(s.grp / reach, 2) : '—'}</td><td className="r">{n1(s.avgRat, 2)}</td><td className="r">{n1(s.share)}</td><td className="r">{s.spots ? Math.round(s.aff) : '—'}</td>
                      <td className="r">{Math.round(s.prime)}%</td><td className="r">{Math.round(s.contacts).toLocaleString('pt-PT')}</td><td className="r">{eur(s.gross)}</td><td className="r">{s.gross ? `${n1((1 - s.net / s.gross) * 100)}%` : '—'}</td>
                      <td className="r"><b>{eur(s.net)}</b></td><td className="r" style={{ color: t.cprG && s.grp && s.cpr > t.cprG ? 'var(--bad)' : undefined }}>{s.grp ? eur(s.cpr) : '—'}</td><td className="r">{t.cprG ? eur(t.cprG) : '—'}</td>
                      <td className="r">{s.contacts ? `${n1(s.cpm, 2)} €` : '—'}</td><td className="r">{tot.net ? Math.round((s.net / tot.net) * 100) : 0}%</td>
                    </tr>
                  );
                })}</tbody>
                <tfoot><tr>
                  <td colSpan={3}>Total {media}</td><td className="r">{tot.spots}</td><td className="r">{n1(tot.paid)}</td><td className="r">{n1(tot.bonus)}</td><td className="r">{n1(tot.grp)}</td><td className="r">{n1(tot.grp30)}</td>
                  <td className="r">{n1(tot.reach)}%</td><td className="r">{n1(tot.ots, 2)}</td><td className="r">{n1(tot.avgRat, 2)}</td><td /><td className="r">{Math.round(tot.aff)}</td><td className="r">{Math.round(tot.primePct)}%</td>
                  <td className="r">{Math.round(tot.contacts).toLocaleString('pt-PT')}</td><td className="r">{eur(tot.gross)}</td><td className="r">{tot.gross ? `${n1((1 - tot.net / tot.gross) * 100)}%` : '—'}</td><td className="r">{eur(tot.net)}</td><td className="r">{tot.grp ? eur(tot.cpr) : '—'}</td><td /><td className="r">{tot.contacts ? `${n1(tot.cpm, 2)} €` : '—'}</td><td className="r">100%</td>
                </tr></tfoot>
              </table></div></section>
                <div className="bcp-sum-grid">
                  <section className="card"><div className="card-h"><h2>Por faixa horária</h2></div><div className="card-b">
                    <table className="tbl bcp-compact"><thead><tr><th>Faixa</th><th className="r">Spots</th><th className="r">GRP</th><th className="r">% GRP</th><th className="r">Líquido</th><th className="r">% invest.</th><th className="r">CPR</th></tr></thead>
                      <tbody>{groups((r) => r.b.daypart).map((g) => <tr key={g.k}><td><span className={'dp-tag dp-' + g.k.replace(/\W/g, '')}>{g.k}</span></td><td className="r">{g.spots}</td><td className="r">{n1(g.grp)}</td><td className="r">{tot.paid ? Math.round((g.grp / tot.paid) * 100) : 0}%</td><td className="r">{eur(g.net)}</td><td className="r">{tot.net ? Math.round((g.net / tot.net) * 100) : 0}%</td><td className="r">{g.grp ? eur(g.net / g.grp) : '—'}</td></tr>)}</tbody></table>
                  </div></section>
                  <section className="card"><div className="card-h"><h2>Por semana</h2></div><div className="card-b">
                    <table className="tbl bcp-compact"><thead><tr><th>Semana</th><th className="r">Spots</th><th className="r">GRP</th><th className="r">Cob. acumulada</th><th className="r">Líquido</th><th className="r">CPR</th></tr></thead>
                      <tbody>{weeks.map((w) => { const rs = rows.filter((r) => r.date >= w.start && r.date <= w.end); const sp = rs.reduce((a, r) => a + r.n, 0); const g = rs.reduce((a, r) => a + r.rat * r.n, 0); const nt = rs.reduce((a, r) => a + r.net, 0); const cum = rows.filter((r) => r.date <= w.end).reduce((a, r) => a + r.rat * r.n, 0); return <tr key={w.start}><td>Semana {w.i} <span className="muted">· {w.label}</span></td><td className="r">{sp}</td><td className="r">{n1(g)}</td><td className="r">{n1(reachFromGrp(cum, media))}%</td><td className="r">{eur(nt)}</td><td className="r">{g ? eur(nt / g) : '—'}</td></tr>; })}</tbody></table>
                  </div></section>
                  <section className="card"><div className="card-h"><h2>Por spot</h2></div><div className="card-b">
                    <table className="tbl bcp-compact"><thead><tr><th>Spot</th><th className="r">Dur.</th><th className="r">Spots</th><th className="r">GRP</th><th className="r">GRP 30"</th><th className="r">Líquido</th><th className="r">CPR</th></tr></thead>
                      <tbody>{copies.map((c) => { const rs = rows.filter((r) => r.copy.id === c.id); const g = rs.reduce((a, r) => a + r.rat * r.n, 0); const nt = rs.reduce((a, r) => a + r.net, 0); return <tr key={c.id}><td>{c.name}</td><td className="r">{c.duration}"</td><td className="r">{rs.reduce((a, r) => a + r.n, 0)}</td><td className="r">{n1(g)}</td><td className="r">{n1(g * c.duration / 30)}</td><td className="r">{eur(nt)}</td><td className="r">{g ? eur(nt / g) : '—'}</td></tr>; })}</tbody></table>
                  </div></section>
                  <section className="card"><div className="card-h"><h2>Frequência</h2><span className="sub">cobertura por nº de contactos</span></div><div className="card-b">
                    <div className="bc-freq">{frequencyDistribution(tot.reach, tot.grp).map((d) => <div key={d.k}><div className="bc-bar"><i style={{ height: `${Math.max(2, d.reach)}%` }} /></div><span className="num">{Math.round(d.reach)}%</span><small>{d.k}+</small></div>)}</div>
                  </div></section>
                </div>
              </div>
            )}
            {view === 'list' && (
              <table className="tbl bcp-compact bcp-list">
                <thead><tr>
                  <th>Data</th><th>Dia</th><th>{media === 'TV' ? 'Canal' : 'Rádio'}</th><th>Break</th><th>Hora</th><th>Programa</th><th>Faixa</th><th>Spot</th><th className="r">Dur.</th><th className="r">Qt.</th>
                  <th className="r">Rat%</th><th className="r">Rat% I4+</th><th className="r">Shr%</th><th className="r">000</th><th className="r">Afin.</th><th className="r">GRP</th><th className="r">Contactos (000)</th>
                  <th className="r">Preço tabela</th><th className="r">Desc.</th><th className="r">Líquido</th><th className="r">CPR</th><th className="r">CPM</th>
                </tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.b.id + r.date + r.copy.id}>
                    <td className="num">{r.date.split('-').reverse().join('/')}</td><td>{WD_LONG[new Date(r.date + 'T00:00:00').getDay()]}</td><td>{r.b.station}</td>
                    <td className="mono">{r.b.code}</td><td className="num">{r.b.time}</td><td>{r.b.programme}</td><td>{r.b.daypart}</td><td>{r.copy.name}</td><td className="r">{r.copy.duration}"</td><td className="r">{r.n}</td>
                    <td className="r">{n1(r.rat, 2)}</td><td className="r">{n1(r.ratU, 2)}</td><td className="r">{n1(r.share)}</td><td className="r">{Math.round(r.aud)}</td><td className="r">{Math.round(r.aff)}</td>
                    <td className="r">{n1(r.rat * r.n)}</td><td className="r">{Math.round(r.aud * r.n)}</td><td className="r">{eur(r.gross)}</td><td className="r">{r.disc}%</td><td className="r"><b>{eur(r.net)}</b></td>
                    <td className="r">{eur(r.net / (r.rat * r.n))}</td><td className="r">{n1(r.net / (r.aud * r.n), 2)} €</td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={22}><div className="empty small">Sem inserções. Escolha breaks no Ranking ou clique na grelha.</div></td></tr>}
                </tbody>
                {rows.length > 0 && <tfoot><tr>
                  <td colSpan={9}>Total</td><td className="r">{tot.spots}</td><td className="r">{n1(tot.avgRat, 2)}</td><td /><td /><td /><td className="r">{Math.round(tot.aff)}</td>
                  <td className="r">{n1(tot.paid)}</td><td className="r">{Math.round((tot.paid / 100) * universe)}</td><td className="r">{eur(tot.gross)}</td><td /><td className="r">{eur(tot.net)}</td><td className="r">{eur(tot.cpr)}</td><td className="r">{n1(tot.cpm, 2)} €</td>
                </tr></tfoot>}
              </table>
            )}

          </div>
        )}
      </div>

      <footer className="bp-foot">
        {step === 'setup' ? (
          <>
            <span className="small" style={{ color: setupProblems.length ? 'var(--warn)' : 'var(--ink-3)' }}>{setupProblems.length ? `Falta: ${setupProblems.join(', ')}.` : 'Configuração completa. Siga para o ranking para escolher os breaks.'}</span>
            <div className="row" style={{ marginLeft: 'auto' }}>
              <button className="btn" onClick={onClose}>Cancelar</button>
              <button className="btn primary" disabled={setupProblems.length > 0} onClick={() => { setActiveCopy(copies[0].id); setStep('ranking'); }}>Continuar para o ranking<ArrowRight size={14} /></button>
            </div>
          </>
        ) : (
          <>
            <span className="small muted">{step === 'ranking' ? 'Escolha os breaks na tabela ou no mapa; depois abra o calendário (ou insira já N spots por dia nos dias escolhidos).' : step === 'calendar' ? 'Escreva o nº de spots em cada célula para o spot em edição (↑/↓ soma ou tira 1).' : 'Resumo de custos e métricas do plano.'} CPR = líquido ÷ GRP (com bónus) · CPM = líquido por mil contactos.</span>
            <div className="row" style={{ marginLeft: 'auto' }}>
              <button className="btn" onClick={onClose}>Cancelar</button>
              <button className="btn primary" onClick={apply}><Check size={14} />Aplicar ao plano ({byStation.filter((x) => x.s.spots).length} {media === 'TV' ? 'canais' : 'rádios'})</button>
            </div>
          </>
        )}
      </footer>
    </div>
  );
}
