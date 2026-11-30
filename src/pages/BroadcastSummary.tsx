import { useMemo } from 'react';
import { useStore } from '../store/store';
import { breakTotals, combinedReach, frequencyDistribution, TARGETS } from '../domain/audiences';
import { findNegotiation, negotiationUsage } from '../domain/negotiations';
import { broadcastEval } from '../domain/broadcastEval';
import { eur, fmt, decN } from '../ui/format';
import type { Campaign, PlanLine } from '../domain/types';

/**
 * Consolidated TV or Radio plan across channels/stations: combined reach, frequency
 * distribution, channel share and where each supplier stands against its negotiation.
 */
export default function BroadcastSummary({ campaign, lines, media }: { campaign: Campaign; lines: PlanLine[]; media: 'TV' | 'Rádio' }) {
  const go = useStore((s) => s.go);
  const negotiations = useStore((s) => s.negotiations);
  const allCampaigns = useStore((s) => s.campaigns);
  const allLines = useStore((s) => s.lines);
  const s = useMemo(() => {
    const per = lines.map((l) => ({ l, t: breakTotals(l) }));
    const grp = lines.reduce((a, l) => a + (l.values.grp ?? 0), 0);
    const bonus = per.reduce((a, x) => a + x.t.bonusGrp, 0);
    const prime = per.reduce((a, x) => a + x.t.primeGrp, 0);
    const net = lines.reduce((a, l) => a + (l.values.net ?? 0), 0);
    const spots = lines.reduce((a, l) => a + (l.values.insertions ?? 0), 0);
    const reach = combinedReach(lines.map((l) => l.values.reachPct ?? 0), grp, lines[0]?.media);
    const dist = frequencyDistribution(reach, grp);
    const targets = [...new Set(lines.map((l) => l.breakPlan?.target).filter(Boolean))] as string[];
    const byChannel = [...new Set(lines.map((l) => l.platform))].map((p) => ({ p, grp: lines.filter((l) => l.platform === p).reduce((a, l) => a + (l.values.grp ?? 0), 0), net: lines.filter((l) => l.platform === p).reduce((a, l) => a + (l.values.net ?? 0), 0) }));
    return { grp, bonus, prime, net, spots, reach, dist, targets, byChannel };
  }, [lines]);
  const ev = useMemo(() => broadcastEval(lines), [lines]);
  const year = Number(campaign.start.slice(0, 4));
  const stations = [...new Set(lines.map((l) => l.platform))];
  const maxGrp = Math.max(1, ...s.byChannel.map((c) => c.grp));

  return (
    <div className="card bc-summary">
      <div className="card-h">
        <h2>Plano de {media} consolidado</h2>
        <span className="sub">{s.targets.map((t) => TARGETS.find((x) => x.id === t)?.label).join(', ') || 'sem target definido'} · cobertura combinada entre {media === 'TV' ? 'canais' : 'estações'}</span>
      </div>
      <div className="card-b bc-grid">
        <div className="bc-kpis">
          <div><span>Spots</span><b>{fmt(s.spots, 'int')}</b></div>
          <div><span>GRP</span><b>{fmt(s.grp, 'dec')}</b>{s.bonus > 0 && <em>{fmt(s.bonus, 'dec')} de bónus</em>}</div>
          <div><span>Universo do target</span><b>{fmt(ev.universe, 'int')}</b><em>{ev.targetLabel}</em></div>
          <div><span>Indivíduos contactados</span><b>{fmt(ev.contacted, 'int')}</b><em>cobertura 1+ {fmt(s.reach, 'pct')}</em></div>
          <div><span>OTS</span><b>{s.reach ? decN(s.grp / s.reach, 2) : '—'}</b></div>
          <div><span>Cobertura 3+</span><b>{fmt(s.dist[2]?.reach, 'pct')}</b></div>
          <div><span>% Prime</span><b>{s.grp ? Math.round((s.prime / s.grp) * 100) : 0}%</b></div>
          <div><span>Líquido</span><b>{eur(s.net)}</b></div>
          <div><span>CPP médio</span><b>{s.grp ? eur(s.net / s.grp) : '—'}</b></div>
        </div>
        <div>
          <div className="ov-label">Distribuição de frequência</div>
          <div className="bc-freq">
            {s.dist.map((d) => (
              <div key={d.k} title={`${d.k}+ contactos: ${decN(d.reach, 1)}%`}>
                <div className="bc-bar"><i style={{ height: `${Math.max(2, d.reach)}%` }} /></div>
                <span className="num">{Math.round(d.reach)}%</span><small>{d.k}+</small>
              </div>
            ))}
          </div>
        </div>
        <div>
          <div className="ov-label">GRP por {media === 'TV' ? 'canal' : 'estação'}</div>
          <div className="bars" style={{ marginTop: 8 }}>
            {s.byChannel.map((c) => (
              <div className="bar-row" key={c.p}>
                <span className="lab">{c.p}</span>
                <span className="val">{fmt(c.grp, 'dec')}<small>{s.grp ? Math.round((c.grp / s.grp) * 100) : 0}%</small></span>
                <span className="track"><span className="fillbar" style={{ width: `${(c.grp / maxGrp) * 100}%`, background: 'var(--s2)', display: 'block' }} /></span>
              </div>
            ))}
          </div>
        </div>
        <div>
          <div className="ov-label">Negociações {year}</div>
          <div className="stack" style={{ gap: 6, marginTop: 8 }}>
            {stations.map((sup) => {
              const n = findNegotiation(negotiations, campaign.clientId, year, media, sup);
              if (!n) return <div key={sup} className="small muted">{sup}: sem acordo registado</div>;
              const u = negotiationUsage(n, allCampaigns, allLines);
              return (
                <button key={sup} className="bc-neg" onClick={() => go('negotiations')} title="Abrir negociações">
                  <span><b>{sup}</b> <span className={'pill ' + (n.status === 'Fechado' ? 'good' : 'warn')}>{n.status}</span></span>
                  <span className="small muted">desc. {u.effectiveDiscount}% · bónus {n.bonusPct}% · {Math.round(u.consumption * 100)}% do compromisso</span>
                  <span className="meter" style={{ margin: 0 }}><i style={{ width: `${Math.min(100, u.consumption * 100)}%` }} /></span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
