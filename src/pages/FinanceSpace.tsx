import { useMemo, useState } from 'react';
import { useStore } from '../store/store';
import { billingTotals } from '../domain/billing';
import { minerRows, sum, measure, type MinerRow } from '../domain/miner';
import { negotiationUsage } from '../domain/negotiations';
import { mediaColor } from '../domain/media';
import { BillingTable, POList, useBillingRows } from './Billing';
import { eur, fmt } from '../ui/format';

type Tab = 'value' | 'billing' | 'pos' | 'clients';

/**
 * Finance & Value: one compilation of every client (or one client, with the filter), with the
 * negotiated value, invoicing, purchase orders and a summary per client.
 */
export default function FinanceSpace() {
  const [tab, setTab] = useState<Tab>('value');
  const clients = useStore((s) => s.clients);
  const [clientId, setClientId] = useState('');
  const ids = clientId ? [clientId] : undefined;
  return (
    <>
      <div className="page-head">
        <div><h1>Finance & Value</h1><p>{clientId ? `${clients.find((c) => c.id === clientId)?.name}` : 'Todos os clientes da agência'}</p></div>
        <div className="actions">
          <select className="select" style={{ width: 'auto' }} aria-label="Cliente" value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">Todos os clientes</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}
          </select>
        </div>
      </div>
      <div className="tabs" role="tablist">
        {([['value', 'Value'], ['billing', 'Faturação'], ['pos', 'Pedidos de compra'], ['clients', 'Por cliente']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'value' && <Value clientIds={ids} />}
      {tab === 'billing' && <BillingTable key={clientId} clientIds={ids} />}
      {tab === 'pos' && <POList key={clientId} clientIds={ids} />}
      {tab === 'clients' && <ByClient clientIds={ids} />}
    </>
  );
}

const by = (rows: MinerRow[], key: (r: MinerRow) => string) => {
  const m = new Map<string, MinerRow[]>();
  for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
  return [...m].map(([k, rs]) => ({ k, a: sum(rs) })).sort((a, b) => b.a.gross - a.a.gross);
};

/** Negotiated value: rate card vs. negotiated, savings, discounts, fees and supplier commitments. */
function Value({ clientIds }: { clientIds?: string[] }) {
  const clients = useStore((s) => s.clients);
  const campaigns = useStore((s) => s.campaigns);
  const lines = useStore((s) => s.lines);
  const negotiations = useStore((s) => s.negotiations);
  const all = useMemo(() => minerRows(clients, campaigns, lines), [clients, campaigns, lines]);
  const years = [...new Set(all.map((r) => r.year))].sort();
  const [year, setYear] = useState('Todos');
  const rows = all.filter((r) => (!clientIds || clients.some((c) => clientIds.includes(c.id) && c.name === r.client)) && (year === 'Todos' || r.year === year));
  const t = sum(rows);
  const media = rows.filter((r) => r.kind === 'Media');
  const table = (title: string, data: { k: string; a: ReturnType<typeof sum> }[], dot = false) => (
    <div className="card">
      <div className="card-h"><h2>{title}</h2></div>
      <div className="card-b" tabIndex={0} role="region" aria-label={title} style={{ overflowX: 'auto' }}>
        <table className="tbl">
          <thead><tr><th>{title.replace('Por ', '').replace(/^./, (x) => x.toUpperCase())}</th><th className="r">Valor de tabela</th><th className="r">Negociado</th><th className="r">Poupança</th><th className="r">Desconto</th><th className="r">Fees</th><th className="r">Fee / negociado</th><th className="r">Total</th></tr></thead>
          <tbody>{data.map(({ k, a }) => (
            <tr key={k}>
              <td>{dot && <i className="dot" style={{ background: mediaColor(k), marginRight: 6 }} />}<b style={{ fontWeight: 600 }}>{k}</b></td>
              <td className="r">{eur(a.gross)}</td><td className="r">{eur(a.net)}</td><td className="r" style={{ color: 'var(--good)' }}>{eur(a.gross - a.net)}</td>
              <td className="r">{fmt(measure(a, 'discount'), 'pct')}</td><td className="r">{eur(a.fee)}</td><td className="r">{a.net ? fmt((a.fee / a.net) * 100, 'pct') : '—'}</td><td className="r"><b>{eur(a.total)}</b></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
  const negs = negotiations.filter((n) => (!clientIds || clientIds.includes(n.clientId)) && (year === 'Todos' || String(n.year) === year));
  const stations = [...new Set(negs.map((n) => n.station))].map((st) => {
    const ns = negs.filter((n) => n.station === st);
    const us = ns.map((n) => negotiationUsage(n, campaigns, lines));
    const commit = ns.reduce((a, n) => a + n.commitment, 0), net = us.reduce((a, u) => a + u.net, 0), gross = us.reduce((a, u) => a + u.gross, 0);
    return { st, media: ns[0].media, supplier: ns[0].supplier, agreements: ns.length, commit, net, gross, closed: ns.filter((n) => n.status === 'Fechado').length };
  }).sort((a, b) => b.commit - a.commit);
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row">
        <div className="seg" role="group" aria-label="Ano">{['Todos', ...years].map((y) => <button key={y} className={year === y ? 'on' : ''} onClick={() => setYear(y)}>{y}</button>)}</div>
      </div>
      <div className="kpis">
        <div className="kpi hero"><div className="k">Valor de tabela</div><div className="v">{eur(t.gross)}</div><div className="d">media a preço de tabela</div></div>
        <div className="kpi"><div className="k">Investimento negociado</div><div className="v">{eur(t.net)}</div><div className="d">desconto médio {fmt(measure(t, 'discount'), 'pct')}</div></div>
        <div className="kpi"><div className="k">Poupança negociada</div><div className="v" style={{ color: 'var(--good)' }}>{eur(t.gross - t.net)}</div><div className="d">valor gerado pela negociação</div></div>
        <div className="kpi"><div className="k">Fees da agência</div><div className="v">{eur(t.fee)}</div><div className="d">{t.net ? fmt((t.fee / t.net) * 100, 'pct') : '—'} do negociado</div></div>
        <div className="kpi"><div className="k">Total gerido</div><div className="v">{eur(t.total)}</div><div className="d">negociado + técnicos + fees</div></div>
      </div>
      {!clientIds && table('Por cliente', by(rows, (r) => r.client))}
      <div className="grid">
        <div className="span-6">{table('Por meio', by(media, (r) => r.media), true)}</div>
        <div className="span-6">{table('Por fornecedor', by(media, (r) => r.supplier).slice(0, 12))}</div>
      </div>
      <div className="card">
        <div className="card-h"><h2>Compromissos com canais e estações</h2><span className="sub">acordos de TV e Rádio{clientIds ? '' : ' de todos os clientes'}, face ao investido</span></div>
        <div className="card-b" tabIndex={0} role="region" aria-label="Compromissos com canais e estações" style={{ overflowX: 'auto' }}>
          <table className="tbl">
            <thead><tr><th>Canal / estação</th><th>Grupo</th><th className="r">Acordos</th><th className="r">Compromisso</th><th className="r">Investido (líq.)</th><th style={{ minWidth: 160 }}>Consumo</th><th className="r">Poupança</th></tr></thead>
            <tbody>{stations.map((s) => (
              <tr key={s.st}>
                <td><i className="dot" style={{ background: mediaColor(s.media), marginRight: 6 }} /><b style={{ fontWeight: 600 }}>{s.st}</b></td><td className="small">{s.supplier}</td>
                <td className="r">{s.agreements} <span className="small muted">({s.closed} fechados)</span></td><td className="r">{eur(s.commit)}</td><td className="r">{eur(s.net)}</td>
                <td><div className="meter" style={{ margin: 0 }}><i style={{ width: `${Math.min(100, s.commit ? (s.net / s.commit) * 100 : 0)}%`, background: s.net >= s.commit ? 'var(--good)' : undefined }} /></div><span className="small muted">{s.commit ? fmt((s.net / s.commit) * 100, 'pct') : '—'}</span></td>
                <td className="r" style={{ color: 'var(--good)' }}>{eur(s.gross - s.net)}</td>
              </tr>
            ))}
              {stations.length === 0 && <tr><td colSpan={7} className="muted small">Sem acordos para os filtros escolhidos.</td></tr>}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function ByClient({ clientIds }: { clientIds?: string[] }) {
  const rows = useBillingRows(clientIds);
  const clients = useStore((s) => s.clients).filter((c) => !clientIds || clientIds.includes(c.id));
  const pos = useStore((s) => s.pos);
  const validated = useStore((s) => s.adopsValidated);
  return (
    <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Faturação por cliente">
      <table className="tbl">
        <thead><tr><th>Cliente</th><th className="r">Total</th><th className="r">Fees</th><th className="r">Por faturar</th><th className="r">Faturado</th><th className="r">Pago</th><th className="r">Digital por validar (AdOps)</th><th className="r">POs abertas</th><th>Condições</th></tr></thead>
        <tbody>{clients.map((c) => {
          const its = rows.filter((r) => r.clientId === c.id);
          const t = billingTotals(its);
          const pend = its.filter((r) => r.digital && r.status === 'Por faturar' && !validated[r.key]).reduce((a, r) => a + r.amount, 0);
          return (
            <tr key={c.id}>
              <td><b style={{ fontWeight: 600 }}>{c.number} · {c.name}</b><div className="small muted">{c.legalName} · NIF {c.nif ?? '—'}</div></td>
              <td className="r">{eur(t.total)}</td><td className="r">{eur(t.fees)}</td><td className="r"><b>{eur(t.toBill)}</b></td><td className="r">{eur(t.billed)}</td><td className="r">{eur(t.paid)}</td>
              <td className="r" style={{ color: pend ? 'var(--warn)' : undefined }}>{eur(pend)}</td>
              <td className="r">{pos.filter((p) => p.clientId === c.id && (p.status === 'Recebida' || p.status === 'Pedida ao cliente')).length}</td>
              <td className="small">{c.paymentDays ?? '—'} dias{c.poRequired ? ' · exige PO' : ''}{c.costCenters?.length ? ` · ${c.costCenters.length} centros de custo` : ''}</td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}
