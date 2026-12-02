import { loc } from '../i18n';
import { useMemo, useState } from 'react';
import { CheckCircle2, ClipboardCopy, ExternalLink, ShieldCheck, X } from 'lucide-react';
import { useStore } from '../store/store';
import { canTraffic, TRAFFIC_CLS, TRAFFIC_STATUSES, trafficOf } from '../domain/teams';
import { buildNamingTree, toTSV } from '../engine/naming';
import { buildUtms } from '../engine/utm';
import { copyText } from '../export/download';
import { useBillingRows } from './Billing';
import { eur, monthLabel, shortDate } from '../ui/format';
import { Field, rowKeys } from '../ui/common';
import type { Campaign, TrafficStatus } from '../domain/types';

/**
 * Programmatic & AdOps space: every digital campaign of the agency to traffic (from "materials
 * received" to "live"), the implementation checklist per insertion, and the validation of the
 * digital amounts before Finance invoices them.
 */
export default function AdOpsSpace() {
  const [tab, setTab] = useState<'traffic' | 'billing'>('traffic');
  return (
    <>
      <div className="page-head"><div><h1>AdOps</h1></div></div>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'traffic'} className={tab === 'traffic' ? 'on' : ''} onClick={() => setTab('traffic')}>Trafficking</button>
        <button role="tab" aria-selected={tab === 'billing'} className={tab === 'billing' ? 'on' : ''} onClick={() => setTab('billing')}>Validação para faturação</button>
      </div>
      {tab === 'traffic' ? <Trafficking /> : <DigitalBilling />}
    </>
  );
}

function Trafficking() {
  const campaigns = useStore((s) => s.campaigns);
  const lines = useStore((s) => s.lines);
  const clients = useStore((s) => s.clients);
  const users = useStore((s) => s.users);
  const [open, setOpen] = useState<string | null>(null);
  const [clientId, setClientId] = useState('');
  const digital = campaigns.filter((c) => lines.some((l) => l.campaignId === c.id && l.media === 'Digital') && (!clientId || c.clientId === clientId));
  const by = (st: TrafficStatus) => digital.filter((c) => trafficOf(c).status === st).sort((a, b) => a.start.localeCompare(b.start));
  const today = new Date().toISOString().slice(0, 10);
  const soon = digital.filter((c) => ['Para trafficar', 'Em trafficking'].includes(trafficOf(c).status) && c.start <= new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  return (
    <>
      <div className="kpis" style={{ marginBottom: 14 }}>
        <div className="kpi hero"><div className="k">Para trafficar</div><div className="v">{by('Para trafficar').length}</div><div className="d">materiais recebidos, à espera da AdOps</div></div>
        <div className="kpi"><div className="k">Em trafficking</div><div className="v">{by('Em trafficking').length}</div><div className="d">em implementação</div></div>
        <div className="kpi"><div className="k">Live</div><div className="v">{by('Live').length}</div><div className="d">campanhas no ar</div></div>
        <div className="kpi"><div className="k">Arrancam em 7 dias</div><div className="v" style={{ color: soon.length ? 'var(--warn)' : undefined }}>{soon.length}</div><div className="d">e ainda não estão live</div></div>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <select className="select" style={{ width: 'auto' }} aria-label="Cliente" value={clientId} onChange={(e) => setClientId(e.target.value)}><option value="">Todos os clientes</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}</select>
      </div>
      <div className="kanban kanban-5">
        {TRAFFIC_STATUSES.map((st) => (
          <section key={st} className="kanban-col" aria-label={`${st} (${by(st).length})`}>
            <header><b>{st}</b><span className="small muted">{by(st).length}</span></header>
            <div className="kanban-cards">
              {by(st).map((c) => {
                const t = trafficOf(c);
                const dig = lines.filter((l) => l.campaignId === c.id && l.media === 'Digital');
                const done = dig.filter((l) => t.doneLineIds?.includes(l.id)).length;
                const late = st !== 'Live' && st !== 'Terminada' && c.start < today;
                return (
                  <div key={c.id} role="button" className="task-card" style={{ cursor: 'pointer' }} onClick={() => setOpen(c.id)} {...rowKeys(() => setOpen(c.id))}>
                    <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><span className="small muted">{clients.find((x) => x.id === c.clientId)?.name}</span>{late && <span className="pill bad" style={{ marginLeft: 'auto' }}>atrasada</span>}</div>
                    <div className="task-title">{c.number} · {c.name}</div>
                    <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                      <span className="small muted">{dig.length} inserções · {done}/{dig.length} feitas</span>
                      <span className="small" style={{ marginLeft: 'auto' }}>arranque {shortDate(c.start)}</span>
                      {t.assigneeId && <span className="avatar" title={users.find((u) => u.id === t.assigneeId)?.name}>{users.find((u) => u.id === t.assigneeId)?.initials}</span>}
                    </div>
                    {dig.length > 0 && <div className="meter" style={{ margin: 0 }}><i style={{ width: `${(done / dig.length) * 100}%`, background: 'var(--good)' }} /></div>}
                  </div>
                );
              })}
              {by(st).length === 0 && <div className="small muted kanban-empty">Sem campanhas</div>}
            </div>
          </section>
        ))}
      </div>
      {open && <TrafficDrawer campaign={campaigns.find((c) => c.id === open)!} onClose={() => setOpen(null)} />}
    </>
  );
}

function TrafficDrawer({ campaign: c, onClose }: { campaign: Campaign; onClose: () => void }) {
  const lines = useStore((s) => s.lines);
  const users = useStore((s) => s.users);
  const settings = useStore((s) => s.settings);
  const me = useStore((s) => s.users.find((u) => u.id === s.currentUserId));
  const setTraffic = useStore((s) => s.setTraffic);
  const toggle = useStore((s) => s.toggleTrafficLine);
  const openCampaign = useStore((s) => s.openCampaign);
  const notify = useStore((s) => s.notify);
  const can = canTraffic(me);
  const t = trafficOf(c);
  const dig = lines.filter((l) => l.campaignId === c.id && l.media === 'Digital');
  const tree = useMemo(() => buildNamingTree(c, dig, settings), [c, dig, settings]);
  const utms = useMemo(() => buildUtms(c, dig, tree, settings), [c, dig, tree, settings]);
  const adops = users.filter((u) => u.role === 'Programmatic & AdOps');
  const move = (status: TrafficStatus) => setTraffic(c.id, { status, ...(status === 'Live' ? { liveAt: new Date().toISOString().slice(0, 10) } : {}), ...(status === 'Em trafficking' && !t.assigneeId && me ? { assigneeId: me.id } : {}) }, `Estado: ${t.status} → ${status}`);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="drawer" role="dialog" aria-label={`Trafficking ${c.name}`}>
        <div className="drawer-h">
          <div><div className="small muted">Trafficking · {c.client}</div><h2>{c.number} · {c.name}</h2></div>
          <button className="btn icon ghost" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="drawer-b">
          <section className="fsec sec-id">
            <div className="form-grid three">
              <Field label="Estado"><select className="select" disabled={!can} value={t.status} onChange={(e) => move(e.target.value as TrafficStatus)}>{TRAFFIC_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></Field>
              <Field label="Responsável AdOps"><select className="select" disabled={!can} value={t.assigneeId ?? ''} onChange={(e) => setTraffic(c.id, { assigneeId: e.target.value || undefined }, 'Responsável atribuído')}><option value="">—</option>{adops.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
              <Field label="Arranque"><input className="input" value={`${shortDate(c.start)} – ${shortDate(c.end)}`} disabled /></Field>
            </div>
            <div className="row small" style={{ marginTop: 8 }}>
              <span className={'pill ' + TRAFFIC_CLS[t.status]}>{t.status}</span>
              {t.requestedAt && <span className="muted">pedido {shortDate(t.requestedAt.slice(0, 10))}{t.requestedBy ? ` por ${users.find((u) => u.id === t.requestedBy)?.name}` : ''}</span>}
              {t.liveAt && <span className="muted">· live desde {shortDate(t.liveAt)}</span>}
            </div>
            {can && <div className="row" style={{ marginTop: 8 }}>
              {t.status === 'Para trafficar' && <button className="btn primary sm" onClick={() => move('Em trafficking')}>Começar trafficking</button>}
              {t.status === 'Em trafficking' && <button className="btn primary sm" disabled={dig.some((l) => !t.doneLineIds?.includes(l.id))} title={dig.some((l) => !t.doneLineIds?.includes(l.id)) ? 'Marque todas as inserções como implementadas' : undefined} onClick={() => move('Live')}><CheckCircle2 size={13} />Marcar como live</button>}
            </div>}
          </section>
          <section className="fsec sec-met">
            <div className="section-t">Inserções digitais · implementação</div>
            <div className="stack" style={{ gap: 4 }}>
              {dig.map((l) => {
                const ads = tree.nodes.filter((n) => n.level === 'ad' && n.lineIds.includes(l.id)).length;
                return (
                  <label key={l.id} className="row small" style={{ gap: 8, flexWrap: 'nowrap' }}>
                    <input type="checkbox" disabled={!can} checked={!!t.doneLineIds?.includes(l.id)} onChange={() => toggle(c.id, l.id)} />
                    <span style={{ flex: 1 }}><b>{l.platform}</b> · {l.format} <span className="muted">· {shortDate(l.start)} – {shortDate(l.end)} · {ads} ads</span></span>
                    <span className="muted">{eur(l.values.net)}</span>
                  </label>
                );
              })}
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn sm" onClick={async () => notify((await copyText(toTSV(tree))) ? 'Namings copiados' : 'Não foi possível copiar')}><ClipboardCopy size={13} />Copiar namings</button>
              <button className="btn sm" onClick={async () => notify((await copyText(utms.map((u) => `${u.adName}\t${u.url}`).join('\n'))) ? `${utms.length} URLs com UTMs copiados` : 'Não foi possível copiar')}><ClipboardCopy size={13} />Copiar URLs com UTMs</button>
              <button className="btn sm ghost" onClick={() => { openCampaign(c.id, 'namings'); onClose(); }}><ExternalLink size={13} />Abrir namings da campanha</button>
            </div>
          </section>
          <section className="fsec sec-notes">
            <div className="section-t">Notas e histórico</div>
            <textarea className="input" rows={2} disabled={!can} value={t.notes ?? ''} placeholder="Pixels, contas, aprovações das plataformas…" onChange={(e) => setTraffic(c.id, { notes: e.target.value })} />
            <div className="neg-log">
              {[...t.log].reverse().map((x, i) => <div key={i}><span className="muted small">{new Date(x.at).toLocaleString(loc(), { dateStyle: 'short', timeStyle: 'short' })} · {users.find((u) => u.id === x.by)?.name ?? 'Equipa'}</span><div>{x.text}</div></div>)}
              {t.log.length === 0 && <span className="small muted">Sem registos.</span>}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

/** Digital billing items that AdOps confirms against the platforms before Finance invoices. */
function DigitalBilling() {
  const rows = useBillingRows().filter((r) => r.digital);
  const validated = useStore((s) => s.adopsValidated);
  const setV = useStore((s) => s.setAdopsValidation);
  const users = useStore((s) => s.users);
  const me = useStore((s) => s.users.find((u) => u.id === s.currentUserId));
  const can = canTraffic(me);
  const [show, setShow] = useState<'todo' | 'all'>('todo');
  const list = rows.filter((r) => r.status === 'Por faturar' && (show === 'all' || !validated[r.key]));
  const months = [...new Set(list.map((r) => r.month))].sort();
  const pending = rows.filter((r) => r.status === 'Por faturar' && !validated[r.key]);
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <div className="seg" role="group" aria-label="Mostrar"><button className={show === 'todo' ? 'on' : ''} onClick={() => setShow('todo')}>Por validar ({pending.length})</button><button className={show === 'all' ? 'on' : ''} onClick={() => setShow('all')}>Todos por faturar</button></div>
        <span className="small muted">Confirme os valores com as plataformas (spend, ad serving) antes de a equipa de Finance faturar.</span>
      </div>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Itens digitais a validar">
        <table className="tbl">
          <thead><tr><th>Mês</th><th>Cliente</th><th>Campanha</th><th>Descrição</th><th className="r">Valor</th><th>Validação AdOps</th></tr></thead>
          <tbody>
            {months.flatMap((m) => list.filter((r) => r.month === m).map((r, i) => (
              <tr key={r.key}>
                <td className="small">{i === 0 ? <b>{monthLabel(m)}</b> : ''}</td>
                <td className="small">{r.clientName}</td>
                <td className="small">{r.campaignName}</td>
                <td>{r.label}</td>
                <td className="r"><b style={{ fontWeight: 600 }}>{eur(r.amount)}</b></td>
                <td>{validated[r.key]
                  ? <span className="row small" style={{ gap: 6 }}><span className="pill good"><ShieldCheck size={11} style={{ verticalAlign: -1 }} /> Validado</span><span className="muted">{users.find((u) => u.id === validated[r.key].by)?.name}</span>{can && <button className="btn sm ghost" onClick={() => setV([r.key], false)}>Anular</button>}</span>
                  : can ? <button className="btn sm" onClick={() => setV([r.key], true)}><ShieldCheck size={13} />Validar</button> : <span className="pill warn">Por validar</span>}</td>
              </tr>
            )))}
            {list.length === 0 && <tr><td colSpan={6}><div className="empty"><h3>Nada por validar</h3>Todos os itens digitais por faturar estão validados.</div></td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
