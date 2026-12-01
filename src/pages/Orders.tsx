import { useMemo, useState } from 'react';
import { AlertTriangle, FileSignature, Loader2, Search } from 'lucide-react';
import { useStore } from '../store/store';
import { ORDER_STATUSES, orderOfLine, orderOutdated, type InsertionOrder, type OrderGrouping, type OrderStatus } from '../domain/orders';
import { exportOrders, saveOrders } from '../export/orders';
import { mediaColor, ALL_MEDIA } from '../domain/media';
import { eur, shortDate } from '../ui/format';
import { FolderControl } from '../ui/FolderControl';
import type { Campaign, PlanLine } from '../domain/types';

const tone: Record<OrderStatus, string> = { Emitida: 'brand', Enviada: 'warn', Confirmada: 'good', Anulada: 'neutral' };

export function OrderBadge({ o, lines }: { o?: InsertionOrder; lines: PlanLine[] }) {
  if (!o) return <span className="small muted">Sem OP</span>;
  const old = orderOutdated(o, lines);
  return (
    <span className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
      <span className={'pill ' + tone[o.status]} title={`${o.ref} · versão ${o.version} · ${o.status}`}>{o.ref.split('-').slice(-1)[0]}{o.version > 1 ? ` v${o.version}` : ''} · {o.status}</span>
      {old && <span className="pill warn" title="O plano mudou depois da emissão: exporte de novo para criar uma nova versão"><AlertTriangle size={11} />alterada</span>}
    </span>
  );
}

/** Single-format OP button, used in the insertion table. */
export function OrderButton({ line }: { line: PlanLine }) {
  const [busy, setBusy] = useState(false);
  const notify = useStore((s) => s.notify);
  return (
    <button className="btn icon ghost" title="Exportar OP (ordem de publicidade) deste formato" aria-label={`Exportar OP de ${line.platform} ${line.format}`} disabled={busy}
      onClick={async (e) => { e.stopPropagation(); setBusy(true); try { const r = await exportOrders(line.campaignId, [line.id], 'line'); notify(r.saved ? `OP de ${line.platform} exportada` : 'Não foi possível exportar a OP'); } finally { setBusy(false); } }}>
      {busy ? <Loader2 size={14} className="spin" /> : <FileSignature size={14} />}
    </button>
  );
}

/** OPs of one campaign: choose formats and export one OP per supplier or per format, in bulk. */
export function CampaignOrders({ campaign, lines }: { campaign: Campaign; lines: PlanLine[] }) {
  const orders = useStore((s) => s.orders);
  const notify = useStore((s) => s.notify);
  const [sel, setSel] = useState<string[]>([]);
  const [grouping, setGrouping] = useState<OrderGrouping>('supplier');
  const [busy, setBusy] = useState(false);
  const sorted = useMemo(() => [...lines].sort((a, b) => ALL_MEDIA.indexOf(a.media) - ALL_MEDIA.indexOf(b.media) || a.supplier.localeCompare(b.supplier) || a.start.localeCompare(b.start)), [lines]);
  const suppliers = [...new Set(sorted.map((l) => `${l.media}|${l.supplier}`))];
  const pending = sorted.filter((l) => { const o = orderOfLine(orders, l.id); return !o || orderOutdated(o, lines); });
  const run = async (ids: string[], g = grouping) => {
    setBusy(true);
    try {
      const r = await exportOrders(campaign.id, ids, g);
      notify(r.saved === r.total ? `${r.saved} ${r.saved === 1 ? 'OP exportada' : 'OPs exportadas'}` : `${r.saved} de ${r.total} OPs exportadas`);
      setSel([]);
    } finally { setBusy(false); }
  };
  const all = sel.length === sorted.length && sorted.length > 0;
  const client = useStore((s) => s.clients.find((c) => c.id === campaign.clientId));
  const pos = useStore((s) => s.pos);
  const approved = campaign.status === 'Aprovada' || campaign.status === 'Em curso' || campaign.status === 'Terminada';
  const missingPo = !!client?.poRequired && !pos.some((p) => p.clientId === campaign.clientId && (p.campaignId === campaign.id || !p.campaignId) && p.status === 'Recebida');
  return (
    <div className="stack" style={{ gap: 10 }}>
      {!approved && <div className="lock-note" role="note"><AlertTriangle size={14} />A campanha está em "{campaign.status}". Confirme a aprovação do cliente antes de enviar as OPs aos fornecedores.</div>}
      {missingPo && <div className="lock-note" role="note"><AlertTriangle size={14} />{client?.name} exige PO e ainda não há PO recebida para esta campanha: as faturas dos fornecedores não poderão ser refaturadas.</div>}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div className="seg" role="group" aria-label="Como agrupar">
          <button className={grouping === 'supplier' ? 'on' : ''} onClick={() => setGrouping('supplier')}>Uma OP por fornecedor</button>
          <button className={grouping === 'line' ? 'on' : ''} onClick={() => setGrouping('line')}>Uma OP por formato</button>
        </div>
        <div style={{ marginLeft: 'auto' }} className="row">
          <button className="btn sm" disabled={busy || !pending.length} onClick={() => run(pending.map((l) => l.id))} title="Formatos sem OP ou alterados depois da última emissão">Exportar em falta ({pending.length})</button>
          <button className="btn sm" disabled={busy || !sorted.length} onClick={() => run(sorted.map((l) => l.id))}>Exportar todas</button>
          <button className="btn sm primary" disabled={busy || !sel.length} onClick={() => run(sel)}>{busy ? <Loader2 size={13} className="spin" /> : <FileSignature size={13} />}Exportar selecionadas{sel.length ? ` (${sel.length})` : ''}</button>
        </div>
      </div>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Ordens de publicidade da campanha">
        <table className="tbl">
          <thead><tr>
            <th style={{ width: 30 }}><input type="checkbox" aria-label="Selecionar todos os formatos" checked={all} onChange={() => setSel(all ? [] : sorted.map((l) => l.id))} /></th>
            <th>Fornecedor</th><th>Suporte</th><th>Formato</th><th>Período</th><th className="r">Líquido</th><th>OP</th><th style={{ width: 40 }}><span className="sr-only">Ações</span></th>
          </tr></thead>
          <tbody>
            {suppliers.map((k) => {
              const ls = sorted.filter((l) => `${l.media}|${l.supplier}` === k);
              const [media, supplier] = k.split('|');
              const on = ls.every((l) => sel.includes(l.id));
              return [
                <tr key={k} className="group-row">
                  <td><input type="checkbox" aria-label={`Selecionar ${supplier}`} checked={on} onChange={() => setSel((s) => (on ? s.filter((x) => !ls.some((l) => l.id === x)) : [...new Set([...s, ...ls.map((l) => l.id)])]))} /></td>
                  <td colSpan={4}><i className="dot" style={{ background: mediaColor(media), marginRight: 6 }} /><b>{supplier}</b> <span className="small muted">· {media}</span></td>
                  <td className="r"><b>{eur(ls.reduce((a, l) => a + (l.values.net ?? 0), 0))}</b></td>
                  <td colSpan={2}><button className="btn sm ghost" disabled={busy} onClick={() => run(ls.map((l) => l.id), 'supplier')}><FileSignature size={13} />OP do fornecedor</button></td>
                </tr>,
                ...ls.map((l) => (
                  <tr key={l.id}>
                    <td><input type="checkbox" aria-label={`Selecionar ${l.platform} ${l.format}`} checked={sel.includes(l.id)} onChange={() => setSel((s) => (s.includes(l.id) ? s.filter((x) => x !== l.id) : [...s, l.id]))} /></td>
                    <td className="small muted">{l.supplier}</td><td>{l.platform}</td><td>{l.format}{l.placement ? <span className="small muted"> · {l.placement}</span> : null}</td>
                    <td className="small">{shortDate(l.start)} – {shortDate(l.end)}</td><td className="r">{eur(l.values.net ?? 0)}</td>
                    <td><OrderBadge o={orderOfLine(orders, l.id)} lines={lines} /></td>
                    <td><OrderButton line={l} /></td>
                  </tr>
                )),
              ];
            })}
            {!sorted.length && <tr><td colSpan={8} className="muted small">A campanha ainda não tem inserções.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Every OP of the client: follow-up of their status and bulk exports. */
export default function OrdersPage() {
  const clientId = useStore((s) => s.activeClientId);
  const client = useStore((s) => s.clients.find((c) => c.id === s.activeClientId));
  const campaigns = useStore((s) => s.campaigns).filter((c) => c.clientId === clientId);
  const lines = useStore((s) => s.lines);
  const all = useStore((s) => s.orders).filter((o) => o.clientId === clientId);
  const users = useStore((s) => s.users);
  const setStatus = useStore((s) => s.setOrderStatus);
  const notify = useStore((s) => s.notify);
  const [q, setQ] = useState('');
  const [campaignId, setCampaignId] = useState('');
  const [status, setStatusF] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const list = all.filter((o) => (!campaignId || o.campaignId === campaignId) && (!status || o.status === status) && (!q || `${o.ref} ${o.supplier} ${o.media}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  const outdated = list.filter((o) => o.status !== 'Anulada' && orderOutdated(o, lines));
  const bulk = async (fn: () => Promise<{ saved: number; total: number }>) => { setBusy(true); try { const r = await fn(); notify(`${r.saved} de ${r.total} OPs exportadas`); setSel([]); } finally { setBusy(false); } };
  const checkedAll = list.length > 0 && list.every((o) => sel.includes(o.id));
  return (
    <>
      <div className="page-head">
        <div><h1>Ordens de publicidade</h1><p>{client?.name}</p></div>
      </div>
      <div className="card" style={{ marginBottom: 14 }}><div className="card-b"><FolderControl /></div></div>
      <div className="row" style={{ gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 320 }}><Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--ink-3)' }} /><input className="input" style={{ paddingLeft: 30 }} placeholder="Nº da OP, fornecedor…" aria-label="Procurar OP" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="select" style={{ width: 'auto' }} aria-label="Campanha" value={campaignId} onChange={(e) => setCampaignId(e.target.value)}><option value="">Todas as campanhas</option>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}</select>
        <select className="select" style={{ width: 'auto' }} aria-label="Estado" value={status} onChange={(e) => setStatusF(e.target.value)}><option value="">Todos os estados</option>{ORDER_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        <div className="row" style={{ marginLeft: 'auto' }}>
          {outdated.length > 0 && <button className="btn sm" disabled={busy} onClick={() => bulk(async () => { let saved = 0; for (const o of outdated) saved += (await exportOrders(o.campaignId, o.lineIds.filter((id) => lines.some((l) => l.id === id)), 'supplier')).saved; return { saved, total: outdated.length }; })}><AlertTriangle size={13} />Reemitir alteradas ({outdated.length})</button>}
          <button className="btn sm" disabled={!sel.length} onClick={() => { sel.forEach((id) => setStatus(id, 'Enviada')); notify(`${sel.length} OPs marcadas como enviadas`); setSel([]); }}>Marcar como enviadas</button>
          <button className="btn sm primary" disabled={busy || !sel.length} onClick={() => bulk(() => saveOrders(sel))}>{busy ? <Loader2 size={13} className="spin" /> : <FileSignature size={13} />}Exportar selecionadas{sel.length ? ` (${sel.length})` : ''}</button>
        </div>
      </div>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Lista de ordens de publicidade">
        <table className="tbl">
          <thead><tr>
            <th style={{ width: 30 }}><input type="checkbox" aria-label="Selecionar todas" checked={checkedAll} onChange={() => setSel(checkedAll ? [] : list.map((o) => o.id))} /></th>
            <th>OP</th><th>Campanha</th><th>Fornecedor</th><th className="r">Formatos</th><th className="r">Líquido</th><th>Emitida</th><th>Estado</th><th>Plano</th>
          </tr></thead>
          <tbody>
            {list.map((o) => {
              const c = campaigns.find((x) => x.id === o.campaignId);
              const old = o.status !== 'Anulada' && orderOutdated(o, lines);
              return (
                <tr key={o.id}>
                  <td><input type="checkbox" aria-label={`Selecionar ${o.ref}`} checked={sel.includes(o.id)} onChange={() => setSel((s) => (s.includes(o.id) ? s.filter((x) => x !== o.id) : [...s, o.id]))} /></td>
                  <td><b style={{ fontWeight: 600 }}>{o.ref}</b>{o.version > 1 && <span className="small muted"> · v{o.version}</span>}</td>
                  <td className="small">{c ? `${c.number} · ${c.name}` : '—'}</td>
                  <td><i className="dot" style={{ background: mediaColor(o.media), marginRight: 6 }} />{o.supplier} <span className="small muted">· {o.media}</span></td>
                  <td className="r">{o.lineIds.length}</td><td className="r">{eur(o.net)}</td>
                  <td className="small">{shortDate(o.issuedAt.slice(0, 10))} · {users.find((u) => u.id === o.issuedBy)?.initials ?? ''}</td>
                  <td><select className="select" style={{ width: 'auto', height: 28 }} aria-label={`Estado de ${o.ref}`} value={o.status} onChange={(e) => setStatus(o.id, e.target.value as OrderStatus)}>{ORDER_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></td>
                  <td>{o.status === 'Anulada' ? <span className="small muted">—</span> : old ? <span className="pill warn" title="O plano mudou depois da emissão"><AlertTriangle size={11} />alterado</span> : <span className="pill good">igual</span>}</td>
                </tr>
              );
            })}
            {!list.length && <tr><td colSpan={9} className="muted small">{all.length ? 'Nenhuma OP para estes filtros.' : 'Ainda não há OPs deste cliente. Exporte-as no Resumo & exportação de cada campanha ou no botão de OP de cada formato.'}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
