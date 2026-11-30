import { useMemo, useState } from 'react';
import { useStore } from '../store/store';
import { isOverdue, PRIORITY_CLS } from '../domain/tasks';
import { campaignReport } from '../domain/reporting';
import { today } from '../domain/billing';
import { TRAFFIC_CLS, trafficOf } from '../domain/teams';
import { eur, shortDate } from '../ui/format';
import { rowKeys } from '../ui/common';
import type { CampaignStatus } from '../domain/types';

const PIPE: CampaignStatus[] = ['Rascunho', 'Em aprovação', 'Aprovada', 'Em curso', 'Terminada'];

/**
 * Media space (media planners, accounts and team leaders): every campaign of the agency by
 * stage, the team's workload, my tasks across clients and the campaigns that need attention.
 */
export default function MediaSpace() {
  const campaigns = useStore((s) => s.campaigns);
  const lines = useStore((s) => s.lines);
  const clients = useStore((s) => s.clients);
  const tasks = useStore((s) => s.tasks);
  const users = useStore((s) => s.users);
  const pos = useStore((s) => s.pos);
  const me = useStore((s) => s.currentUserId);
  const openCampaign = useStore((s) => s.openCampaign);
  const openTasks = useStore((s) => s.openTasks);
  const [tab, setTab] = useState<'pipeline' | 'team' | 'mine' | 'alerts'>('pipeline');
  const [clientId, setClientId] = useState('');
  const day = today();
  const cs = campaigns.filter((c) => !clientId || c.clientId === clientId);
  const net = (id: string) => lines.filter((l) => l.campaignId === id).reduce((a, l) => a + (l.values.total ?? 0), 0);
  const clientName = (id: string) => clients.find((c) => c.id === id)?.name ?? '';
  const open = (c: { id: string; clientId: string }) => { useStore.setState({ activeClientId: c.clientId, space: 'clients' }); openCampaign(c.id); };

  // campaigns running now with pacing alerts
  const alerts = useMemo(() => campaigns.filter((c) => c.start <= day && c.end >= day).map((c) => {
    const rep = campaignReport(lines.filter((l) => l.campaignId === c.id), day);
    return { c, rep };
  }).filter((x) => x.rep.alerts > 0), [campaigns, lines, day]);
  const media = users.filter((u) => ['Media planner', 'Account', 'Team Leader', 'Negociação', 'Research'].includes(u.role ?? ''));
  const mine = tasks.filter((t) => t.assigneeId === me && t.status !== 'Concluído').sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'));
  const pendingPos = pos.filter((p) => p.status === 'Pedida ao cliente');

  return (
    <>
      <div className="page-head"><div><h1>Media</h1></div></div>
      <div className="kpis" style={{ marginBottom: 14 }}>
        <div className="kpi hero"><div className="k">Campanhas a decorrer</div><div className="v">{campaigns.filter((c) => c.status === 'Em curso').length}</div><div className="d">{eur(campaigns.filter((c) => c.status === 'Em curso').reduce((a, c) => a + net(c.id), 0))} em media</div></div>
        <div className="kpi"><div className="k">Em planeamento</div><div className="v">{campaigns.filter((c) => c.status === 'Rascunho' || c.status === 'Em aprovação').length}</div><div className="d">rascunho ou em aprovação</div></div>
        <div className="kpi"><div className="k">Tarefas atrasadas</div><div className="v" style={{ color: tasks.some((t) => isOverdue(t, day)) ? 'var(--bad)' : undefined }}>{tasks.filter((t) => isOverdue(t, day)).length}</div><div className="d">em todos os clientes</div></div>
        <div className="kpi"><div className="k">Alertas de ritmo</div><div className="v">{alerts.reduce((a, x) => a + x.rep.alerts, 0)}</div><div className="d">{alerts.length} campanhas a decorrer</div></div>
        <div className="kpi"><div className="k">POs por receber</div><div className="v">{pendingPos.length}</div><div className="d">pedidas ao cliente</div></div>
      </div>
      <div className="tabs" role="tablist">
        {([['pipeline', 'Pipeline de campanhas'], ['team', 'Equipa'], ['mine', `As minhas tarefas (${mine.length})`], ['alerts', 'Alertas']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>

      {tab === 'pipeline' && (
        <>
          <div className="row" style={{ marginBottom: 12 }}>
            <select className="select" style={{ width: 'auto' }} aria-label="Cliente" value={clientId} onChange={(e) => setClientId(e.target.value)}><option value="">Todos os clientes</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}</select>
          </div>
          <div className="kanban kanban-5">
            {PIPE.map((st) => {
              const col = cs.filter((c) => c.status === st).sort((a, b) => a.start.localeCompare(b.start));
              return (
                <section key={st} className="kanban-col" aria-label={`${st} (${col.length})`}>
                  <header><b>{st}</b><span className="small muted">{col.length}</span></header>
                  <div className="kanban-cards">
                    {col.map((c) => {
                      const t = trafficOf(c);
                      const hasDig = lines.some((l) => l.campaignId === c.id && l.media === 'Digital');
                      const openT = tasks.filter((x) => x.campaignId === c.id && x.status !== 'Concluído').length;
                      return (
                        <div key={c.id} role="button" className="task-card" style={{ cursor: 'pointer' }} onClick={() => open(c)} {...rowKeys(() => open(c))}>
                          <span className="small muted">{clientName(c.clientId)} · {c.brand}</span>
                          <div className="task-title">{c.number} · {c.name}</div>
                          <div className="row small" style={{ gap: 8 }}>
                            <span className="muted">{shortDate(c.start)} – {shortDate(c.end)}</span>
                            <span style={{ marginLeft: 'auto' }}><b>{eur(net(c.id))}</b></span>
                          </div>
                          <div className="row small" style={{ gap: 6 }}>
                            {hasDig && <span className={'pill ' + TRAFFIC_CLS[t.status]} title="Estado do trafficking digital">AdOps: {t.status}</span>}
                            {openT > 0 && <span className="muted">{openT} tarefas</span>}
                          </div>
                        </div>
                      );
                    })}
                    {col.length === 0 && <div className="small muted kanban-empty">Sem campanhas</div>}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}

      {tab === 'team' && (
        <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Carga de trabalho da equipa">
          <table className="tbl">
            <thead><tr><th>Pessoa</th><th>Função</th><th className="r">Tarefas em aberto</th><th className="r">Atrasadas</th><th className="r">Próximos 7 dias</th><th>Próximo prazo</th><th style={{ minWidth: 160 }}>Carga</th></tr></thead>
            <tbody>{media.map((u) => {
              const ts = tasks.filter((t) => t.assigneeId === u.id && t.status !== 'Concluído');
              const late = ts.filter((t) => isOverdue(t, day)).length;
              const week = ts.filter((t) => t.due && t.due >= day && t.due <= new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)).length;
              const next = ts.filter((t) => t.due && t.due >= day).sort((a, b) => a.due!.localeCompare(b.due!))[0];
              const max = Math.max(1, ...media.map((x) => tasks.filter((t) => t.assigneeId === x.id && t.status !== 'Concluído').length));
              return (
                <tr key={u.id}>
                  <td><span className="row" style={{ gap: 8, flexWrap: 'nowrap' }}><span className="avatar">{u.initials}</span><b style={{ fontWeight: 600 }}>{u.name}</b></span></td>
                  <td className="small">{u.role}</td>
                  <td className="r">{ts.length}</td>
                  <td className="r" style={{ color: late ? 'var(--bad)' : undefined }}>{late}</td>
                  <td className="r">{week}</td>
                  <td className="small">{next ? `${shortDate(next.due!)} · ${next.title}` : '—'}</td>
                  <td><div className="meter" style={{ margin: 0 }}><i style={{ width: `${(ts.length / max) * 100}%`, background: late ? 'var(--bad)' : undefined }} /></div></td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}

      {tab === 'mine' && (
        <div className="tbl-wrap" tabIndex={0} role="region" aria-label="As minhas tarefas">
          <table className="tbl">
            <thead><tr><th>Chave</th><th>Tarefa</th><th>Cliente</th><th>Campanha</th><th>Prioridade</th><th>Estado</th><th>Prazo</th></tr></thead>
            <tbody>{mine.map((t) => (
              <tr key={t.id} className="clickable" onClick={() => { useStore.setState({ activeClientId: t.clientId, space: 'clients' }); openTasks(t.campaignId); }} {...rowKeys(() => { useStore.setState({ activeClientId: t.clientId, space: 'clients' }); openTasks(t.campaignId); })}>
                <td className="mono small">{t.key}</td><td><b style={{ fontWeight: 600 }}>{t.title}</b></td><td className="small">{clientName(t.clientId)}</td>
                <td className="small">{campaigns.find((c) => c.id === t.campaignId)?.name ?? '—'}</td>
                <td><span className={'pill ' + PRIORITY_CLS[t.priority]}>{t.priority}</span></td><td className="small">{t.status}</td>
                <td>{t.due ? <span className={'pill ' + (isOverdue(t, day) ? 'bad' : '')}>{shortDate(t.due)}</span> : '—'}</td>
              </tr>
            ))}
              {mine.length === 0 && <tr><td colSpan={7}><div className="empty"><h3>Sem tarefas em aberto</h3></div></td></tr>}</tbody>
          </table>
        </div>
      )}

      {tab === 'alerts' && (
        <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Alertas de ritmo">
          <table className="tbl">
            <thead><tr><th>Cliente</th><th>Campanha</th><th className="r">Real</th><th className="r">Esperado à data</th><th>Inserções com alerta</th></tr></thead>
            <tbody>{alerts.map(({ c, rep }) => (
              <tr key={c.id} className="clickable" onClick={() => { useStore.setState({ activeClientId: c.clientId, space: 'clients' }); openCampaign(c.id, 'tracking'); }} {...rowKeys(() => { useStore.setState({ activeClientId: c.clientId, space: 'clients' }); openCampaign(c.id, 'tracking'); })}>
                <td className="small">{clientName(c.clientId)}</td><td><b style={{ fontWeight: 600 }}>{c.number} · {c.name}</b></td>
                <td className="r">{eur(rep.total.real.spend)}</td><td className="r">{eur(rep.total.expected.spend)}</td>
                <td className="small">{rep.byMedia.flatMap((m) => m.lines.filter((l) => l.status === 'Abaixo' || l.status === 'Acima').map((l) => `${l.line.platform} (${l.status.toLowerCase()})`)).join(', ')}</td>
              </tr>
            ))}
              {alerts.length === 0 && <tr><td colSpan={5}><div className="empty"><h3>Sem alertas</h3>As campanhas a decorrer estão em linha com o planeado.</div></td></tr>}</tbody>
          </table>
        </div>
      )}
    </>
  );
}
