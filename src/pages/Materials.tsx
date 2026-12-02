import { campaignFolder } from '../domain/orders';
import { useState } from 'react';
import { ArrowLeft, ChevronDown, FileSpreadsheet, Loader2, Plus, Search, Trash2 } from 'lucide-react';
import { useStore } from '../store/store';
import { findSpec, nextPmRef, PM_STATUSES, specOf, workingDaysBefore, type MaterialRequest, type PMItem, type PMStatus } from '../domain/specs';
import { ALL_MEDIA, mediaColor } from '../domain/media';
import { uid } from '../domain/sampleData';
import { saveFile } from '../export/download';
import { shortDate } from '../ui/format';
import { ConfirmButton, Field, rowKeys } from '../ui/common';

const STATUS_CLS: Record<PMStatus, string> = { Rascunho: '', 'Enviado à agência': 'warn', 'Materiais recebidos': 'good', Fechado: '' };
const piecesOf = (pm: MaterialRequest) => pm.items.reduce((a, i) => a + Math.max(1, i.pieces.length), 0);

/** CSBuilder: material requests for creative agencies, for every client, with or without a plan. */
export default function Materials() {
  const pms = useStore((s) => s.pms);
  const openId = useStore((s) => s.pmOpen);
  const open = pms.find((p) => p.id === openId);
  if (open) return <Editor key={open.id} pm={open} />;
  return <List />;
}

function List() {
  const all = useStore((s) => s.pms);
  const clients = useStore((s) => s.clients);
  const campaignsAll = useStore((s) => s.campaigns);
  const lines = useStore((s) => s.lines);
  const me = useStore((s) => s.currentUserId);
  const activeClientId = useStore((s) => s.activeClientId);
  const upsert = useStore((s) => s.upsertPM);
  const openPM = useStore((s) => s.openPM);
  const fromPlan = useStore((s) => s.createPMFromPlan);
  const sortedClients = [...clients].sort((a, b) => a.name.localeCompare(b.name, 'pt'));
  // list filters
  const [fClient, setFClient] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [q, setQ] = useState('');
  // new request
  const [newOpen, setNewOpen] = useState(false);
  const [clientId, setClientId] = useState(activeClientId || clients[0]?.id || '');
  const campaigns = campaignsAll.filter((c) => c.clientId === clientId).sort((a, b) => b.start.localeCompare(a.start));
  const [campaignId, setCampaignId] = useState('');
  const cid = campaigns.some((c) => c.id === campaignId) ? campaignId : '';
  const [media, setMedia] = useState<string[]>([]);
  const planMedia = ALL_MEDIA.filter((m) => lines.some((l) => l.campaignId === cid && l.media === m));
  const client = clients.find((c) => c.id === clientId);
  const create = () => {
    if (!client) return;
    if (cid) { fromPlan(cid, media); return; }
    const pm: MaterialRequest = { id: uid('pm'), ref: nextPmRef(client, all, new Date().getFullYear()), clientId: client.id, title: 'Novo pedido de materiais', status: 'Rascunho', items: [], createdBy: me, createdAt: new Date().toISOString() };
    upsert(pm); openPM(pm.id);
  };
  const pms = all.filter((p) => (!fClient || p.clientId === fClient) && (!fStatus || p.status === fStatus)
    && (!q || `${p.ref} ${p.title} ${p.agency ?? ''} ${clients.find((c) => c.id === p.clientId)?.name ?? ''}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <div className="page-head">
        <div><h1>Pedidos de materiais</h1><p>Especificações técnicas, peças a produzir, nomes dos ficheiros e prazos, para enviar às agências criativas.</p></div>
        <div className="actions"><button className="btn primary" onClick={() => setNewOpen(!newOpen)} aria-expanded={newOpen}><Plus size={14} />Novo pedido</button></div>
      </div>
      {newOpen && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="card-h"><h2>Novo pedido</h2><span className="sub">a partir do plano de uma campanha (formatos, peças do naming, URLs com UTMs e prazos) ou em branco</span></div>
          <div className="card-b row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
            <Field label="Cliente"><select className="select" value={clientId} onChange={(e) => { setClientId(e.target.value); setCampaignId(''); setMedia([]); }}>{sortedClients.map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}</select></Field>
            <Field label="Campanha"><select className="select" style={{ maxWidth: 320 }} value={cid} onChange={(e) => { setCampaignId(e.target.value); setMedia([]); }}><option value="">Sem plano (pedido em branco)</option>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}</select></Field>
            {cid && planMedia.length > 0 && (
              <div className="seg" role="group" aria-label="Meios a incluir">
                <button className={!media.length ? 'on' : ''} onClick={() => setMedia([])}>Todos os meios</button>
                {planMedia.map((m) => <button key={m} aria-pressed={media.includes(m)} className={media.includes(m) ? 'on' : ''} onClick={() => setMedia((x) => (x.includes(m) ? x.filter((y) => y !== m) : [...x, m]))}><i className="dot" style={{ background: mediaColor(m), marginRight: 4 }} />{m}</button>)}
              </div>
            )}
            <button className="btn primary" disabled={!client} onClick={create}><Plus size={14} />{cid ? 'Gerar pedido do plano' : 'Criar pedido em branco'}</button>
          </div>
        </div>
      )}
      <div className="row" style={{ gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 320 }}><Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--ink-3)' }} /><input className="input" style={{ paddingLeft: 30 }} placeholder="Referência, título, agência…" aria-label="Procurar pedidos" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="select" style={{ width: 'auto' }} aria-label="Filtrar por cliente" value={fClient} onChange={(e) => setFClient(e.target.value)}><option value="">Todos os clientes</option>{sortedClients.map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}</select>
        <select className="select" style={{ width: 'auto' }} aria-label="Filtrar por estado" value={fStatus} onChange={(e) => setFStatus(e.target.value)}><option value="">Todos os estados</option>{PM_STATUSES.map((x) => <option key={x}>{x}</option>)}</select>
      </div>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Pedidos de materiais">
        <table className="tbl">
          <thead><tr><th>Referência</th><th>Título</th><th>Cliente</th><th>Campanha</th><th>Agência criativa</th><th className="r">Formatos</th><th className="r">Peças</th><th>Prazo</th><th>Estado</th></tr></thead>
          <tbody>
            {[...pms].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.ref.localeCompare(a.ref)).map((p) => (
              <tr key={p.id} className="clickable" onClick={() => openPM(p.id)} {...rowKeys(() => openPM(p.id))}>
                <td className="mono small"><b>{p.ref}</b></td>
                <td><b style={{ fontWeight: 600 }}>{p.title}</b></td>
                <td className="small">{clients.find((c) => c.id === p.clientId)?.name ?? '—'}</td>
                <td className="small">{campaignsAll.find((c) => c.id === p.campaignId)?.name ?? <span className="muted">Sem plano</span>}</td>
                <td className="small">{p.agency ?? '—'}</td>
                <td className="r">{p.items.length}</td>
                <td className="r">{piecesOf(p)}</td>
                <td>{p.due ? shortDate(p.due) : '—'}</td>
                <td><span className={'pill ' + STATUS_CLS[p.status]}>{p.status}</span></td>
              </tr>
            ))}
            {pms.length === 0 && <tr><td colSpan={9}><div className="empty"><h3>Sem pedidos de materiais</h3>{all.length ? 'Nenhum pedido para estes filtros.' : 'Crie o primeiro em "Novo pedido": a partir do plano de uma campanha ou em branco.'}</div></td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Editor({ pm: initial }: { pm: MaterialRequest }) {
  const upsert = useStore((s) => s.upsertPM);
  const del = useStore((s) => s.deletePM);
  const specs = useStore((s) => s.specs);
  const campaigns = useStore((s) => s.campaigns);
  const clients = useStore((s) => s.clients);
  const settings = useStore((s) => s.settings);
  const notify = useStore((s) => s.notify);
  const [pm, setPm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [add, setAdd] = useState({ media: 'Digital', vehicle: '', format: '' });
  const save = (next: MaterialRequest) => { setPm(next); upsert(next); };
  const u = (p: Partial<MaterialRequest>) => save({ ...pm, ...p });
  const setItem = (id: string, p: Partial<PMItem>) => u({ items: pm.items.map((i) => (i.id === id ? { ...i, ...p } : i)) });
  const back = () => useStore.setState({ pmOpen: '' });
  const campaign = campaigns.find((c) => c.id === pm.campaignId);
  const client = clients.find((c) => c.id === pm.clientId)!;
  const formatsFor = (m: string) => [...new Set(specs.filter((s) => s.media === m).map((s) => s.format))];
  const addItem = () => {
    const spec = findSpec(specs, add.media, add.vehicle, add.format);
    const start = campaign?.start;
    const item: PMItem = { id: uid('pmi'), media: add.media, vehicle: add.vehicle || '—', format: add.format || 'Formato', start, end: campaign?.end, due: start ? workingDaysBefore(start, spec?.leadDays ?? 5) : pm.due, pieces: [{ name: '', creative: '' }], spec: specOf(spec) };
    u({ items: [...pm.items, item] }); setOpenItem(item.id); setTab(item.media);
  };
  const exportXlsx = async () => {
    setBusy(true);
    try {
      const { pmWorkbookBytes } = await import('../export/excel');
      const r = await saveFile(`${pm.ref}_${client.code}${campaign ? '_' + campaign.code : ''}_pedido_materiais.xlsx`, await pmWorkbookBytes(pm, client, campaign, settings.agency), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', campaign ? campaignFolder(client, campaign, 'Materiais') : [client.name, 'Materiais']);
      notify(r === 'saved' ? 'Pedido de materiais exportado' : r === 'declined' ? 'Exportação cancelada' : 'Não foi possível exportar');
    } finally { setBusy(false); }
  };
  const order = (i: PMItem) => ALL_MEDIA.indexOf(i.media);
  // the request is worked one medium at a time (as the export, one sheet per medium)
  const present = ALL_MEDIA.filter((m) => pm.items.some((i) => i.media === m));
  const [tabSel, setTab] = useState('');
  const tab = present.includes(tabSel) || tabSel === 'all' ? tabSel : present[0] ?? 'all';
  return (
    <>
      <div className="page-head">
        <div>
          <button className="link small" onClick={back}><ArrowLeft size={12} style={{ verticalAlign: -1 }} /> Pedidos de materiais</button>
          <h1><span className="mono" style={{ fontSize: 15, color: 'var(--ink-3)' }}>{pm.ref}</span> {pm.title}</h1>
          <p>{client.number} · {client.name} · {campaign ? `Campanha ${campaign.number} · ${campaign.name} (${shortDate(campaign.start)} – ${shortDate(campaign.end)})` : 'Pedido sem plano'} · {pm.items.length} formatos · {piecesOf(pm)} peças</p>
        </div>
        <div className="actions">
          <ConfirmButton className="btn danger" label="Eliminar pedido?" onConfirm={() => { del(pm.id); }}><Trash2 size={14} />Eliminar</ConfirmButton>
          <button className="btn primary" disabled={!pm.items.length || busy} onClick={exportXlsx}>{busy ? <Loader2 size={14} className="spin" /> : <FileSpreadsheet size={14} />}Exportar Excel</button>
        </div>
      </div>
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-b form-grid three">
          <Field label="Título" className="full"><input className="input" value={pm.title} onChange={(e) => u({ title: e.target.value })} /></Field>
          <Field label="Agência criativa"><input className="input" value={pm.agency ?? ''} placeholder="Nome da agência" onChange={(e) => u({ agency: e.target.value || undefined })} /></Field>
          <Field label="Contacto da agência"><input className="input" value={pm.agencyContact ?? ''} placeholder="email ou nome" onChange={(e) => u({ agencyContact: e.target.value || undefined })} /></Field>
          <Field label="Estado"><select className="select" value={pm.status} onChange={(e) => u({ status: e.target.value as PMStatus })}>{PM_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></Field>
          <Field label="Prazo geral de entrega"><input className="input" type="date" value={pm.due ?? ''} onChange={(e) => u({ due: e.target.value || undefined })} /></Field>
          <Field label="Marca"><input className="input" value={pm.brand ?? ''} onChange={(e) => u({ brand: e.target.value || undefined })} /></Field>
          <Field label="Notas para a agência" className="full"><textarea className="input" rows={2} value={pm.notes ?? ''} placeholder="Ex.: enviar por WeTransfer para trafego@agencia…; materiais aprovados pelo cliente antes do envio aos meios." onChange={(e) => u({ notes: e.target.value || undefined })} /></Field>
        </div>
      </div>

      {present.length > 0 && (
        <div className="tabs" role="tablist" aria-label="Meio">
          {present.map((m) => <button key={m} role="tab" aria-selected={tab === m} className={tab === m ? 'on' : ''} onClick={() => setTab(m)}><i className="dot" style={{ background: mediaColor(m), marginRight: 6 }} />{m}</button>)}
          {present.length > 1 && <button role="tab" aria-selected={tab === 'all'} className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>Todos os meios</button>}
        </div>
      )}
      <div className="stack" style={{ gap: 10 }}>
        {[...pm.items].filter((i) => tab === 'all' || i.media === tab).sort((a, b) => order(a) - order(b)).map((i) => {
          const isOpen = openItem === i.id;
          return (
            <div key={i.id} className="card pm-item" style={{ borderLeft: `4px solid ${mediaColor(i.media)}` }}>
              <div className="card-h">
                <button className="btn icon ghost" aria-expanded={isOpen} aria-label={`${isOpen ? 'Recolher' : 'Abrir'} ${i.vehicle} ${i.format}`} onClick={() => setOpenItem(isOpen ? null : i.id)}><ChevronDown size={15} style={{ transform: isOpen ? 'none' : 'rotate(-90deg)' }} /></button>
                <h2 style={{ fontSize: 14 }}>{i.vehicle} · {i.format}</h2>
                <span className="sub">{i.media} · {i.pieces.length} {i.pieces.length === 1 ? 'peça' : 'peças'} · {i.spec.dimensions || 'sem especificação'}{i.start ? ` · ${shortDate(i.start)} – ${shortDate(i.end ?? i.start)}` : ''}</span>
                <span className="row" style={{ marginLeft: 'auto', gap: 8 }}>
                  <label className="small row" style={{ gap: 4 }}>Prazo <input className="input" type="date" style={{ height: 28, width: 140 }} aria-label={`Prazo de ${i.vehicle} ${i.format}`} value={i.due ?? ''} onChange={(e) => setItem(i.id, { due: e.target.value || undefined })} /></label>
                  <label className="small row" style={{ gap: 4 }}><input type="checkbox" checked={!!i.received} onChange={(e) => setItem(i.id, { received: e.target.checked })} />Recebido</label>
                  <button className="btn icon ghost" aria-label={`Remover ${i.vehicle} ${i.format}`} onClick={() => u({ items: pm.items.filter((x) => x.id !== i.id) })}><Trash2 size={14} /></button>
                </span>
              </div>
              {isOpen && (
                <div className="card-b stack" style={{ gap: 12 }}>
                  <div className="form-grid three">
                    {([['dimensions', 'Dimensões'], ['fileType', 'Formato de ficheiro'], ['maxWeight', 'Peso máximo'], ['duration', 'Duração'], ['ratio', 'Proporção'], ['audio', 'Áudio'], ['deliverTo', 'Entregar a']] as const).map(([k, l]) => (
                      <Field key={k} label={l}><input className="input" value={(i.spec[k] as string | undefined) ?? ''} onChange={(e) => setItem(i.id, { spec: { ...i.spec, [k]: e.target.value || undefined } })} /></Field>
                    ))}
                    <Field label="Antecedência (dias úteis)"><input className="input num" type="number" min={0} value={i.spec.leadDays} onChange={(e) => { const n = Number(e.target.value) || 0; setItem(i.id, { spec: { ...i.spec, leadDays: n }, due: i.start ? workingDaysBefore(i.start, n) : i.due }); }} /></Field>
                    <Field label="Texto / copy" className="full"><input className="input" value={i.spec.copy ?? ''} onChange={(e) => setItem(i.id, { spec: { ...i.spec, copy: e.target.value || undefined } })} /></Field>
                    <Field label="Notas técnicas" className="full"><textarea className="input" rows={2} value={i.spec.notes ?? ''} onChange={(e) => setItem(i.id, { spec: { ...i.spec, notes: e.target.value || undefined } })} /></Field>
                  </div>
                  <table className="tbl">
                    <thead><tr><th>Nome do ficheiro</th><th>Criatividade / peça</th><th>Tema</th>{i.media === 'Digital' && <th>URL de destino</th>}<th><span className="sr-only">Ações</span></th></tr></thead>
                    <tbody>{i.pieces.map((p, k) => {
                      const sp = (patch: Partial<typeof p>) => setItem(i.id, { pieces: i.pieces.map((x, j) => (j === k ? { ...x, ...patch } : x)) });
                      return (
                        <tr key={k}>
                          <td><input className="input mono" style={{ height: 28 }} aria-label="Nome do ficheiro" value={p.name} onChange={(e) => sp({ name: e.target.value })} /></td>
                          <td><input className="input" style={{ height: 28 }} aria-label="Criatividade" value={p.creative} onChange={(e) => sp({ creative: e.target.value })} /></td>
                          <td><input className="input" style={{ height: 28 }} aria-label="Tema" value={p.theme ?? ''} onChange={(e) => sp({ theme: e.target.value || undefined })} /></td>
                          {i.media === 'Digital' && <td><input className="input mono" style={{ height: 28 }} aria-label="URL de destino" value={p.url ?? ''} onChange={(e) => sp({ url: e.target.value || undefined })} /></td>}
                          <td style={{ width: 40 }}><button className="btn icon ghost" aria-label="Remover peça" onClick={() => setItem(i.id, { pieces: i.pieces.filter((_, j) => j !== k) })}><Trash2 size={13} /></button></td>
                        </tr>
                      );
                    })}</tbody>
                  </table>
                  <button className="btn sm" style={{ justifySelf: 'start' }} onClick={() => setItem(i.id, { pieces: [...i.pieces, { name: '', creative: '' }] })}><Plus size={13} />Adicionar peça</button>
                </div>
              )}
            </div>
          );
        })}
        <div className="card">
          <div className="card-h"><h2>Adicionar formato</h2><span className="sub">a partir da biblioteca de especificações técnicas</span></div>
          <div className="card-b row">
            <select className="select" style={{ width: 'auto' }} aria-label="Meio" value={add.media} onChange={(e) => setAdd({ media: e.target.value, vehicle: '', format: '' })}>{ALL_MEDIA.map((m) => <option key={m}>{m}</option>)}</select>
            <input className="input" style={{ maxWidth: 220 }} aria-label="Suporte" placeholder="Suporte (ex.: Facebook & Instagram, SIC)" value={add.vehicle} onChange={(e) => setAdd({ ...add, vehicle: e.target.value })} />
            <select className="select" style={{ width: 'auto' }} aria-label="Formato" value={add.format} onChange={(e) => setAdd({ ...add, format: e.target.value })}><option value="">Escolher formato…</option>{formatsFor(add.media).map((f) => <option key={f}>{f}</option>)}</select>
            <button className="btn primary" disabled={!add.format} onClick={addItem}><Plus size={14} />Adicionar</button>
          </div>
        </div>
      </div>
    </>
  );
}
