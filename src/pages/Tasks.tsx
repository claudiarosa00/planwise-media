import { loc } from '../i18n';
import { useMemo, useState } from 'react';
import { CheckSquare, Columns3, GanttChart, List, MessageSquare, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import { useStore } from '../store/store';
import { isDueSoon, isOverdue, nextKey, PRIORITIES, PRIORITY_CLS, STATUS_COLOR, STATUSES, TYPES } from '../domain/tasks';
import { today } from '../domain/billing';
import { ALL_MEDIA, mediaColor } from '../domain/media';
import { uid } from '../domain/sampleData';
import { ConfirmButton, Field, rowKeys } from '../ui/common';
import { shortDate } from '../ui/format';
import type { Task, TaskPriority, TaskStatus, TaskType, User } from '../domain/types';

type View = 'board' | 'list' | 'timeline';

function Avatar({ u }: { u?: User }) {
  return u ? <span className="avatar" title={u.name} role="img" aria-label={u.name}>{u.initials}</span> : <span className="avatar empty" title="Sem responsável" role="img" aria-label="Sem responsável">—</span>;
}

function DueTag({ t, day }: { t: Task; day: string }) {
  if (!t.due) return null;
  const cls = isOverdue(t, day) ? 'bad' : isDueSoon(t, day) ? 'warn' : '';
  return <span className={'pill ' + cls} title={isOverdue(t, day) ? 'Atrasada' : 'Prazo'}>{shortDate(t.due)}</span>;
}

/** Workflow: tasks of every client's campaigns, as a board, a list or a timeline. */
export default function Tasks() {
  const clients = useStore((s) => s.clients);
  const allCampaigns = useStore((s) => s.campaigns);
  const clientFilter = useStore((s) => s.taskClientFilter);
  const activeClientId = useStore((s) => s.activeClientId);
  const client = clients.find((c) => c.id === clientFilter);
  const campaigns = useMemo(() => allCampaigns.filter((c) => c.clientId === clientFilter).sort((a, b) => b.start.localeCompare(a.start)), [allCampaigns, clientFilter]);
  const setClient = (id: string) => useStore.setState({ taskClientFilter: id, taskCampaignFilter: '' });
  const all = useStore((s) => s.tasks);
  const users = useStore((s) => s.users);
  const me = useStore((s) => s.currentUserId);
  const filterCampaign = useStore((s) => s.taskCampaignFilter);
  const moveTask = useStore((s) => s.moveTask);
  const createWorkflow = useStore((s) => s.createWorkflow);
  const notify = useStore((s) => s.notify);
  const [view, setView] = useState<View>('board');
  const [q, setQ] = useState('');
  const [assignee, setAssignee] = useState('');
  // across the agency it opens on the person's own tasks; within a client or campaign, on everyone's
  const [mine, setMine] = useState(() => !useStore.getState().taskClientFilter && !useStore.getState().taskCampaignFilter);
  const [priority, setPriority] = useState('');
  const [editing, setEditing] = useState<Task | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overCol, setOverCol] = useState<TaskStatus | null>(null);
  const day = today();
  const campaignId = campaigns.some((c) => c.id === filterCampaign) ? filterCampaign : '';
  const setCampaign = (id: string) => useStore.setState({ taskCampaignFilter: id });
  const clientName = (id: string) => clients.find((c) => c.id === id)?.name ?? '';
  const campName = (id?: string, clientId?: string) => { const c = allCampaigns.find((x) => x.id === id); const pre = !client && clientId ? `${clientName(clientId)} · ` : ''; return c ? `${pre}${c.number} · ${c.name}` : `${pre}Cliente (geral)`; };

  const tasks = useMemo(() => all.filter((t) => (!client || t.clientId === client.id)
    && (!campaignId || t.campaignId === campaignId)
    && (!assignee || t.assigneeId === assignee) && (!mine || t.assigneeId === me)
    && (!priority || t.priority === priority)
    && (!q || `${t.key} ${t.title} ${t.description ?? ''}`.toLowerCase().includes(q.toLowerCase()))), [all, client, campaignId, assignee, mine, me, priority, q]);
  const open = tasks.filter((t) => t.status !== 'Concluído');
  const overdue = tasks.filter((t) => isOverdue(t, day));
  const soon = tasks.filter((t) => isDueSoon(t, day));
  const done = tasks.length - open.length;
  const newClient = client ?? clients.find((c) => c.id === activeClientId) ?? clients[0];
  const newTask = (): Task => ({
    id: uid('tsk'), key: nextKey(newClient, all), clientId: newClient.id, campaignId: campaignId || undefined, title: '', status: 'A fazer', priority: 'Média', type: 'Outro',
    assigneeId: me, start: day, due: undefined, checklist: [], comments: [], createdBy: me, createdAt: '', updatedAt: '', order: tasks.filter((t) => t.status === 'A fazer').length,
  });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Workflow</h1>
          <p>{client ? `${client.number} · ${client.name}` : 'Todos os clientes da agência'}{mine ? ' · as minhas tarefas' : ''}</p>
        </div>
        <div className="actions">
          {campaignId && <button className="btn" onClick={() => { const n = createWorkflow(campaignId); notify(n ? `${n} tarefas do fluxo-tipo criadas` : 'O fluxo-tipo desta campanha já existe'); }}><Sparkles size={14} />Gerar fluxo-tipo</button>}
          <button className="btn primary" onClick={() => setEditing(newTask())}><Plus size={15} />Nova tarefa</button>
        </div>
      </div>

      <div className="kpis" style={{ marginBottom: 14 }}>
        <div className="kpi hero"><div className="k">Em aberto</div><div className="v">{open.length}</div><div className="d">{tasks.filter((t) => t.status === 'Em curso').length} em curso · {tasks.filter((t) => t.status === 'Em revisão').length} em revisão</div></div>
        <div className="kpi"><div className="k">Atrasadas</div><div className="v" style={{ color: overdue.length ? 'var(--bad)' : undefined }}>{overdue.length}</div><div className="d">prazo ultrapassado</div></div>
        <div className="kpi"><div className="k">Próximos 7 dias</div><div className="v">{soon.length}</div><div className="d">com prazo esta semana</div></div>
        <div className="kpi"><div className="k">Concluídas</div><div className="v">{tasks.length ? Math.round((done / tasks.length) * 100) : 0}%</div><div className="d">{done} de {tasks.length}</div></div>
        <div className="kpi"><div className="k">As minhas</div><div className="v">{all.filter((t) => (!client || t.clientId === client.id) && t.assigneeId === me && t.status !== 'Concluído').length}</div><div className="d">em aberto · {users.find((u) => u.id === me)?.name}</div></div>
      </div>

      <div className="row task-toolbar">
        <div className="seg" role="group" aria-label="Vista">
          <button className={view === 'board' ? 'on' : ''} onClick={() => setView('board')}><Columns3 size={14} style={{ verticalAlign: -2, marginRight: 4 }} />Quadro</button>
          <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}><List size={14} style={{ verticalAlign: -2, marginRight: 4 }} />Lista</button>
          <button className={view === 'timeline' ? 'on' : ''} onClick={() => setView('timeline')}><GanttChart size={14} style={{ verticalAlign: -2, marginRight: 4 }} />Cronograma</button>
        </div>
        <select className="select" style={{ width: 'auto', maxWidth: 220 }} aria-label="Cliente" value={clientFilter} onChange={(e) => setClient(e.target.value)}>
          <option value="">Todos os clientes</option>
          {[...clients].sort((a, b) => a.name.localeCompare(b.name, 'pt')).map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}
        </select>
        {client && <select className="select" style={{ width: 'auto', maxWidth: 260 }} aria-label="Campanha" value={campaignId} onChange={(e) => setCampaign(e.target.value)}>
          <option value="">Todas as campanhas</option>
          {campaigns.map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}
        </select>}
        <select className="select" style={{ width: 'auto' }} aria-label="Responsável" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
          <option value="">Todos os responsáveis</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <select className="select" style={{ width: 'auto' }} aria-label="Prioridade" value={priority} onChange={(e) => setPriority(e.target.value)}>
          <option value="">Todas as prioridades</option>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}
        </select>
        <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />Só as minhas</label>
        <div style={{ position: 'relative', flex: 1, minWidth: 180 }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--ink-3)' }} />
          <input className="input" style={{ paddingLeft: 30 }} placeholder="Procurar tarefa…" aria-label="Procurar tarefa" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {view === 'board' && (
        <div className="kanban">
          {STATUSES.map((st) => {
            const col = tasks.filter((t) => t.status === st).sort((a, b) => a.order - b.order);
            return (
              <section key={st} className={'kanban-col' + (overCol === st ? ' over' : '')} aria-label={`${st} (${col.length})`}
                onDragOver={(e) => { e.preventDefault(); setOverCol(st); }} onDragLeave={() => setOverCol(null)}
                onDrop={(e) => { e.preventDefault(); const id = dragId ?? e.dataTransfer.getData('text/plain'); if (id) moveTask(id, st); setDragId(null); setOverCol(null); }}>
                <header><i className="dot" style={{ background: STATUS_COLOR[st] }} /><b>{st}</b><span className="small muted">{col.length}</span></header>
                <div className="kanban-cards">
                  {col.map((t) => {
                    const ck = t.checklist.filter((c) => c.done).length;
                    return (
                      <div key={t.id} role="button" tabIndex={0} className={'task-card' + (dragId === t.id ? ' dragging' : '')} draggable onDragStart={(e) => { setDragId(t.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.id); }} onDragEnd={() => { setDragId(null); setOverCol(null); }}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return;
                          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setEditing(structuredClone(t)); }
                          // keyboard alternative to drag & drop: Alt + ← / → moves the card to the previous / next column
                          const i = STATUSES.indexOf(t.status);
                          if (e.altKey && e.key === 'ArrowRight' && i < STATUSES.length - 1) { e.preventDefault(); moveTask(t.id, STATUSES[i + 1]); }
                          if (e.altKey && e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); moveTask(t.id, STATUSES[i - 1]); }
                        }}
                        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); const id = dragId ?? e.dataTransfer.getData('text/plain'); if (id && id !== t.id) moveTask(id, st, t.id); setDragId(null); setOverCol(null); }}
                        onClick={() => setEditing(structuredClone(t))} aria-label={`${t.key} ${t.title}. ${t.priority}. ${t.due ? 'Prazo ' + shortDate(t.due) : 'Sem prazo'}. Alt+setas para mudar de coluna.`}>
                        <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                          <span className="mono small muted">{t.key}</span>
                          {t.media && <i className="dot" style={{ background: mediaColor(t.media) }} title={t.media} />}
                          <span className={'pill ' + PRIORITY_CLS[t.priority]} style={{ marginLeft: 'auto' }}>{t.priority}</span>
                        </div>
                        <div className="task-title">{t.title || 'Sem título'}</div>
                        {!campaignId && <div className="small muted task-camp">{campName(t.campaignId, t.clientId)}</div>}
                        <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                          <span className="small muted">{t.type}</span>
                          {t.checklist.length > 0 && <span className="small muted" title="Checklist"><CheckSquare size={12} style={{ verticalAlign: -2 }} /> {ck}/{t.checklist.length}</span>}
                          {t.comments.length > 0 && <span className="small muted" title="Comentários"><MessageSquare size={12} style={{ verticalAlign: -2 }} /> {t.comments.length}</span>}
                          <span style={{ marginLeft: 'auto' }} className="row"><DueTag t={t} day={day} /><Avatar u={users.find((u) => u.id === t.assigneeId)} /></span>
                        </div>
                      </div>
                    );
                  })}
                  {col.length === 0 && <div className="small muted kanban-empty">Arraste tarefas para aqui</div>}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {view === 'list' && (
        <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Lista de tarefas">
          <table className="tbl">
            <thead><tr><th>Chave</th><th>Tarefa</th><th>Campanha</th><th>Tipo</th><th>Responsável</th><th>Prioridade</th><th>Estado</th><th>Prazo</th></tr></thead>
            <tbody>
              {[...tasks].sort((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status) || (a.due ?? '9').localeCompare(b.due ?? '9')).map((t) => (
                <tr key={t.id} className="clickable" onClick={() => setEditing(structuredClone(t))} {...rowKeys(() => setEditing(structuredClone(t)))}>
                  <td className="mono small">{t.key}</td>
                  <td><b style={{ fontWeight: 600 }}>{t.title}</b>{t.checklist.length > 0 && <span className="small muted"> · {t.checklist.filter((c) => c.done).length}/{t.checklist.length}</span>}</td>
                  <td className="small">{campName(t.campaignId, t.clientId)}</td>
                  <td className="small">{t.media && <i className="dot" style={{ background: mediaColor(t.media), marginRight: 5 }} />}{t.type}</td>
                  <td><span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><Avatar u={users.find((u) => u.id === t.assigneeId)} /><span className="small">{users.find((u) => u.id === t.assigneeId)?.name ?? '—'}</span></span></td>
                  <td><span className={'pill ' + PRIORITY_CLS[t.priority]}>{t.priority}</span></td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <select className="select" style={{ height: 28 }} aria-label={`Estado de ${t.key}`} value={t.status} onChange={(e) => moveTask(t.id, e.target.value as TaskStatus)}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
                  </td>
                  <td><DueTag t={t} day={day} /></td>
                </tr>
              ))}
              {tasks.length === 0 && <tr><td colSpan={8}><div className="empty"><h3>Sem tarefas</h3>Ajuste os filtros, crie uma tarefa ou gere o fluxo-tipo de uma campanha.</div></td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {view === 'timeline' && <Timeline tasks={tasks} campName={campName} onOpen={(t) => setEditing(structuredClone(t))} day={day} users={users} />}

      {editing && <TaskDrawer initial={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function Timeline({ tasks, campName, onOpen, day, users }: { tasks: Task[]; campName: (id?: string) => string; onOpen: (t: Task) => void; day: string; users: User[] }) {
  const dated = tasks.filter((t) => t.due || t.start);
  if (!dated.length) return <div className="empty"><h3>Sem tarefas com datas</h3>Defina o início e o prazo das tarefas para as ver no cronograma.</div>;
  const s0 = [...dated.map((t) => t.start ?? t.due!), day].sort()[0];
  const e0 = [...dated.map((t) => t.due ?? t.start!), day].sort().slice(-1)[0];
  const d0 = new Date(s0 + 'T00:00:00'); d0.setDate(d0.getDate() - ((d0.getDay() + 6) % 7));
  const end = new Date(e0 + 'T00:00:00').getTime() + 86400000;
  const span = end - d0.getTime();
  const weeks: Date[] = []; for (let d = new Date(d0); d.getTime() < end; d = new Date(d.getTime() + 7 * 86400000)) weeks.push(d);
  const pos = (iso: string) => ((new Date(iso + 'T00:00:00').getTime() - d0.getTime()) / span) * 100;
  const groups = [...new Set(dated.map((t) => t.campaignId ?? ''))];
  return (
    <div className="card">
      <div className="card-b" tabIndex={0} role="region" aria-label="Cronograma de tarefas" style={{ overflowX: 'auto' }}>
        <div className="gantt" style={{ minWidth: Math.max(760, weeks.length * 46 + 300) }}>
          <div className="gantt-head"><div /><div className="gantt-weeks" style={{ gridTemplateColumns: `repeat(${weeks.length}, 1fr)` }}>{weeks.map((w) => <span key={w.toISOString()}>{String(w.getDate()).padStart(2, '0')}/{String(w.getMonth() + 1).padStart(2, '0')}</span>)}</div></div>
          {groups.map((g) => (
            <div key={g}>
              <div className="gantt-group">{campName(g || undefined)}</div>
              {dated.filter((t) => (t.campaignId ?? '') === g).sort((a, b) => (a.start ?? a.due!).localeCompare(b.start ?? b.due!)).map((t) => {
                const a = pos(t.start ?? t.due!), b = pos(t.due ?? t.start!) + (100 * 86400000) / span;
                return (
                  <div key={t.id} className="gantt-row">
                    <button className="gantt-label" onClick={() => onOpen(t)}><span className="mono small muted">{t.key}</span> {t.title}</button>
                    <div className="gantt-track" style={{ backgroundSize: `${100 / weeks.length}% 100%` }}>
                      <span className="gantt-today" style={{ left: `${pos(day)}%` }} aria-hidden="true" />
                      <button className={'gantt-bar' + (isOverdue(t, day) ? ' late' : '')} style={{ left: `${a}%`, width: `max(10px, ${b - a}%)`, background: STATUS_COLOR[t.status] }}
                        onClick={() => onOpen(t)} title={`${t.key} · ${t.status} · ${t.start ? shortDate(t.start) : ''} – ${t.due ? shortDate(t.due) : ''} · ${users.find((u) => u.id === t.assigneeId)?.name ?? 'sem responsável'}`} aria-label={`${t.key} ${t.title}`} />
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="legend" style={{ padding: '0 16px 12px' }}>{STATUSES.map((s) => <span key={s}><i className="dot" style={{ background: STATUS_COLOR[s] }} />{s}</span>)}<span><i className="dot" style={{ background: 'var(--bad)' }} />Hoje</span></div>
    </div>
  );
}

function TaskDrawer({ initial, onClose }: { initial: Task; onClose: () => void }) {
  const save = useStore((s) => s.upsertTask);
  const del = useStore((s) => s.deleteTask);
  const addComment = useStore((s) => s.addTaskComment);
  const users = useStore((s) => s.users);
  const clients = useStore((s) => s.clients);
  const allTasks = useStore((s) => s.tasks);
  const allCampaigns = useStore((s) => s.campaigns);
  const exists = useStore((s) => s.tasks.some((t) => t.id === initial.id));
  const live = useStore((s) => s.tasks.find((t) => t.id === initial.id));
  const [t, setT] = useState<Task>(initial);
  const [item, setItem] = useState('');
  const [comment, setComment] = useState('');
  const u = (p: Partial<Task>) => setT({ ...t, ...p });
  const campaigns = allCampaigns.filter((c) => c.clientId === t.clientId).sort((a, b) => b.start.localeCompare(a.start));
  const comments = live?.comments ?? t.comments;
  const doneCount = t.checklist.filter((c) => c.done).length;
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="drawer" role="dialog" aria-label={`Tarefa ${t.key}`}>
        <div className="drawer-h">
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="small muted mono">{t.key}{exists ? '' : ' · nova'}</div>
            <input className="input task-title-in" aria-label="Título da tarefa" placeholder="Título da tarefa" value={t.title} autoFocus={!exists} onChange={(e) => u({ title: e.target.value })} />
          </div>
          <button className="btn icon ghost" onClick={onClose} aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="drawer-b">
          <section className="fsec sec-id">
            <div className="form-grid three">
              <Field label="Estado"><select className="select" value={t.status} onChange={(e) => u({ status: e.target.value as TaskStatus })}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></Field>
              <Field label="Prioridade"><select className="select" value={t.priority} onChange={(e) => u({ priority: e.target.value as TaskPriority })}>{PRIORITIES.map((s) => <option key={s}>{s}</option>)}</select></Field>
              <Field label="Tipo"><select className="select" value={t.type} onChange={(e) => u({ type: e.target.value as TaskType })}>{TYPES.map((s) => <option key={s}>{s}</option>)}</select></Field>
              <Field label="Responsável"><select className="select" value={t.assigneeId ?? ''} onChange={(e) => u({ assigneeId: e.target.value || undefined })}><option value="">—</option>{users.map((x) => <option key={x.id} value={x.id}>{x.name}{x.role ? ` · ${x.role}` : ''}</option>)}</select></Field>
              <Field label="Início"><input className="input" type="date" value={t.start ?? ''} onChange={(e) => u({ start: e.target.value || undefined })} /></Field>
              <Field label="Prazo"><input className="input" type="date" value={t.due ?? ''} min={t.start} onChange={(e) => u({ due: e.target.value || undefined })} /></Field>
              <Field label="Cliente">{exists
                ? <input className="input" value={clients.find((c) => c.id === t.clientId)?.name ?? ''} disabled />
                : <select className="select" value={t.clientId} onChange={(e) => { const c = clients.find((x) => x.id === e.target.value)!; u({ clientId: c.id, campaignId: undefined, key: nextKey(c, allTasks) }); }}>{[...clients].sort((a, b) => a.name.localeCompare(b.name, 'pt')).map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}</select>}</Field>
              <Field label="Campanha" className="full"><select className="select" value={t.campaignId ?? ''} onChange={(e) => u({ campaignId: e.target.value || undefined })}><option value="">Cliente (sem campanha)</option>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}</select></Field>
              <Field label="Meio"><select className="select" value={t.media ?? ''} onChange={(e) => u({ media: e.target.value || undefined })}><option value="">Todos / nenhum</option>{ALL_MEDIA.map((m) => <option key={m}>{m}</option>)}</select></Field>
            </div>
          </section>
          <section className="fsec sec-notes">
            <div className="section-t">Descrição</div>
            <textarea className="input" rows={3} aria-label="Descrição" value={t.description ?? ''} placeholder="Contexto, links, decisões…" onChange={(e) => u({ description: e.target.value })} />
          </section>
          <section className="fsec sec-met">
            <div className="section-t">Checklist {t.checklist.length > 0 && <span className="muted">· {doneCount}/{t.checklist.length}</span>}</div>
            {t.checklist.length > 0 && <div className="meter" style={{ margin: '0 0 8px' }}><i style={{ width: `${(doneCount / t.checklist.length) * 100}%`, background: 'var(--good)' }} /></div>}
            <div className="stack" style={{ gap: 4 }}>
              {t.checklist.map((c) => (
                <div key={c.id} className="row" style={{ flexWrap: 'nowrap', gap: 8 }}>
                  <label className="row small" style={{ gap: 8, flex: 1 }}><input type="checkbox" checked={c.done} onChange={(e) => u({ checklist: t.checklist.map((x) => (x.id === c.id ? { ...x, done: e.target.checked } : x)) })} /><span style={{ textDecoration: c.done ? 'line-through' : undefined, color: c.done ? 'var(--ink-3)' : undefined }}>{c.text}</span></label>
                  <button className="btn icon ghost" aria-label={`Remover ${c.text}`} onClick={() => u({ checklist: t.checklist.filter((x) => x.id !== c.id) })}><Trash2 size={13} /></button>
                </div>
              ))}
            </div>
            <form className="row" style={{ marginTop: 6, flexWrap: 'nowrap' }} onSubmit={(e) => { e.preventDefault(); if (!item.trim()) return; u({ checklist: [...t.checklist, { id: uid('ck'), text: item.trim(), done: false }] }); setItem(''); }}>
              <input className="input" aria-label="Novo item da checklist" placeholder="Adicionar item…" value={item} onChange={(e) => setItem(e.target.value)} />
              <button className="btn" type="submit" disabled={!item.trim()}><Plus size={13} />Adicionar</button>
            </form>
          </section>
          <section className="fsec sec-cost">
            <div className="section-t">Comentários</div>
            <div className="neg-log">
              {comments.map((c) => <div key={c.id}><span className="muted small">{new Date(c.at).toLocaleString(loc(), { dateStyle: 'short', timeStyle: 'short' })} · {users.find((x) => x.id === c.by)?.name ?? 'Equipa'}</span><div>{c.text}</div></div>)}
              {comments.length === 0 && <span className="small muted">Sem comentários.</span>}
            </div>
            <form className="row" style={{ marginTop: 8, flexWrap: 'nowrap' }} onSubmit={(e) => { e.preventDefault(); if (!comment.trim()) return; if (!exists) save(t); addComment(t.id, comment.trim()); setComment(''); }}>
              <input className="input" aria-label="Novo comentário" placeholder="Escrever um comentário…" value={comment} onChange={(e) => setComment(e.target.value)} />
              <button className="btn" type="submit" disabled={!comment.trim()}>Comentar</button>
            </form>
          </section>
        </div>
        <div className="drawer-f">
          {exists && <ConfirmButton className="btn danger" label="Eliminar tarefa?" onConfirm={() => { del(t.id); onClose(); }}><Trash2 size={14} />Eliminar</ConfirmButton>}
          <button className="btn" style={{ marginLeft: 'auto' }} onClick={onClose}>Cancelar</button>
          <button className="btn primary" disabled={!t.title.trim()} onClick={() => { save({ ...t, comments }); onClose(); }}>Guardar</button>
        </div>
      </div>
    </>
  );
}
