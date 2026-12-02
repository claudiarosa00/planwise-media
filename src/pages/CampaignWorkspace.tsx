import { useMemo, useState } from 'react';
import CampaignDashboard from './CampaignDashboard';
import BriefDebrief from './BriefDebrief';
import { campaignStages, currentStage } from '../domain/lifecycle';
import { Check, Copy, Trash2, KanbanSquare, Send } from 'lucide-react';
import { useActive, useStore, type CampaignTab } from '../store/store';
import { TRAFFIC_CLS, trafficOf } from '../domain/teams';
import { ConfirmButton } from '../ui/common';
import CampaignGeneral, { campaignMissing } from './CampaignGeneral';
import Insertions from './Insertions';
import CampaignNamings from './CampaignNamings';
import Reports from './Reports';
import Tracking from './Tracking';
import { useCampaignTree } from './NamingBrowser';
import TeamAvatars from './TeamAvatars';


export default function CampaignWorkspace() {
  const { campaign, lines } = useActive();
  const tab = useStore((s) => s.campaignTab);
  const setTab = useStore((s) => s.setCampaignTab);
  const openTasks = useStore((s) => s.openTasks);
  const setTraffic = useStore((s) => s.setTraffic);
  const notify = useStore((s) => s.notify);
  const me = useStore((s) => s.currentUserId);
  const openCount = useStore((s) => s.tasks.filter((t) => t.campaignId === s.activeCampaignId && t.status !== 'Concluído').length);
  const openCampaign = useStore((s) => s.openCampaign);
  const duplicate = useStore((s) => s.duplicateCampaign);
  const del = useStore((s) => s.deleteCampaign);
  const go = useStore((s) => s.go);
  const tree = useCampaignTree(campaign);
  const hasDigital = lines.some((l) => l.media === 'Digital');
  const traffic = campaign ? trafficOf(campaign) : { status: 'Em planeamento' as const, log: [] };
  const [selected, setSelected] = useState<string | null>(null);
  const insView = useStore((s) => s.insView);
  const setInsView = (v: 'form' | 'grid' | 'structure' | 'orders') => useStore.setState({ insView: v });
  const client = useStore((s) => s.clients.find((c) => c.id === campaign?.clientId));
  const pms = useStore((s) => s.pms);
  const orders = useStore((s) => s.orders);
  const billing = useStore((s) => s.billing);
  const stages = useMemo(() => (campaign ? campaignStages(campaign, { client, lines, pms, orders, billing }) : []), [campaign, client, lines, pms, orders, billing]);
  const stage = stages.length ? currentStage(stages) : undefined;
  const briefDone = stages.slice(0, 2).every((x) => x.state === 'done');

  if (!campaign) {
    return <div className="empty"><h3>Escolha uma campanha</h3><p>Selecione uma campanha na barra lateral ou crie uma nova.</p><button className="btn" onClick={() => go('client-campaigns')}>Ver campanhas do cliente</button></div>;
  }
  const missing = campaignMissing(campaign);
  const nErr = tree ? new Set(tree.issues.filter((i) => i.severity === 'error').map((i) => i.nodeId)).size : 0;
  const steps: { id: CampaignTab; label: string; done: boolean; meta: string; locked?: boolean }[] = [
    { id: 'dashboard', label: 'Dashboard', done: false, meta: stage && stage.state !== 'done' ? stage.label : '' },
    { id: 'general', label: 'Briefing & Debrief', done: missing.length === 0 && briefDone, meta: missing.length ? `falta ${missing.length}` : '' },
    { id: 'insertions', label: 'Plano', done: lines.length > 0, meta: lines.length ? `${lines.length} inserções` : '', locked: missing.length > 0 && lines.length === 0 },
    { id: 'namings', label: 'Namings', done: lines.length > 0 && nErr === 0, meta: nErr ? `${nErr} erro(s)` : '' },
    { id: 'summary', label: 'Resumo & exportação', done: false, meta: '' },
    { id: 'tracking', label: 'Reporting', done: false, meta: '' },
  ];

  return (
    <div className="workspace">
      <div className="ws-head">
        <div style={{ minWidth: 0 }}>
          <div className="crumbs small muted">
            <button className="link" onClick={() => go('client-campaigns')}>{campaign.client}</button> › {campaign.brand} · <b className="num" style={{ color: 'var(--ink-2)' }}>Nº {campaign.number}</b> · <span className="mono">{campaign.code || 'sem código'}</span>
          </div>
          <h1>{campaign.name || 'Nova campanha'}</h1>
        </div>
        <div className="row" style={{ marginLeft: 'auto' }}>
          <TeamAvatars campaign={campaign} />
          {hasDigital && (traffic.status === 'Em planeamento'
            ? <button className="btn sm" title="Os materiais digitais foram recebidos: a campanha passa para a equipa de Programmatic & AdOps" onClick={() => { setTraffic(campaign.id, { status: 'Para trafficar', materialsReceived: true, requestedAt: new Date().toISOString(), requestedBy: me }, 'Materiais recebidos. Enviado para trafficking.'); notify('Campanha enviada para a equipa de Programmatic & AdOps'); }}><Send size={13} />Materiais recebidos · enviar para AdOps</button>
            : <span className={'pill ' + TRAFFIC_CLS[traffic.status]} title="Estado do trafficking digital (equipa de Programmatic & AdOps)">AdOps: {traffic.status}</span>)}
          <button className="btn sm" onClick={() => openTasks(campaign.id)}><KanbanSquare size={13} />Tarefas{openCount ? ` (${openCount})` : ''}</button>
          <button className="btn sm" onClick={() => openCampaign(duplicate(campaign.id), 'general')}><Copy size={13} />Duplicar</button>
          <ConfirmButton label="Eliminar campanha?" onConfirm={() => del(campaign.id)}><Trash2 size={13} />Eliminar</ConfirmButton>
        </div>
      </div>

      <nav className="stepper" aria-label="Passos da campanha">
        {steps.map((s, i) => (
          <button key={s.id} className={'step' + (tab === s.id ? ' on' : '') + (s.done ? ' done' : '')} disabled={s.locked}
            title={s.locked ? 'Complete o briefing primeiro (marca, nome, código, budget e datas)' : undefined} onClick={() => setTab(s.id)} aria-current={tab === s.id ? 'step' : undefined}>
            <span className="step-n">{s.done ? <Check size={12} /> : i + 1}</span>
            <span className="step-l">{s.label}</span>
            {s.meta && <span className="step-m">{s.meta}</span>}
          </button>
        ))}
      </nav>

      <div className="ws-body">
        {tab === 'dashboard' && <CampaignDashboard campaign={campaign} lines={lines} />}
        {tab === 'general' && <BriefDebrief campaign={campaign} />}
        {tab === 'general' && <CampaignGeneral campaign={campaign} lines={lines} tree={tree} />}
        {tab === 'insertions' && <Insertions campaign={campaign} lines={lines} tree={tree} selectedId={selected} onSelect={setSelected} view={insView} setView={setInsView} />}
        {tab === 'namings' && tree && <CampaignNamings campaign={campaign} lines={lines} tree={tree} />}
        {tab === 'summary' && <Reports />}
        {tab === 'tracking' && <Tracking campaign={campaign} lines={lines} />}
      </div>
    </div>
  );
}
