import { useMemo, useState } from 'react';
import { Check, Download, Lock, Plus, RotateCcw, ShieldCheck, Trash2, X } from 'lucide-react';
import { useClient, useStore } from '../store/store';
import { billingItems, billingTotals, VAT, type BillingItem } from '../domain/billing';
import { canBill } from '../store/store';
import { canCreatePO, canSeeBilling, nextPoRef, PO_STATUSES, poName, poProblems } from '../domain/teams';
import { ALL_MEDIA, mediaColor } from '../domain/media';
import { uid } from '../domain/sampleData';
import { saveFile } from '../export/download';
import { eur, fmt, monthLabel, shortDate } from '../ui/format';
import { ConfirmButton, Field, rowKeys } from '../ui/common';
import type { BillingStatus, Client, POStatus, PurchaseOrder } from '../domain/types';

const STATUS_CLS: Record<BillingStatus, string> = { 'Por faturar': 'warn', Faturado: 'brand', Pago: 'good' };
const PO_CLS: Record<POStatus, string> = { 'Pedida ao cliente': 'warn', Recebida: 'good', Fechada: '', Anulada: 'bad' };
const KIND_LABEL = { media: 'Media', tech: 'Custos técnicos', fee: 'Fee' } as const;
const csvCell = (v: string | number) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export type Row = BillingItem & { clientId: string; clientName: string; digital: boolean };

/** Billing items of some clients, with the client and whether the item is digital (for AdOps). */
export function useBillingRows(clientIds?: string[]): Row[] {
  const clients = useStore((s) => s.clients);
  const campaigns = useStore((s) => s.campaigns);
  const lines = useStore((s) => s.lines);
  const records = useStore((s) => s.billing);
  return useMemo(() => clients.filter((c) => !clientIds || clientIds.includes(c.id)).flatMap((c) => {
    const cs = campaigns.filter((x) => x.clientId === c.id);
    const ids = new Set(cs.map((x) => x.id));
    const ls = lines.filter((l) => ids.has(l.campaignId));
    const digitalSup = new Set(ls.filter((l) => l.media === 'Digital').map((l) => `${l.campaignId}|${l.supplier || l.platform}`));
    return billingItems(c, cs, ls, records).map((i) => ({ ...i, clientId: c.id, clientName: `${c.number} · ${c.name}`,
      digital: i.kind === 'tech' || (i.kind === 'media' && digitalSup.has(`${i.campaignId}|${i.supplier}`)) || (i.kind === 'fee' && /digital|ad serving/i.test(i.label)) }));
  }), [clients, campaigns, lines, records, clientIds?.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
}

const PAGE = 300;

/** Invoicing table, for one client or for every client (Finance space). */
export function BillingTable({ clientIds }: { clientIds?: string[] }) {
  const all = useBillingRows(clientIds);
  const clients = useStore((s) => s.clients);
  const campaigns = useStore((s) => s.campaigns);
  const records = useStore((s) => s.billing);
  const pos = useStore((s) => s.pos);
  const validated = useStore((s) => s.adopsValidated);
  const setBilling = useStore((s) => s.setBilling);
  const notify = useStore((s) => s.notify);
  const users = useStore((s) => s.users);
  const can = useStore((s) => canBill(s));
  const multi = !clientIds || clientIds.length > 1;
  const years = [...new Set(all.map((i) => i.month.slice(0, 4)))].sort();
  const [year, setYear] = useState('Todos');
  // agency-wide, Finance starts from what is still to invoice
  const [status, setStatus] = useState<'Todos' | BillingStatus>(multi ? 'Por faturar' : 'Todos');
  const [limit, setLimit] = useState(PAGE);
  const [clientId, setClientId] = useState('');
  const [campaignId, setCampaignId] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const [invoice, setInvoice] = useState('');
  const [poId, setPoId] = useState('');

  const items = all.filter((i) => (year === 'Todos' || i.month.startsWith(year)) && (status === 'Todos' || i.status === status) && (!clientId || i.clientId === clientId) && (!campaignId || i.campaignId === campaignId));
  const t = billingTotals(items);
  const months = [...new Set(items.map((i) => i.month))];
  const selSet = useMemo(() => new Set(sel), [sel]);
  const byMonth = useMemo(() => { const m = new Map<string, typeof items>(); for (const i of items) m.set(i.month, [...(m.get(i.month) ?? []), i]); return m; }, [items]);
  let budget = limit;
  const toggle = (k: string) => setSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));
  const selItems = items.filter((i) => sel.includes(i.key));
  const selTotal = selItems.reduce((a, i) => a + i.amount, 0);
  const selClients = [...new Set(selItems.map((i) => i.clientId))];
  const selCampaigns = [...new Set(selItems.map((i) => i.campaignId).filter(Boolean))];
  const poOptions = pos.filter((p) => selClients.length === 1 && p.clientId === selClients[0] && p.status !== 'Anulada');
  const suggestedPo = poOptions.find((p) => selCampaigns.length === 1 && p.campaignId === selCampaigns[0])?.id ?? '';
  const nextInvoice = () => `FT ${new Date().getFullYear()}/${String(Object.keys(records).length + 1).padStart(4, '0')}`;
  const selClient = clients.find((c) => c.id === selClients[0]);
  const needsPo = !!selClient?.poRequired && selClients.length === 1;

  const mark = (keys: string[], st: BillingStatus) => {
    if (st === 'Por faturar') { setBilling(keys, undefined); notify(`${keys.length} ${keys.length === 1 ? 'item reposto' : 'itens repostos'} por faturar`); setSel([]); return; }
    const po = poId || suggestedPo;
    if (st === 'Faturado' && needsPo && !po) { notify(`${selClient!.name} exige o nº de PO em cada fatura: escolha o pedido de compra.`); return; }
    const inv = st === 'Faturado' ? invoice.trim() || nextInvoice() : undefined;
    for (const k of keys) { const cur = records[k]; setBilling([k], { status: st, invoice: inv ?? cur?.invoice, date: new Date().toISOString().slice(0, 10), poId: st === 'Faturado' ? po || undefined : cur?.poId }); }
    notify(st === 'Faturado' ? `Fatura ${inv}: ${keys.length} ${keys.length === 1 ? 'item' : 'itens'}` : `${keys.length} ${keys.length === 1 ? 'item marcado' : 'itens marcados'} como pago`);
    setInvoice(''); setPoId(''); setSel([]);
  };

  const exportCsv = async () => {
    const rows = [['Cliente', 'NIF', 'Mês', 'Campanha', 'Tipo', 'Descrição', 'Fornecedor', 'Base', 'Valor s/ IVA', 'IVA', 'Valor c/ IVA', 'Estado', 'Fatura', 'Data', 'PO interna', 'PO do cliente', 'Centro de custo']];
    for (const i of items) {
      const c = clients.find((x) => x.id === i.clientId)!;
      const po = pos.find((p) => p.id === i.record?.poId);
      rows.push([c.legalName || c.name, c.nif ?? '', i.month, i.campaignName, KIND_LABEL[i.kind], i.label, i.supplier ?? '', i.base?.toFixed(2) ?? '', i.amount.toFixed(2), (i.amount * VAT).toFixed(2), (i.amount * (1 + VAT)).toFixed(2), i.status, i.record?.invoice ?? '', i.record?.date ?? '', po?.ref ?? '', po?.clientPoNumber ?? '', c.costCenters?.find((x) => x.id === po?.costCenterId)?.code ?? '']);
    }
    const r = await saveFile(`faturacao_${multi ? 'agencia' : clients.find((c) => c.id === clientIds![0])?.code}_${year}.csv`, '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\n'), 'text/csv', ['Faturação']);
    notify(r === 'saved' ? 'Faturação exportada (CSV para o 360)' : r === 'declined' ? 'Exportação cancelada' : 'Não foi possível exportar');
  };

  const shownCampaigns = campaigns.filter((c) => (clientIds ? clientIds.includes(c.clientId) : true) && (!clientId || c.clientId === clientId));
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <select className="select" style={{ width: 'auto' }} aria-label="Ano" value={year} onChange={(e) => { setYear(e.target.value); setSel([]); }}><option>Todos</option>{years.map((y) => <option key={y}>{y}</option>)}</select>
        {multi && <select className="select" style={{ width: 'auto' }} aria-label="Cliente" value={clientId} onChange={(e) => { setClientId(e.target.value); setCampaignId(''); setSel([]); }}><option value="">Todos os clientes</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}</select>}
        <select className="select" style={{ width: 'auto', maxWidth: 260 }} aria-label="Campanha" value={campaignId} onChange={(e) => { setCampaignId(e.target.value); setSel([]); }}>
          <option value="">Todas as campanhas</option>{shownCampaigns.map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}
        </select>
        <div className="seg" role="group" aria-label="Estado">{(['Todos', 'Por faturar', 'Faturado', 'Pago'] as const).map((s) => <button key={s} className={status === s ? 'on' : ''} onClick={() => { setStatus(s); setSel([]); }}>{s}</button>)}</div>
        <button className="btn" style={{ marginLeft: 'auto' }} onClick={exportCsv} disabled={!items.length}><Download size={14} />Exportar CSV (360)</button>
      </div>

      <div className="kpis" style={{ marginBottom: 16 }}>
        <div className="kpi hero"><div className="k">Total</div><div className="v">{eur(t.total)}</div><div className="d">c/ IVA {eur(t.total * (1 + VAT))}</div></div>
        <div className="kpi"><div className="k">Media</div><div className="v">{eur(t.media)}</div><div className="d">custos técnicos {eur(t.tech)}</div></div>
        <div className="kpi"><div className="k">Fees da agência</div><div className="v">{eur(t.fees)}</div><div className="d">{t.media ? `${fmt((t.fees / t.media) * 100, 'pct')} do media` : '—'}</div></div>
        <div className="kpi"><div className="k">Por faturar</div><div className="v">{eur(t.toBill)}</div><div className="d">faturado {eur(t.billed)}</div></div>
        <div className="kpi"><div className="k">Pago</div><div className="v">{eur(t.paid)}</div><div className="d">digital validado AdOps {eur(items.filter((i) => i.digital && validated[i.key]).reduce((a, i) => a + i.amount, 0))}</div></div>
      </div>

      {!can && <div className="lock-note" role="note"><Lock size={14} />Consulta. Faturar e marcar pagamentos é feito pela equipa de Finance.</div>}
      {can && sel.length > 0 && (
        <div className="bill-bar" role="region" aria-label="Itens selecionados">
          <b>{sel.length} {sel.length === 1 ? 'item' : 'itens'} · {eur(selTotal)}</b>
          <input className="input" style={{ width: 170 }} placeholder={nextInvoice()} aria-label="Nº da fatura" value={invoice} onChange={(e) => setInvoice(e.target.value)} />
          <select className="select" style={{ width: 'auto', maxWidth: 300 }} aria-label="Pedido de compra" value={poId || suggestedPo} onChange={(e) => setPoId(e.target.value)} disabled={selClients.length !== 1}>
            <option value="">{selClients.length !== 1 ? 'PO: escolha itens de um só cliente' : needsPo ? 'PO obrigatória…' : 'Sem PO'}</option>
            {poOptions.map((p) => <option key={p.id} value={p.id}>{p.ref} · {p.clientPoNumber ?? 'sem nº do cliente'}</option>)}
          </select>
          <button className="btn primary sm" onClick={() => mark(sel, 'Faturado')}><Check size={13} />Faturar</button>
          <button className="btn sm" onClick={() => mark(sel, 'Pago')}>Marcar como pago</button>
          <button className="btn sm ghost" onClick={() => mark(sel, 'Por faturar')}><RotateCcw size={13} />Repor por faturar</button>
          <button className="btn sm ghost" style={{ marginLeft: 'auto' }} onClick={() => setSel([])}>Limpar seleção</button>
        </div>
      )}

      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Itens de faturação">
        <table className="tbl bill-tbl">
          <thead><tr>
            <th style={{ width: 30 }}>{!can && <span className="sr-only">Seleção</span>}{can && <input type="checkbox" aria-label="Selecionar todos" checked={items.length > 0 && items.every((i) => selSet.has(i.key))} onChange={(e) => setSel(e.target.checked ? items.map((i) => i.key) : [])} />}</th>
            {multi && <th>Cliente</th>}<th>Campanha</th><th>Tipo</th><th>Descrição</th><th className="r">Base</th><th className="r">Valor s/ IVA</th><th>Estado</th><th>Fatura · PO</th>
          </tr></thead>
          <tbody>
            {months.map((m) => {
              const its = byMonth.get(m) ?? [];
              if (budget <= 0) return null;
              const shownIts = its.slice(0, budget);
              budget -= shownIts.length;
              const mt = billingTotals(its);
              return [
                <tr key={m} className="bill-month">
                  <td>{can && <input type="checkbox" aria-label={`Selecionar ${monthLabel(m)}`} checked={its.every((i) => selSet.has(i.key))} onChange={(e) => setSel((s) => (e.target.checked ? [...new Set([...s, ...its.map((i) => i.key)])] : s.filter((k) => !its.some((i) => i.key === k))))} />}</td>
                  <td colSpan={multi ? 5 : 4}><b>{monthLabel(m)}</b> <span className="small muted">· media {eur(mt.media)} · fees {eur(mt.fees)}{mt.tech ? ` · técnicos ${eur(mt.tech)}` : ''}</span></td>
                  <td className="r"><b>{eur(mt.total)}</b></td>
                  <td colSpan={2} className="small muted">{mt.toBill ? `por faturar ${eur(mt.toBill)}` : 'tudo faturado'}</td>
                </tr>,
                ...shownIts.map((i) => {
                  const po = pos.find((p) => p.id === i.record?.poId);
                  return (
                    <tr key={i.key} className={selSet.has(i.key) ? 'row-on' : ''}>
                      <td>{can && <input type="checkbox" aria-label={`Selecionar ${i.label}`} checked={selSet.has(i.key)} onChange={() => toggle(i.key)} />}</td>
                      {multi && <td className="small">{i.clientName}</td>}
                      <td className="small">{i.campaignName}</td>
                      <td><span className={'pill ' + (i.kind === 'fee' ? 'brand' : '')}>{KIND_LABEL[i.kind]}</span></td>
                      <td>{i.label}{i.digital && validated[i.key] && <span className="pill good" style={{ marginLeft: 6 }} title="Valores validados pela equipa de Programmatic & AdOps"><ShieldCheck size={11} style={{ verticalAlign: -1 }} /> AdOps</span>}</td>
                      <td className="r small muted">{i.base !== undefined ? eur(i.base) : ''}</td>
                      <td className="r"><b style={{ fontWeight: 600 }}>{eur(i.amount)}</b></td>
                      <td><span className={'pill ' + STATUS_CLS[i.status]}>{i.status}</span></td>
                      <td className="small">{i.record?.invoice ?? ''}{po && <div className="mono">{po.ref}{po.clientPoNumber ? ` · ${po.clientPoNumber}` : ''}</div>}{i.record?.date && <div className="muted">{i.record.date.split('-').reverse().join('/')}{i.record.by ? ` · ${users.find((u) => u.id === i.record!.by)?.name ?? ''}` : ''}</div>}</td>
                    </tr>
                  );
                }),
              ];
            })}
            {items.length > limit && <tr><td colSpan={multi ? 9 : 8} style={{ textAlign: 'center' }}><button className="btn sm" onClick={() => setLimit(limit + PAGE)}>Mostrar mais ({items.length - limit} itens)</button></td></tr>}
            {items.length === 0 && <tr><td colSpan={multi ? 9 : 8}><div className="empty"><h3>Sem itens de faturação</h3>Ajuste os filtros, ou adicione inserções e fees ao cliente.</div></td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Purchase orders (pedidos de compra), for one client or for every client. */
export function POList({ clientIds }: { clientIds?: string[] }) {
  const pos = useStore((s) => s.pos);
  const clients = useStore((s) => s.clients);
  const campaigns = useStore((s) => s.campaigns);
  const records = useStore((s) => s.billing);
  const me = useStore((s) => s.users.find((u) => u.id === s.currentUserId));
  const [editing, setEditing] = useState<PurchaseOrder | null>(null);
  const [status, setStatus] = useState<'Todos' | POStatus>('Todos');
  const rows = useBillingRows(clientIds);
  const list = pos.filter((p) => (!clientIds || clientIds.includes(p.clientId)) && (status === 'Todos' || p.status === status)).sort((a, b) => b.ref.localeCompare(a.ref));
  const multi = !clientIds || clientIds.length > 1;
  const billedOf = (id: string) => rows.filter((r) => r.record?.poId === id).reduce((a, r) => a + r.amount, 0);
  const can = canCreatePO(me);
  const newPo = (): PurchaseOrder | null => {
    const client = clients.find((c) => c.id === clientIds?.[0]) ?? clients[0];
    if (!client) return null;
    const today = new Date().toISOString().slice(0, 10);
    return { id: uid('po'), clientId: client.id, ref: '', name: '', media: [], amount: 0, validFrom: today.slice(0, 8) + '01', validTo: `${today.slice(0, 4)}-12-31`, status: 'Pedida ao cliente', createdBy: me?.id ?? '', createdAt: '' };
  };
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <div className="seg" role="group" aria-label="Estado da PO">{(['Todos', ...PO_STATUSES] as const).map((s) => <button key={s} className={status === s ? 'on' : ''} onClick={() => setStatus(s)}>{s}</button>)}</div>
        <span className="small muted">{list.length} {list.length === 1 ? 'pedido' : 'pedidos'} · {eur(list.reduce((a, p) => a + p.amount, 0))}</span>
        {can && <button className="btn primary" style={{ marginLeft: 'auto' }} onClick={() => setEditing(newPo())}><Plus size={14} />Novo pedido de compra</button>}
      </div>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Pedidos de compra">
        <table className="tbl">
          <thead><tr>{multi && <th>Cliente</th>}<th>Referência</th><th>Nome (regra)</th><th>PO do cliente</th><th>Campanha</th><th>Centro de custo</th><th className="r">Valor</th><th className="r">Faturado</th><th className="r">Saldo</th><th>Validade</th><th>Estado</th></tr></thead>
          <tbody>
            {list.map((p) => {
              const c = clients.find((x) => x.id === p.clientId)!;
              const billed = billedOf(p.id);
              const probs = poProblems(p, c, pos);
              return (
                <tr key={p.id} className="clickable" onClick={() => setEditing(structuredClone(p))} {...rowKeys(() => setEditing(structuredClone(p)))}>
                  {multi && <td className="small">{c.number} · {c.name}</td>}
                  <td className="mono small"><b>{p.ref}</b></td>
                  <td className="mono small">{p.name}{probs.length > 0 && <div className="small" style={{ color: 'var(--warn)', fontFamily: 'var(--f-body)' }}>falta: {probs.join(', ')}</div>}</td>
                  <td className="mono small">{p.clientPoNumber || <span className="muted">—</span>}</td>
                  <td className="small">{campaigns.find((x) => x.id === p.campaignId)?.name ?? 'Geral'}</td>
                  <td className="small">{c.costCenters?.find((x) => x.id === p.costCenterId)?.code ?? '—'}</td>
                  <td className="r">{eur(p.amount)}</td>
                  <td className="r">{eur(billed)}</td>
                  <td className="r" style={{ color: p.amount - billed < 0 ? 'var(--bad)' : undefined }}><b>{eur(p.amount - billed)}</b></td>
                  <td className="small">{shortDate(p.validFrom)} – {shortDate(p.validTo)}</td>
                  <td><span className={'pill ' + PO_CLS[p.status]}>{p.status}</span></td>
                </tr>
              );
            })}
            {list.length === 0 && <tr><td colSpan={multi ? 11 : 10}><div className="empty"><h3>Sem pedidos de compra</h3>{can ? 'Crie o primeiro pedido de compra.' : ''}</div></td></tr>}
          </tbody>
        </table>
      </div>
      <p className="small muted">A referência interna e o nome seguem sempre a mesma regra (PO-CLIENTE-ANO-NNN e CLIENTE_CAMPANHA_MEIOS_PERÍODO_CENTRO DE CUSTO). O nº da PO é o que o cliente envia. Ao faturar, a equipa de Finance associa cada fatura à PO e o saldo atualiza-se.</p>
      {editing && <PODrawer initial={editing} clients={clientIds ? clients.filter((c) => clientIds.includes(c.id)) : clients} records={records} onClose={() => setEditing(null)} />}
    </>
  );
}

function PODrawer({ initial, clients, onClose }: { initial: PurchaseOrder; clients: Client[]; records: unknown; onClose: () => void }) {
  const save = useStore((s) => s.upsertPO);
  const del = useStore((s) => s.deletePO);
  const all = useStore((s) => s.pos);
  const campaigns = useStore((s) => s.campaigns);
  const lines = useStore((s) => s.lines);
  const me = useStore((s) => s.users.find((u) => u.id === s.currentUserId));
  const exists = all.some((p) => p.id === initial.id);
  const [p, setP] = useState<PurchaseOrder>(initial);
  const can = canCreatePO(me);
  const client = clients.find((c) => c.id === p.clientId) ?? clients[0];
  const camp = campaigns.find((c) => c.id === p.campaignId);
  const cc = client.costCenters?.find((x) => x.id === p.costCenterId);
  const year = Number(p.validFrom.slice(0, 4)) || new Date().getFullYear();
  const ref = exists ? p.ref : nextPoRef(client, all, year);
  const name = poName(client, camp, p.media, p.validFrom, p.validTo, cc?.code);
  const full = { ...p, ref, name };
  const probs = poProblems(full, client, all);
  const u = (x: Partial<PurchaseOrder>) => setP({ ...p, ...x });
  const pickCampaign = (id: string) => {
    const c = campaigns.find((x) => x.id === id);
    if (!c) return u({ campaignId: undefined });
    const media = [...new Set(lines.filter((l) => l.campaignId === id).map((l) => l.media))];
    const net = lines.filter((l) => l.campaignId === id).reduce((a, l) => a + (l.values.total ?? 0), 0);
    u({ campaignId: id, media, validFrom: c.start.slice(0, 8) + '01', validTo: c.end, amount: p.amount || Math.round(net / 100) * 100, costCenterId: p.costCenterId ?? client.costCenters?.find((x) => x.name.includes(c.brand))?.id });
  };
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="drawer" role="dialog" aria-label="Pedido de compra">
        <div className="drawer-h">
          <div><div className="small muted">Pedido de compra{exists ? '' : ' · novo'}</div><h2 className="mono">{ref}</h2></div>
          <button className="btn icon ghost" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Fechar"><X size={18} /></button>
        </div>
        <fieldset className="lock-fs drawer-b" disabled={!can}>
          <section className="fsec sec-id">
            <div className="section-t">Identificação (gerada pela regra)</div>
            <div className="mono" style={{ background: 'var(--surface-2)', padding: '8px 10px', borderRadius: 6, wordBreak: 'break-all' }}>{name}</div>
            <div className="form-grid" style={{ marginTop: 10 }}>
              {clients.length > 1 && <Field label="Cliente"><select className="select" value={p.clientId} onChange={(e) => u({ clientId: e.target.value, campaignId: undefined, costCenterId: undefined })}>{clients.map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}</select></Field>}
              <Field label="Campanha"><select className="select" value={p.campaignId ?? ''} onChange={(e) => pickCampaign(e.target.value)}><option value="">Geral (sem campanha)</option>{campaigns.filter((c) => c.clientId === p.clientId).map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}</select></Field>
              <Field label="Centro de custo" hint={client.costCenters?.length ? 'obrigatório para este cliente' : 'este cliente não usa'}>
                <select className="select" value={p.costCenterId ?? ''} disabled={!client.costCenters?.length} onChange={(e) => u({ costCenterId: e.target.value || undefined })}><option value="">—</option>{client.costCenters?.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</select>
              </Field>
              <Field label="Nº da PO do cliente" hint="enviado pelo cliente"><input className="input mono" value={p.clientPoNumber ?? ''} onChange={(e) => u({ clientPoNumber: e.target.value || undefined })} placeholder="ex.: 4500123456" /></Field>
            </div>
            <div className="row small" style={{ gap: 6, marginTop: 8 }}>
              <span className="muted">Meios:</span>
              <div className="seg" role="group" aria-label="Meios da PO">
                <button type="button" className={!p.media.length ? 'on' : ''} onClick={() => u({ media: [] })}>Todos</button>
                {ALL_MEDIA.map((m) => <button type="button" key={m} aria-pressed={p.media.includes(m)} className={p.media.includes(m) ? 'on' : ''} onClick={() => u({ media: p.media.includes(m) ? p.media.filter((x) => x !== m) : [...p.media, m] })}><i className="dot" style={{ background: mediaColor(m), marginRight: 4 }} />{m}</button>)}
              </div>
            </div>
          </section>
          <section className="fsec sec-cost">
            <div className="form-grid three">
              <Field label="Valor (€, sem IVA)"><input className="input num" type="number" min={0} step={100} value={p.amount || ''} onChange={(e) => u({ amount: Number(e.target.value) || 0 })} /></Field>
              <Field label="Válida de"><input className="input" type="date" value={p.validFrom} onChange={(e) => u({ validFrom: e.target.value })} /></Field>
              <Field label="Até"><input className="input" type="date" value={p.validTo} min={p.validFrom} onChange={(e) => u({ validTo: e.target.value })} /></Field>
              <Field label="Estado"><select className="select" value={p.status} onChange={(e) => u({ status: e.target.value as POStatus })}>{PO_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></Field>
              <Field label="Notas" className="full"><textarea className="input" rows={2} value={p.notes ?? ''} onChange={(e) => u({ notes: e.target.value })} /></Field>
            </div>
          </section>
          {probs.length > 0 && <p className="small" style={{ color: 'var(--warn)', margin: 0 }}>Falta: {probs.join(', ')}.</p>}
        </fieldset>
        <div className="drawer-f">
          {exists && can && <ConfirmButton className="btn danger" label="Eliminar PO?" onConfirm={() => { del(p.id); onClose(); }}><Trash2 size={14} />Eliminar</ConfirmButton>}
          <button className="btn" style={{ marginLeft: 'auto' }} onClick={onClose}>Cancelar</button>
          {can && <button className="btn primary" disabled={probs.some((x) => x !== 'nº da PO do cliente') || !(p.amount > 0)} onClick={() => { save({ ...full, createdAt: p.createdAt || new Date().toISOString(), createdBy: p.createdBy || me?.id || '' }); onClose(); }}>Guardar</button>}
        </div>
      </div>
    </>
  );
}

/** Client billing page: purchase orders for everyone who creates them; invoicing only for Finance. */
export default function Billing() {
  const { client } = useClient();
  const me = useStore((s) => s.users.find((u) => u.id === s.currentUserId));
  const seeBilling = canSeeBilling(me);
  const [tab, setTab] = useState<'billing' | 'pos'>(seeBilling ? 'billing' : 'pos');
  if (!client) return null;
  const t = seeBilling ? tab : 'pos';
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Faturação · {client.number} {client.name}</h1>
          <p>{client.costCenters?.length ? `Centros de custo: ${client.costCenters.map((c) => c.code).join(', ')} · ` : ''}prazo de pagamento {client.paymentDays ?? '—'} dias{client.poRequired ? ' · exige PO em cada fatura' : ''}</p>
        </div>
      </div>
      <div className="tabs" role="tablist">
        {seeBilling && <button role="tab" aria-selected={t === 'billing'} className={t === 'billing' ? 'on' : ''} onClick={() => setTab('billing')}>Faturação</button>}
        <button role="tab" aria-selected={t === 'pos'} className={t === 'pos' ? 'on' : ''} onClick={() => setTab('pos')}>Pedidos de compra</button>
        {!seeBilling && <span className="small muted" style={{ alignSelf: 'center', marginLeft: 8 }}><Lock size={11} style={{ verticalAlign: -1 }} /> A faturação só é visível para a equipa de Finance</span>}
      </div>
      {t === 'billing' ? <BillingTable clientIds={[client.id]} /> : <POList clientIds={[client.id]} />}
    </>
  );
}
