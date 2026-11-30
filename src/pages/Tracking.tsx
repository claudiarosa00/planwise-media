import { useState } from 'react';
import { useStore } from '../store/store';
import { pacing, today, type Pacing } from '../domain/billing';
import { ALL_MEDIA, mediaColor } from '../domain/media';
import { eur, fmt, parseNum, shortDate } from '../ui/format';
import type { Campaign, LineActuals, PlanLine } from '../domain/types';

const PACE_CLS: Record<Pacing, string> = { 'Não iniciada': '', 'Sem dados': 'warn', 'Em linha': 'good', Abaixo: 'bad', Acima: 'warn', Concluída: 'good' };

/** The delivery KPIs followed for each medium. */
const KPIS: Record<string, { k: keyof LineActuals & keyof PlanLine['values']; label: string }[]> = {
  Digital: [{ k: 'impressions', label: 'Impressões' }, { k: 'clicks', label: 'Cliques' }, { k: 'views', label: 'Views' }, { k: 'leads', label: 'Leads' }],
  TV: [{ k: 'grp', label: 'GRP' }, { k: 'insertions', label: 'Spots' }],
  Rádio: [{ k: 'grp', label: 'GRP' }, { k: 'insertions', label: 'Spots' }],
  Imprensa: [{ k: 'insertions', label: 'Inserções' }],
  Exterior: [{ k: 'insertions', label: 'Faces' }, { k: 'impressions', label: 'Impressões' }],
  Cinema: [{ k: 'insertions', label: 'Semanas' }],
};

function NumIn({ value, onCommit, label, dec = 0 }: { value?: number; onCommit: (v: number | undefined) => void; label: string; dec?: number }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input className="input num track-in" inputMode="decimal" aria-label={label} placeholder="—"
      value={text ?? (value === undefined ? '' : fmt(value, dec ? 'dec' : 'int'))}
      onFocus={() => setText(value === undefined ? '' : String(value))}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => { const v = text === null || text.trim() === '' ? undefined : parseNum(text); if (text !== null && v !== value) onCommit(v); setText(null); }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setText(null); (e.target as HTMLInputElement).blur(); } }} />
  );
}

/** Acompanhamento: delivered figures per insertion against the plan, with pacing. */
export default function Tracking({ campaign, lines }: { campaign: Campaign; lines: PlanLine[] }) {
  const setActual = useStore((s) => s.setActual);
  const users = useStore((s) => s.users);
  const day = today();
  const media = ALL_MEDIA.filter((m) => lines.some((l) => l.media === m));
  const [tab, setTab] = useState(media[0] ?? 'Digital');
  const shown = lines.filter((l) => l.media === tab);
  const planned = lines.reduce((a, l) => a + (l.values.net ?? 0), 0);
  const real = lines.reduce((a, l) => a + (l.actual?.spend ?? 0), 0);
  const expected = lines.reduce((a, l) => a + (l.values.net ?? 0) * pacing(l, day).elapsed, 0);
  const alerts = lines.filter((l) => ['Abaixo', 'Acima'].includes(pacing(l, day).status)).length;
  const kpis = KPIS[tab] ?? [];
  const last = lines.map((l) => l.actual?.updatedAt).filter(Boolean).sort().pop();
  const lastBy = lines.find((l) => l.actual?.updatedAt === last)?.actual?.updatedBy;

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="kpis">
        <div className="kpi hero"><div className="k">Executado</div><div className="v">{eur(real)}</div><div className="d">{planned ? fmt((real / planned) * 100, 'pct') : '—'} do planeado ({eur(planned)})</div></div>
        <div className="kpi"><div className="k">Esperado à data</div><div className="v">{eur(expected)}</div><div className="d">pro rata aos dias decorridos · {shortDate(day)}</div></div>
        <div className="kpi"><div className="k">Desvio</div><div className="v" style={{ color: expected && Math.abs(real / expected - 1) > 0.1 ? 'var(--bad)' : undefined }}>{expected ? fmt((real / expected - 1) * 100, 'pct') : '—'}</div><div className="d">executado face ao esperado</div></div>
        <div className="kpi"><div className="k">Inserções com alerta</div><div className="v">{alerts}</div><div className="d">abaixo ou acima do ritmo</div></div>
        <div className="kpi"><div className="k">Última atualização</div><div className="v" style={{ fontSize: 15 }}>{last ? shortDate(last.slice(0, 10)) : '—'}</div><div className="d">{lastBy ? users.find((u) => u.id === lastBy)?.name : 'sem dados reais'}</div></div>
      </div>

      <div className="media-tabs" role="tablist" aria-label="Meio">
        {media.map((m) => <button key={m} role="tab" aria-selected={tab === m} className={tab === m ? 'on' : ''} onClick={() => setTab(m)}><i className="dot" style={{ background: mediaColor(m) }} />{m}</button>)}
      </div>

      <div className="tbl-wrap" tabIndex={0} role="region" aria-label={`Acompanhamento ${tab}`}>
        <table className="tbl track-tbl">
          <thead>
            <tr>
              <th>Suporte · formato</th><th>Período</th><th className="r">Tempo</th>
              <th className="r">Planeado</th><th className="r">Executado (€)</th><th className="r">Execução</th><th>Ritmo</th>
              {kpis.map((k) => <th key={k.k} className="r">{k.label}<div className="small muted" style={{ fontWeight: 500 }}>real / plano</div></th>)}
            </tr>
          </thead>
          <tbody>
            {shown.map((l) => {
              const p = pacing(l, day);
              return (
                <tr key={l.id}>
                  <td><b style={{ fontWeight: 600 }}>{l.platform}</b> <span className="muted">· {l.format}</span><div className="small muted">{l.channel} · {l.supplier}</div></td>
                  <td className="small">{shortDate(l.start)} – {shortDate(l.end)}</td>
                  <td className="r"><div className="meter" style={{ margin: 0, width: 60, marginLeft: 'auto' }}><i style={{ width: `${p.elapsed * 100}%` }} /></div><span className="small muted">{Math.round(p.elapsed * 100)}%</span></td>
                  <td className="r">{eur(l.values.net)}</td>
                  <td className="r"><NumIn label={`Executado ${l.platform} ${l.format}`} value={l.actual?.spend} onCommit={(spend) => setActual(l.id, { spend })} /></td>
                  <td className="r">{p.execution !== undefined ? fmt(p.execution * 100, 'pct') : '—'}</td>
                  <td><span className={'pill ' + PACE_CLS[p.status]}>{p.status}</span></td>
                  {kpis.map((k) => (
                    <td key={k.k} className="r">
                      <NumIn label={`${k.label} ${l.platform} ${l.format}`} dec={k.k === 'grp' ? 1 : 0} value={l.actual?.[k.k] as number | undefined} onCommit={(v) => setActual(l.id, { [k.k]: v })} />
                      <div className="small muted">{l.values[k.k] !== undefined ? fmt(l.values[k.k], k.k === 'grp' ? 'dec' : 'int') : '—'}</div>
                    </td>
                  ))}
                </tr>
              );
            })}
            {shown.length === 0 && <tr><td colSpan={7 + kpis.length}><div className="empty small">Sem inserções neste meio.</div></td></tr>}
          </tbody>
        </table>
      </div>
      <p className="small muted">Introduza os valores reais à medida que a campanha corre (relatórios das plataformas, Yumi, certificados dos fornecedores). O ritmo compara o executado com o planeado proporcional aos dias decorridos: abaixo de 90% ou acima de 110% gera alerta. Campanha: {campaign.name}.</p>
    </div>
  );
}
