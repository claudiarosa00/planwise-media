import { useMemo } from 'react';
import { ArrowRight, CalendarDays, Check, CircleDot, FileSignature, KanbanSquare, PackageOpen, Wallet } from 'lucide-react';
import { useStore } from '../store/store';
import { campaignStages, currentStage, type Stage, type StageId } from '../domain/lifecycle';
import { aggregate } from '../engine/calc';
import { mediaColor } from '../domain/media';
import { orderOfLine } from '../domain/orders';
import { isOverdue } from '../domain/tasks';
import { today } from '../domain/billing';
import { spacesFor } from '../domain/teams';
import { BarList } from '../ui/charts';
import { eur, shortDate } from '../ui/format';
import type { Campaign, PlanLine } from '../domain/types';

/** Campaign dashboard: where the campaign is in its life, what comes next, and the key numbers. */
export default function CampaignDashboard({ campaign, lines }: { campaign: Campaign; lines: PlanLine[] }) {
  const client = useStore((s) => s.clients.find((c) => c.id === campaign.clientId));
  const pms = useStore((s) => s.pms);
  const orders = useStore((s) => s.orders);
  const billing = useStore((s) => s.billing);
  const tasks = useStore((s) => s.tasks.filter((t) => t.campaignId === campaign.id));
  const me = useStore((s) => s.users.find((u) => u.id === s.currentUserId));
  const setTab = useStore((s) => s.setCampaignTab);
  const go = useStore((s) => s.go);
  const openTasks = useStore((s) => s.openTasks);
  const stages = useMemo(() => campaignStages(campaign, { client, lines, pms, orders, billing }), [campaign, client, lines, pms, orders, billing]);
  const now = currentStage(stages);
  const t = useMemo(() => aggregate(lines), [lines]);
  const day = today();
  const doneCount = stages.filter((s) => s.state === 'done').length;
  const campPms = pms.filter((p) => p.campaignId === campaign.id);
  const withOp = lines.filter((l) => orderOfLine(orders, l.id)).length;
  const openTasks_ = tasks.filter((x) => x.status !== 'Concluído');
  const late = openTasks_.filter((x) => isOverdue(x, day));
  const daysTo = Math.round((Date.parse(campaign.start) - Date.parse(day)) / 864e5);
  const daysLeft = Math.round((Date.parse(campaign.end) - Date.parse(day)) / 864e5);
  const byMedia = [...new Set(lines.map((l) => l.media))].map((m) => ({ label: m, value: lines.filter((l) => l.media === m).reduce((a, l) => a + (l.values.total ?? 0), 0) })).sort((a, b) => b.value - a.value);

  // where each stage is done
  const act: Record<StageId, { label: string; run: () => void } | undefined> = {
    briefing: { label: 'Registar o briefing', run: () => setTab('general') },
    debrief: { label: 'Escrever e enviar o debrief', run: () => setTab('general') },
    plan: { label: 'Construir o plano', run: () => setTab('insertions') },
    materials: campPms[0] ? { label: 'Abrir o pedido de materiais', run: () => useStore.getState().openPM(campPms[0].id) } : { label: 'Criar o pedido de materiais', run: () => useStore.getState().createPMFromPlan(campaign.id) },
    orders: { label: 'Exportar e enviar as OPs', run: () => { useStore.setState({ insView: 'orders' }); setTab('insertions'); } },
    implementation: spacesFor(me).some((s) => s.id === 'adops') ? { label: 'Ver no Programmatic & AdOps', run: () => go('team-adops') } : { label: 'Ver as OPs', run: () => { useStore.setState({ insView: 'orders' }); setTab('insertions'); } },
    reporting: { label: 'Abrir o reporting', run: () => setTab('tracking') },
    billing: { label: 'Ver a faturação do cliente', run: () => go('billing') },
  };
  const next = act[now.id];

  return (
    <div className="stack" style={{ gap: 16 }}>
      <section className="card">
        <div className="card-h"><h2>Ciclo da campanha</h2><span className="sub">{doneCount} de {stages.length} fases concluídas</span></div>
        <div className="card-b">
          <ol className="lifecycle" aria-label="Fases da campanha">
            {stages.map((s, i) => <StageItem key={s.id} s={s} n={i + 1} current={s.id === now.id && s.state !== 'done'} onClick={act[s.id]?.run} />)}
          </ol>
          {now.state !== 'done' && next && (
            <div className="next-step">
              <div><div className="small muted">Próximo passo · {now.label}</div><b>{next.label}</b><div className="small muted">{now.detail}</div></div>
              <button className="btn primary" onClick={next.run}>{next.label}<ArrowRight size={14} /></button>
            </div>
          )}
        </div>
      </section>

      <div className="kpis">
        <div className="kpi hero"><div className="k">Investimento planeado</div><div className="v">{eur(t.total)}</div><div className="d">{campaign.budget ? `${Math.round((t.total / campaign.budget) * 100)}% do budget de ${eur(campaign.budget)}` : 'sem budget definido'}</div></div>
        <div className="kpi"><div className="k"><CalendarDays size={12} style={{ verticalAlign: -1 }} /> Período</div><div className="v" style={{ fontSize: 18 }}>{shortDate(campaign.start)} – {shortDate(campaign.end)}</div><div className="d">{daysTo > 0 ? `começa daqui a ${daysTo} dias` : daysLeft >= 0 ? `em curso · faltam ${daysLeft} dias` : 'terminada'}</div></div>
        <div className="kpi"><div className="k"><FileSignature size={12} style={{ verticalAlign: -1 }} /> OPs</div><div className="v">{withOp}/{lines.length}</div><div className="d">formatos com OP emitida</div></div>
        <div className="kpi"><div className="k"><PackageOpen size={12} style={{ verticalAlign: -1 }} /> Materiais</div><div className="v" style={{ fontSize: 18 }}>{campPms[0]?.status ?? (campaign.traffic?.materialsReceived ? 'Recebidos' : 'Por pedir')}</div><div className="d">{campPms[0] ? `${campPms[0].ref} · ${campPms[0].items.length} formatos` : campaign.traffic?.materialsReceived ? 'registado no envio para a AdOps' : 'sem pedido no CSBuilder'}</div></div>
        <div className="kpi"><div className="k"><KanbanSquare size={12} style={{ verticalAlign: -1 }} /> Tarefas</div><div className="v">{openTasks_.length}</div><div className="d" style={{ color: late.length ? 'var(--bad)' : undefined }}>{late.length ? `${late.length} atrasadas` : 'em aberto · nenhuma atrasada'}</div></div>
      </div>

      <div className="grid">
        <div className="card span-6"><div className="card-h"><h2>Investimento por meio</h2></div><div className="card-b">{byMedia.length ? <BarList data={byMedia} colorOf={mediaColor} /> : <p className="muted small">Ainda sem inserções. <button className="link" onClick={() => setTab('insertions')}>Construir o plano</button></p>}</div></div>
        <div className="card span-6">
          <div className="card-h"><h2>Tarefas da campanha</h2><button className="btn sm ghost" style={{ marginLeft: 'auto' }} onClick={() => openTasks(campaign.id)}>Abrir no Workflow</button></div>
          <div className="card-b stack" style={{ gap: 6 }}>
            {openTasks_.sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9')).slice(0, 6).map((x) => (
              <div key={x.id} className="row small" style={{ gap: 8, flexWrap: 'nowrap' }}>
                <span className="mono muted">{x.key}</span><span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.title}</span>
                <span className={isOverdue(x, day) ? '' : 'muted'} style={{ color: isOverdue(x, day) ? 'var(--bad)' : undefined, whiteSpace: 'nowrap' }}>{x.due ? shortDate(x.due) : 'sem prazo'}</span>
              </div>
            ))}
            {!openTasks_.length && <p className="muted small" style={{ margin: 0 }}>Sem tarefas em aberto.</p>}
          </div>
        </div>
      </div>
      <div className="small muted"><Wallet size={12} style={{ verticalAlign: -1 }} /> Plano construído por si: as inserções, as OPs e as exportações estão nos separadores Plano e Resumo & exportação.</div>
    </div>
  );
}

function StageItem({ s, n, current, onClick }: { s: Stage; n: number; current: boolean; onClick?: () => void }) {
  return (
    <li className={'lc-stage ' + s.state + (current ? ' current' : '')}>
      <button onClick={onClick} disabled={!onClick} aria-current={current ? 'step' : undefined} title={s.detail}>
        <span className="lc-dot">{s.state === 'done' ? <Check size={13} /> : s.state === 'doing' ? <CircleDot size={13} /> : n}</span>
        <span className="lc-label">{s.label}</span>
        <span className="lc-detail">{s.detail}</span>
      </button>
    </li>
  );
}

