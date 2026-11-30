import { useMemo, useState } from 'react';
import { Check, Download, Lock, RotateCcw } from 'lucide-react';
import { useCanBill, useClient, useStore } from '../store/store';
import { billingItems, billingTotals, VAT, type BillingItem } from '../domain/billing';
import { saveFile } from '../export/download';
import { eur, fmt, monthLabel } from '../ui/format';
import type { BillingStatus } from '../domain/types';

const STATUS_CLS: Record<BillingStatus, string> = { 'Por faturar': 'warn', Faturado: 'brand', Pago: 'good' };
const KIND_LABEL = { media: 'Media', tech: 'Custos técnicos', fee: 'Fee' } as const;

const csvCell = (v: string | number) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** Faturação do cliente: items computed from the plan and the client's fees, grouped by month. */
export default function Billing() {
  const { client, campaigns, lines } = useClient();
  const records = useStore((s) => s.billing);
  const setBilling = useStore((s) => s.setBilling);
  const notify = useStore((s) => s.notify);
  const users = useStore((s) => s.users);
  const can = useCanBill();
  const all = useMemo(() => (client ? billingItems(client, campaigns, lines, records) : []), [client, campaigns, lines, records]);
  const years = [...new Set(all.map((i) => i.month.slice(0, 4)))].sort();
  const [year, setYear] = useState<string>('Todos');
  const [status, setStatus] = useState<'Todos' | BillingStatus>('Todos');
  const [campaignId, setCampaignId] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const [invoice, setInvoice] = useState('');
  if (!client) return null;

  const items = all.filter((i) => (year === 'Todos' || i.month.startsWith(year)) && (status === 'Todos' || i.status === status) && (!campaignId || i.campaignId === campaignId));
  const t = billingTotals(items);
  const months = [...new Set(items.map((i) => i.month))];
  const toggle = (k: string) => setSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));
  const selItems = items.filter((i) => sel.includes(i.key));
  const selTotal = selItems.reduce((a, i) => a + i.amount, 0);
  const nextInvoice = () => `FT ${new Date().getFullYear()}/${String(Object.keys(records).length + 1).padStart(4, '0')}`;

  const mark = (keys: string[], st: BillingStatus) => {
    if (st === 'Por faturar') { setBilling(keys, undefined); notify(`${keys.length} ${keys.length === 1 ? 'item reposto' : 'itens repostos'} por faturar`); }
    else {
      const inv = st === 'Faturado' ? invoice.trim() || nextInvoice() : undefined;
      for (const k of keys) {
        const cur = records[k];
        setBilling([k], { status: st, invoice: inv ?? cur?.invoice, date: new Date().toISOString().slice(0, 10) });
      }
      notify(st === 'Faturado' ? `Fatura ${inv}: ${keys.length} ${keys.length === 1 ? 'item' : 'itens'}` : `${keys.length} ${keys.length === 1 ? 'item marcado' : 'itens marcados'} como pago`);
      setInvoice('');
    }
    setSel([]);
  };

  const exportCsv = async () => {
    const rows = [['Cliente', 'NIF', 'Mês', 'Campanha', 'Tipo', 'Descrição', 'Fornecedor', 'Base', 'Valor s/ IVA', 'IVA', 'Valor c/ IVA', 'Estado', 'Fatura', 'Data']];
    for (const i of items) rows.push([client.legalName || client.name, client.nif ?? '', i.month, i.campaignName, KIND_LABEL[i.kind], i.label, i.supplier ?? '', i.base?.toFixed(2) ?? '', i.amount.toFixed(2), (i.amount * VAT).toFixed(2), (i.amount * (1 + VAT)).toFixed(2), i.status, i.record?.invoice ?? '', i.record?.date ?? '']);
    const r = await saveFile(`${client.code}_faturacao_${year}.csv`, '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\n'), 'text/csv');
    notify(r === 'saved' ? 'Faturação exportada (CSV para o 360)' : r === 'declined' ? 'Exportação cancelada' : 'Não foi possível exportar');
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Faturação · {client.number} {client.name}</h1>
          <p>Gerada a partir das inserções planeadas (media líquido e custos técnicos repartidos pelos dias de cada mês) e dos fees da ficha de cliente. Valores sem IVA.</p>
        </div>
        <div className="actions">
          <select className="select" style={{ width: 'auto' }} aria-label="Ano" value={year} onChange={(e) => { setYear(e.target.value); setSel([]); }}><option>Todos</option>{years.map((y) => <option key={y}>{y}</option>)}</select>
          <select className="select" style={{ width: 'auto' }} aria-label="Campanha" value={campaignId} onChange={(e) => { setCampaignId(e.target.value); setSel([]); }}>
            <option value="">Todas as campanhas</option>
            {campaigns.map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}
          </select>
          <div className="seg" role="group" aria-label="Estado">{(['Todos', 'Por faturar', 'Faturado', 'Pago'] as const).map((s) => <button key={s} className={status === s ? 'on' : ''} onClick={() => { setStatus(s); setSel([]); }}>{s}</button>)}</div>
          <button className="btn" onClick={exportCsv} disabled={!items.length}><Download size={14} />Exportar CSV (360)</button>
        </div>
      </div>

      <div className="kpis" style={{ marginBottom: 16 }}>
        <div className="kpi hero"><div className="k">Total</div><div className="v">{eur(t.total)}</div><div className="d">c/ IVA {eur(t.total * (1 + VAT))}</div></div>
        <div className="kpi"><div className="k">Media</div><div className="v">{eur(t.media)}</div><div className="d">custos técnicos {eur(t.tech)}</div></div>
        <div className="kpi"><div className="k">Fees da agência</div><div className="v">{eur(t.fees)}</div><div className="d">{t.media ? `${fmt((t.fees / t.media) * 100, 'pct')} do media` : '—'}</div></div>
        <div className="kpi"><div className="k">Por faturar</div><div className="v">{eur(t.toBill)}</div><div className="d">faturado {eur(t.billed)}</div></div>
        <div className="kpi"><div className="k">Pago</div><div className="v">{eur(t.paid)}</div><div className="d">prazo {client.paymentDays ?? '—'} dias{client.poRequired ? ' · exige PO' : ''}</div></div>
      </div>

      {!can && <div className="lock-note" role="note"><Lock size={14} />Consulta. Marcar itens como faturados ou pagos é feito pelo financeiro e pela direção.</div>}
      {can && sel.length > 0 && (
        <div className="bill-bar" role="region" aria-label="Itens selecionados">
          <b>{sel.length} {sel.length === 1 ? 'item' : 'itens'} · {eur(selTotal)}</b>
          <input className="input" style={{ width: 200 }} placeholder={nextInvoice()} aria-label="Nº da fatura" value={invoice} onChange={(e) => setInvoice(e.target.value)} />
          <button className="btn primary sm" onClick={() => mark(sel, 'Faturado')}><Check size={13} />Faturar</button>
          <button className="btn sm" onClick={() => mark(sel, 'Pago')}>Marcar como pago</button>
          <button className="btn sm ghost" onClick={() => mark(sel, 'Por faturar')}><RotateCcw size={13} />Repor por faturar</button>
          <button className="btn sm ghost" style={{ marginLeft: 'auto' }} onClick={() => setSel([])}>Limpar seleção</button>
        </div>
      )}

      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Itens de faturação">
        <table className="tbl bill-tbl">
          <thead><tr>
            <th style={{ width: 30 }}>{!can && <span className="sr-only">Seleção</span>}{can && <input type="checkbox" aria-label="Selecionar todos" checked={items.length > 0 && items.every((i) => sel.includes(i.key))} onChange={(e) => setSel(e.target.checked ? items.map((i) => i.key) : [])} />}</th>
            <th>Campanha</th><th>Tipo</th><th>Descrição</th><th className="r">Base</th><th className="r">Valor s/ IVA</th><th>Estado</th><th>Fatura</th>
          </tr></thead>
          <tbody>
            {months.map((m) => {
              const its = items.filter((i) => i.month === m);
              const mt = billingTotals(its);
              return [
                <tr key={m} className="bill-month">
                  <td>{can && <input type="checkbox" aria-label={`Selecionar ${monthLabel(m)}`} checked={its.every((i) => sel.includes(i.key))} onChange={(e) => setSel((s) => (e.target.checked ? [...new Set([...s, ...its.map((i) => i.key)])] : s.filter((k) => !its.some((i) => i.key === k))))} />}</td>
                  <td colSpan={4}><b>{monthLabel(m)}</b> <span className="small muted">· media {eur(mt.media)} · fees {eur(mt.fees)}{mt.tech ? ` · técnicos ${eur(mt.tech)}` : ''}</span></td>
                  <td className="r"><b>{eur(mt.total)}</b></td>
                  <td colSpan={2} className="small muted">{mt.toBill ? `por faturar ${eur(mt.toBill)}` : 'tudo faturado'}</td>
                </tr>,
                ...its.map((i: BillingItem) => (
                  <tr key={i.key} className={sel.includes(i.key) ? 'row-on' : ''}>
                    <td>{can && <input type="checkbox" aria-label={`Selecionar ${i.label}`} checked={sel.includes(i.key)} onChange={() => toggle(i.key)} />}</td>
                    <td className="small">{i.campaignName}</td>
                    <td><span className={'pill ' + (i.kind === 'fee' ? 'brand' : '')}>{KIND_LABEL[i.kind]}</span></td>
                    <td>{i.label}</td>
                    <td className="r small muted">{i.base !== undefined ? eur(i.base) : ''}</td>
                    <td className="r"><b style={{ fontWeight: 600 }}>{eur(i.amount)}</b></td>
                    <td><span className={'pill ' + STATUS_CLS[i.status]}>{i.status}</span></td>
                    <td className="small">{i.record?.invoice ?? ''}{i.record?.date && <div className="muted">{i.record.date.split('-').reverse().join('/')}{i.record.by ? ` · ${users.find((u) => u.id === i.record!.by)?.name ?? ''}` : ''}</div>}</td>
                  </tr>
                )),
              ];
            })}
            {items.length === 0 && <tr><td colSpan={8}><div className="empty"><h3>Sem itens de faturação</h3>Ajuste os filtros, ou adicione inserções e fees ao cliente.</div></td></tr>}
          </tbody>
        </table>
      </div>
      <p className="small muted">A faturação é calculada sobre o plano. Os valores executados (acompanhamento) ficam no Reporting da ficha de cliente para conciliar com as faturas dos fornecedores.</p>
    </>
  );
}
