import { useMemo, useState } from 'react';
import { AlertTriangle, Search } from 'lucide-react';
import { useStore } from '../store/store';
import { elapsedShare, today } from '../domain/billing';
import { compact, eur, fmt, shortDate } from '../ui/format';
import type { PlanLine, ProgStatus, ProgrammaticInfo } from '../domain/types';

export const PROG_STATUSES: ProgStatus[] = ['Por configurar', 'Deal pedido', 'Em configuração', 'Live', 'Pausado', 'Terminado'];
const TONE: Record<ProgStatus, string> = { 'Por configurar': 'neutral', 'Deal pedido': 'warn', 'Em configuração': 'warn', Live: 'good', Pausado: 'bad', Terminado: 'neutral' };
const DEAL_TYPES = ['Open auction', 'PMP', 'PG'] as const;

/** Programmatic lines: bought in a DSP (channel Programmatic). */
export const isProgrammatic = (l: PlanLine) => l.media === 'Digital' && (l.channel === 'Programmatic' || /dv360|trade desk|xandr|adform|amazon dsp/i.test(l.platform));

/** Status when nothing was set yet: from the campaign dates. */
const defaultStatus = (l: PlanLine, day: string): ProgStatus => (l.end < day ? 'Terminado' : l.start <= day ? 'Live' : 'Por configurar');

/**
 * Programmatic: every DSP line of the agency, with its deal (open auction, PMP or programmatic
 * guaranteed), the setup status and the pacing (spend so far against the plan).
 */
export default function ProgrammaticSpace() {
  const clients = useStore((s) => s.clients);
  const campaigns = useStore((s) => s.campaigns);
  const lines = useStore((s) => s.lines);
  const update = useStore((s) => s.updateLine);
  const openCampaign = useStore((s) => s.openCampaign);
  const day = today();
  const [q, setQ] = useState('');
  const [clientId, setClientId] = useState('');
  const [status, setStatus] = useState('');
  const [onlyRisk, setOnlyRisk] = useState(false);

  const rows = useMemo(() => lines.filter(isProgrammatic).map((l) => {
    const c = campaigns.find((x) => x.id === l.campaignId);
    const st = l.prog?.status ?? defaultStatus(l, day);
    const share = elapsedShare(l.start, l.end, day);
    const planned = (l.values.net ?? 0) * share;
    const spent = l.actual?.spend;
    const pacing = planned > 0 && spent !== undefined ? spent / planned : undefined;
    const risk = (st === 'Live' && pacing !== undefined && (pacing < 0.85 || pacing > 1.15)) || (st !== 'Live' && st !== 'Terminado' && l.start <= day);
    return { l, c, client: clients.find((x) => x.id === c?.clientId), st, share, planned, spent, pacing, risk };
  }).filter((r) => r.c && (!clientId || r.c.clientId === clientId) && (!status || r.st === status) && (!onlyRisk || r.risk)
    && (!q || `${r.c.number} ${r.c.name} ${r.l.platform} ${r.l.format} ${r.l.prog?.dealId ?? ''}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => Number(b.risk) - Number(a.risk) || a.l.start.localeCompare(b.l.start)), [lines, campaigns, clients, day, clientId, status, onlyRisk, q]);

  const all = lines.filter(isProgrammatic);
  const live = rows.filter((r) => r.st === 'Live').length;
  const toSetup = rows.filter((r) => r.st === 'Por configurar' || r.st === 'Deal pedido' || r.st === 'Em configuração').length;
  const set = (l: PlanLine, p: Partial<ProgrammaticInfo>) => update(l.id, { prog: { ...(l.prog ?? {}), ...p } });

  return (
    <>
      <div className="page-head"><div><h1>Programmatic</h1><p>Linhas compradas em DSP de todos os clientes: deals, configuração e ritmo de entrega</p></div></div>
      <div className="kpis" style={{ marginBottom: 14 }}>
        <div className="kpi hero"><div className="k">Linhas programmatic</div><div className="v">{rows.length}</div><div className="d">{all.length} na agência</div></div>
        <div className="kpi"><div className="k">Live</div><div className="v">{live}</div><div className="d">a entregar</div></div>
        <div className="kpi"><div className="k">Por configurar</div><div className="v">{toSetup}</div><div className="d">deal ou line item por fazer</div></div>
        <div className="kpi"><div className="k">Com alerta</div><div className="v" style={{ color: rows.some((r) => r.risk) ? 'var(--warn)' : undefined }}>{rows.filter((r) => r.risk).length}</div><div className="d">ritmo fora de ±15% ou atraso na configuração</div></div>
        <div className="kpi"><div className="k">Investimento líquido</div><div className="v">{eur(rows.reduce((a, r) => a + (r.l.values.net ?? 0), 0))}</div><div className="d">{compact(rows.reduce((a, r) => a + (r.l.values.impressions ?? 0), 0))} impressões planeadas</div></div>
      </div>
      <div className="row" style={{ gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 320 }}><Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--ink-3)' }} /><input className="input" style={{ paddingLeft: 30 }} placeholder="Campanha, DSP, formato, deal ID…" aria-label="Procurar linhas programmatic" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="select" style={{ width: 'auto' }} aria-label="Cliente" value={clientId} onChange={(e) => setClientId(e.target.value)}><option value="">Todos os clientes</option>{[...clients].sort((a, b) => a.name.localeCompare(b.name, 'pt')).map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}</select>
        <select className="select" style={{ width: 'auto' }} aria-label="Estado" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todos os estados</option>{PROG_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={onlyRisk} onChange={(e) => setOnlyRisk(e.target.checked)} />Só com alerta</label>
      </div>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Linhas programmatic">
        <table className="tbl">
          <thead><tr><th>Campanha</th><th>DSP · formato</th><th>Período</th><th>Tipo de deal</th><th>Deal ID</th><th>Estado</th><th className="r">Líquido</th><th style={{ minWidth: 150 }}>Ritmo</th></tr></thead>
          <tbody>
            {rows.map(({ l, c, client, st, share, planned, spent, pacing, risk }) => (
              <tr key={l.id}>
                <td><button className="link" onClick={() => openCampaign(c!.id, 'insertions')}><b style={{ fontWeight: 600 }}>{c!.number} · {c!.name}</b></button><div className="small muted">{client?.name}</div></td>
                <td><b style={{ fontWeight: 600 }}>{l.platform}</b><div className="small muted">{l.format}{l.buyType ? ` · ${l.buyType}` : ''}</div></td>
                <td className="small">{shortDate(l.start)} – {shortDate(l.end)}</td>
                <td><select className="select" style={{ width: 'auto', height: 28 }} aria-label={`Tipo de deal de ${l.platform} ${l.format}`} value={l.prog?.dealType ?? ''} onChange={(e) => set(l, { dealType: (e.target.value || undefined) as ProgrammaticInfo['dealType'] })}><option value="">—</option>{DEAL_TYPES.map((d) => <option key={d}>{d}</option>)}</select></td>
                <td><input className="input mono" style={{ height: 28, width: 130 }} aria-label={`Deal ID de ${l.platform} ${l.format}`} placeholder={l.prog?.dealType === 'Open auction' ? 'não se aplica' : 'ID do deal'} value={l.prog?.dealId ?? ''} onChange={(e) => set(l, { dealId: e.target.value || undefined })} /></td>
                <td><select className={'select pill-select ' + TONE[st]} style={{ width: 'auto', height: 28 }} aria-label={`Estado de ${l.platform} ${l.format}`} value={st} onChange={(e) => set(l, { status: e.target.value as ProgStatus })}>{PROG_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></td>
                <td className="r">{eur(l.values.net)}</td>
                <td>
                  {st === 'Live' || st === 'Terminado' ? (
                    pacing !== undefined ? <>
                      <div className="meter" style={{ margin: 0 }}><i style={{ width: `${Math.min(100, pacing * 100)}%`, background: risk ? 'var(--warn)' : 'var(--good)' }} /></div>
                      <span className="small muted">{fmt(pacing * 100, 'pct')} do previsto · {eur(spent)} de {eur(planned)}</span>{risk && <span className="pill warn" style={{ marginLeft: 6 }}><AlertTriangle size={11} />{pacing < 1 ? 'abaixo' : 'acima'}</span>}
                    </> : <span className="small muted">{Math.round(share * 100)}% do período · sem valores reais</span>
                  ) : risk ? <span className="pill warn"><AlertTriangle size={11} />já devia estar live</span> : <span className="small muted">começa a {shortDate(l.start)}</span>}
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={8} className="muted small">{all.length ? 'Nenhuma linha para estes filtros.' : 'Ainda não há linhas programmatic (canal Programmatic ou DSP como o DV360).'}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
