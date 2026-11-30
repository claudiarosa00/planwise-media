import { useState } from 'react';
import { useStore } from '../store/store';
import { billingTotals } from '../domain/billing';
import { BillingTable, POList, useBillingRows } from './Billing';
import { eur } from '../ui/format';

/** Finance space: invoicing of every client, purchase orders and a summary per client. Only Finance (and management/IT) see it. */
export default function FinanceSpace() {
  const [tab, setTab] = useState<'billing' | 'pos' | 'clients'>('billing');
  const rows = useBillingRows();
  const clients = useStore((s) => s.clients);
  const pos = useStore((s) => s.pos);
  const validated = useStore((s) => s.adopsValidated);
  return (
    <>
      <div className="page-head"><div><h1>Finance</h1></div></div>
      <div className="tabs" role="tablist">
        {([['billing', 'Faturação'], ['pos', 'Pedidos de compra'], ['clients', 'Por cliente']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'billing' && <BillingTable />}
      {tab === 'pos' && <POList />}
      {tab === 'clients' && (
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
      )}
    </>
  );
}
