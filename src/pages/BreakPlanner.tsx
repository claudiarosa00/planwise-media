import { useEffect, useMemo, useState } from 'react';
import { Eraser, Sparkles, X } from 'lucide-react';
import { useStore } from '../store/store';
import { breaksFor, breakTotals, durationIndex, ratingOf, suggestBreakPlan, TARGETS } from '../domain/audiences';
import { effectiveTerms, findNegotiation, negotiationUsage, spotDiscount } from '../domain/negotiations';
import { eur, fmt } from '../ui/format';
import type { BreakPlan, PlanLine } from '../domain/types';

const WD = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * Yumi-style break grid for one TV/Radio insertion: rows are breaks (time, programme,
 * daypart, rating, rate-card price), columns are the days of the insertion. Click a cell
 * to add a spot, right-click (or Alt+click) to remove. Totals update live.
 */
export default function BreakPlanner({ line, onClose }: { line: PlanLine; onClose: () => void }) {
  const apply = useStore((s) => s.applyBreakPlan);
  const notify = useStore((s) => s.notify);
  const [target, setTarget] = useState(line.breakPlan?.target ?? 'A25-54');
  const [spots, setSpots] = useState<Record<string, number>>(line.breakPlan?.spots ?? {});
  const [duration, setDuration] = useState(line.duration ?? (line.media === 'TV' ? 30 : 20));
  const [discount, setDiscount] = useState(line.values.discountPct ?? 0);
  const [budget, setBudget] = useState(Math.round(line.values.net ?? 0));
  const [bonus, setBonus] = useState(line.breakPlan?.bonusPct ?? 0);
  const [prefPct, setPrefPct] = useState(line.breakPlan?.prefPct ?? 0);
  // negotiated terms for this client × year × medium × supplier
  const campaign = useStore((s) => s.campaigns.find((c) => c.id === line.campaignId));
  const negotiations = useStore((s) => s.negotiations);
  const allCampaigns = useStore((s) => s.campaigns);
  const allLines = useStore((s) => s.lines);
  const neg = campaign ? findNegotiation(negotiations, campaign.clientId, Number(line.start.slice(0, 4)), line.media, line.supplier) : undefined;
  const terms = useMemo(() => (neg ? effectiveTerms(neg, negotiationUsage(neg, allCampaigns, allLines)) : undefined), [neg, allCampaigns, allLines]);
  const surcharge = neg?.positionSurchargePct ?? 15;
  const breaks = useMemo(() => breaksFor(line.platform, line.media), [line.platform, line.media]);
  // channel × daypart discounts of the agreement, weighted by the gross of the spots placed
  const weightedDiscount = () => {
    if (!terms) return discount;
    let g = 0, nt = 0;
    for (const [k, n] of Object.entries(spots)) {
      const b = breaks.find((x) => x.id === k.split('|')[0]);
      if (!b || !n) continue;
      const d = spotDiscount(neg, line.platform, b.daypart, terms.tierExtra, terms.discount);
      g += b.price30 * n; nt += b.price30 * n * (1 - d / 100);
    }
    return g ? Math.round((1 - nt / g) * 1000) / 10 : terms.discount;
  };
  const applied = terms && discount === weightedDiscount() && bonus === terms.bonusPct;

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);

  const days = useMemo(() => {
    const out: string[] = [];
    for (let d = new Date(line.start + 'T00:00:00'); d <= new Date(line.end + 'T00:00:00'); d.setDate(d.getDate() + 1)) out.push(isoOf(d));
    return out;
  }, [line.start, line.end]);
  const plan: BreakPlan = { target, spots, bonusPct: bonus, prefPct, prefSurcharge: surcharge, negotiationId: neg?.id };
  const t = breakTotals({ ...line, duration, breakPlan: plan });
  const net = t.gross * (1 - discount / 100);
  const di = durationIndex(duration);
  const universe = TARGETS.find((x) => x.id === target)!.universe;
  const dayparts = [...new Set(breaks.map((b) => b.daypart))];
  const grpByDaypart = dayparts.map((dp) => ({
    dp, grp: Object.entries(spots).reduce((a, [k, n]) => { const [id, date] = k.split('|'); const b = breaks.find((x) => x.id === id); return b && b.daypart === dp ? a + ratingOf(b, target, date) * n : a; }, 0),
  }));

  const bump = (k: string, delta: number) => setSpots((s) => { const n = Math.max(0, (s[k] ?? 0) + delta); const c = { ...s }; if (n) c[k] = n; else delete c[k]; return c; });
  const fillRow = (id: string) => setSpots((s) => { const c = { ...s }; days.forEach((d) => { c[`${id}|${d}`] = Math.max(1, c[`${id}|${d}`] ?? 0); }); return c; });
  const clearRow = (id: string) => setSpots((s) => Object.fromEntries(Object.entries(s).filter(([k]) => !k.startsWith(id + '|'))));
  const rowSpots = (id: string) => days.reduce((a, d) => a + (spots[`${id}|${d}`] ?? 0), 0);
  const rowGrp = (id: string) => { const b = breaks.find((x) => x.id === id)!; return days.reduce((a, d) => a + ratingOf(b, target, d) * (spots[`${id}|${d}`] ?? 0), 0); };
  const dayGrp = (d: string) => breaks.reduce((a, b) => a + ratingOf(b, target, d) * (spots[`${b.id}|${d}`] ?? 0), 0);

  return (
    <div className="bp-overlay" role="dialog" aria-label="Planeador de breaks">
      <header className="bp-head">
        <div style={{ minWidth: 0 }}>
          <div className="small muted">Planeador de breaks · {line.media} · audiências ilustrativas (substituíveis por importação Yumi)</div>
          <h2>{line.platform} — {line.format}</h2>
        </div>
        <div className="bp-controls">
          <label className="field"><span>Target</span>
            <select className="select" value={target} onChange={(e) => setTarget(e.target.value)}>{TARGETS.map((x) => <option key={x.id} value={x.id}>{x.label} ({x.universe.toLocaleString('pt-PT')} mil)</option>)}</select>
          </label>
          <label className="field"><span>Duração (s)</span><input className="input num" type="number" min={5} max={90} value={duration} onChange={(e) => setDuration(Number(e.target.value) || 30)} style={{ width: 80 }} /></label>
          <label className="field"><span>Desconto %</span><input className="input num" type="number" min={0} max={95} value={discount} onChange={(e) => setDiscount(Number(e.target.value) || 0)} style={{ width: 80 }} /></label>
          <label className="field"><span>Bónus GRP %</span><input className="input num" type="number" min={0} max={50} value={bonus} onChange={(e) => setBonus(Number(e.target.value) || 0)} style={{ width: 72 }} /></label>
          <label className="field"><span>Posição pref. %</span><input className="input num" type="number" min={0} max={100} value={prefPct} onChange={(e) => setPrefPct(Number(e.target.value) || 0)} style={{ width: 72 }} title={`% de spots em 1.ª/última posição do break (+${surcharge}% de custo)`} /></label>
          <label className="field"><span>Budget líquido (€)</span><input className="input num" type="number" min={0} step={1000} value={budget} onChange={(e) => setBudget(Number(e.target.value) || 0)} style={{ width: 120 }} /></label>
          <button className="btn" title="Distribui spots pelos breaks com melhor custo por ponto até atingir o budget" onClick={() => setSpots(suggestBreakPlan({ ...line, duration }, target, budget, discount).spots)}><Sparkles size={14} />Sugerir plano</button>
          <button className="btn" onClick={() => setSpots({})}><Eraser size={14} />Limpar</button>
        </div>
        <button className="btn icon ghost" onClick={onClose} aria-label="Fechar"><X size={18} /></button>
      </header>

      <div className={'bp-neg' + (neg ? '' : ' none')}>
        {neg && terms ? (
          <>
            <span className={'pill ' + (neg.status === 'Fechado' ? 'good' : 'warn')}>{neg.status}</span>
            <span>Acordo {neg.supplier} {neg.year}: desconto {Object.keys(neg.discountMatrix?.[line.platform] ?? {}).length ? <>por faixa horária (média ponderada <b>{weightedDiscount()}%</b>)</> : <>efetivo <b>{terms.discount}%</b></>} · bónus <b>{terms.bonusPct}%</b> GRP · posição pref. +{neg.positionSurchargePct}%{terms.cppGuaranteed ? <> · CPP garantido <b>{eur(terms.cppGuaranteed)}</b></> : null}</span>
            {applied ? <span className="small" style={{ color: 'var(--good)', marginLeft: 'auto' }}>Condições aplicadas</span>
              : <button className="btn sm primary" style={{ marginLeft: 'auto' }} onClick={() => { setDiscount(weightedDiscount()); setBonus(terms.bonusPct); }}>Aplicar condições negociadas</button>}
          </>
        ) : <span>Sem acordo registado com {line.supplier} para {line.start.slice(0, 4)}. Pode criar um em Negociações TV & Rádio.</span>}
      </div>

      <div className="bp-kpis">
        <div><span>Spots</span><b>{t.spots}</b></div>
        <div><span>GRP (pagos + bónus)</span><b>{fmt(t.grp, 'dec')}</b>{t.bonusGrp > 0 && <em className="bp-sub">{fmt(t.paidGrp, 'dec')} + {fmt(t.bonusGrp, 'dec')}</em>}</div>
        <div><span>Cobertura</span><b>{fmt(t.reach, 'pct')}</b></div>
        <div><span>OTS (freq.)</span><b>{t.frequency ? t.frequency.toFixed(2).replace('.', ',') : '—'}</b></div>
        <div><span>Contactos</span><b>{Math.round(t.impacts).toLocaleString('pt-PT')} mil</b></div>
        <div><span>% Prime</span><b>{t.grp ? Math.round((t.primeGrp / t.grp) * 100) : 0}%</b></div>
        <div><span>Bruto tabela</span><b>{eur(t.gross)}</b></div>
        <div><span>Líquido</span><b style={{ color: budget && net > budget * 1.02 ? 'var(--bad)' : 'var(--accent)' }}>{eur(net)}</b></div>
        <div><span>CPP líquido</span><b style={{ color: terms?.cppGuaranteed && t.grp && net / t.grp > terms.cppGuaranteed ? 'var(--bad)' : undefined }}>{t.grp ? eur(net / t.grp) : '—'}</b>{terms?.cppGuaranteed ? <em className="bp-sub">garantido {eur(terms.cppGuaranteed)}</em> : null}</div>
        <div className="bp-dp">
          {grpByDaypart.map(({ dp, grp }) => <span key={dp} title={`${dp}: ${grp.toFixed(1)} GRP`} style={{ flex: grp || 0.0001 }} className={'dp-' + dp.replace(/\W/g, '')} />)}
        </div>
      </div>

      <div className="bp-grid-wrap">
        <table className="bp-grid">
          <thead>
            <tr>
              <th className="bp-s c1">Hora</th><th className="bp-s c2">Programa / break</th><th className="bp-s c3">Daypart</th>
              <th className="bp-s c4 r">Rat %</th><th className="bp-s c5 r">000</th><th className="bp-s c6 r">Preço {duration}s</th>
              {days.map((d) => { const dt = new Date(d + 'T00:00:00'); const we = dt.getDay() === 0 || dt.getDay() === 6; return (
                <th key={d} className={'bp-day' + (we ? ' we' : '') + (dt.getDate() === 1 ? ' m1' : '')} title={dt.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}>
                  <span>{WD[dt.getDay()]}</span>{dt.getDate()}
                </th>
              ); })}
              <th className="r">Spots</th><th className="r">GRP</th><th><span className="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {breaks.map((b) => {
              const r = ratingOf(b, target, days[0] ?? line.start);
              return (
                <tr key={b.id} className={b.prime ? 'prime' : ''}>
                  <td className="bp-s c1 num">{b.time}</td>
                  <td className="bp-s c2">{b.programme}</td>
                  <td className="bp-s c3"><span className={'dp-tag dp-' + b.daypart.replace(/\W/g, '')}>{b.daypart}</span></td>
                  <td className="bp-s c4 r num">{r.toFixed(2).replace('.', ',')}</td>
                  <td className="bp-s c5 r num">{Math.round((r / 100) * universe)}</td>
                  <td className="bp-s c6 r num">{eur(b.price30 * di)}</td>
                  {days.map((d) => {
                    const k = `${b.id}|${d}`;
                    const n = spots[k] ?? 0;
                    const dt = new Date(d + 'T00:00:00');
                    return (
                      <td key={d} className={'bp-cell' + (n ? ' on' : '') + (dt.getDay() === 0 || dt.getDay() === 6 ? ' we' : '')}
                        onClick={(e) => bump(k, e.altKey ? -1 : 1)} onContextMenu={(e) => { e.preventDefault(); bump(k, -1); }}
                        title={`${b.time} ${b.programme} · ${dt.toLocaleDateString('pt-PT')} · rat ${ratingOf(b, target, d).toFixed(2)}%`}>
                        {n || ''}
                      </td>
                    );
                  })}
                  <td className="r num"><b>{rowSpots(b.id) || ''}</b></td>
                  <td className="r num">{rowGrp(b.id) ? rowGrp(b.id).toFixed(1).replace('.', ',') : ''}</td>
                  <td className="bp-rowtools">
                    <button className="btn sm ghost" onClick={() => fillRow(b.id)} title="1 spot por dia neste break">1/dia</button>
                    <button className="btn sm ghost" onClick={() => clearRow(b.id)} title="Limpar break">×</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td className="bp-s c1" /><td className="bp-s c2"><b>GRP por dia</b></td><td className="bp-s c3" /><td className="bp-s c4" /><td className="bp-s c5" /><td className="bp-s c6" />
              {days.map((d) => <td key={d} className="bp-day-tot num">{dayGrp(d) ? Math.round(dayGrp(d)) : ''}</td>)}
              <td className="r num"><b>{t.spots}</b></td><td className="r num"><b>{t.grp.toFixed(1).replace('.', ',')}</b></td><td />
            </tr>
          </tfoot>
        </table>
      </div>

      <footer className="bp-foot">
        <span className="small muted">Clique numa célula para adicionar um spot · botão direito (ou Alt+clique) para retirar. Cobertura estimada por curva de GRP; os ratings variam por target, daypart e fim de semana.</span>
        <div className="row" style={{ marginLeft: 'auto' }}>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" onClick={() => { apply(line.id, plan, duration, discount); notify(`Plano de breaks aplicado: ${t.spots} spots · ${t.grp.toFixed(0)} GRP`); onClose(); }}>Aplicar à inserção</button>
        </div>
      </footer>
    </div>
  );
}
