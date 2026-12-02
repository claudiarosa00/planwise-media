import { useMemo, useState } from 'react';
import { Lock, Plus, Trash2 } from 'lucide-react';
import { useCanManageClient, useClient, useStore } from '../store/store';
import { billingItems, billingTotals, FEE_KINDS, feeKindLabel, monthsBetween, pacing, today } from '../domain/billing';
import { ALL_MEDIA } from '../domain/media';
import { uid } from '../domain/sampleData';
import { canSeeBilling } from '../domain/teams';
import { eur, fmt, monthLabel } from '../ui/format';
import { Field } from '../ui/common';
import type { Client, ClientContact, CostCenter, FeeKind, FeeRule } from '../domain/types';

type Tab = 'data' | 'contacts' | 'fees' | 'reporting';

/** Ficha de cliente: billing data, contacts, fees and the client's 360º reporting. */
export default function ClientFile() {
  const { client, campaigns, lines } = useClient();
  const update = useStore((s) => s.updateClientFile);
  const users = useStore((s) => s.users);
  const records = useStore((s) => s.billing);
  const canEdit = useCanManageClient(client?.id);
  const [tab, setTab] = useState<Tab>('fees');
  const items = useMemo(() => (client ? billingItems(client, campaigns, lines, records) : []), [client, campaigns, lines, records]);
  if (!client) return null;
  const u = (p: Partial<Client>) => update(client.id, p);
  const tabs: [Tab, string][] = [['fees', 'Fees'], ['data', 'Dados de faturação'], ['contacts', 'Contactos'], ['reporting', 'Reporting']];
  const owner = users.find((x) => x.id === client.accountOwnerId);

  return (
    <>
      <div className="page-head">
        <div>
          <div className="small muted">Ficha de cliente · Nº {client.number} · {client.sector}{owner ? ` · account: ${owner.name}` : ''}</div>
          <h1>{client.name}</h1>
          <p>Dados de faturação, contactos e fees do cliente, e o acompanhamento do planeado, do executado e do faturado.{client.fileUpdatedAt ? <span className="muted"> Última alteração a {client.fileUpdatedAt.slice(0, 10).split('-').reverse().join('/')} por {users.find((x) => x.id === client.fileUpdatedBy)?.name ?? '—'}.</span> : null}</p>
        </div>
      </div>
      <div className="tabs" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{!canEdit && k !== 'reporting' && <Lock size={11} style={{ marginLeft: 5, verticalAlign: -1, opacity: 0.6 }} role="img" aria-label="só leitura" />}</button>)}</div>
      {!canEdit && tab !== 'reporting' && <div className="lock-note" role="note"><Lock size={14} />Só leitura. A ficha de {client.name} só pode ser alterada por {owner ? owner.name + ' (account responsável)' : 'o account responsável'}, Finance, direção e IT.</div>}

      <fieldset className="lock-fs" disabled={!canEdit && tab !== 'reporting'}>
        <legend className="sr-only">Ficha de {client.name}</legend>
        {tab === 'fees' && <Fees client={client} onChange={(fees) => u({ fees })} items={items} />}
        {tab === 'data' && (
          <div className="card" style={{ maxWidth: 980 }}>
            <div className="card-h"><h2>Dados de faturação</h2><span className="sub">nome, código, setor e marcas são geridos pela equipa de IT em Settings</span></div>
            <div className="card-b form-grid three">
              <Field label="Nome"><input className="input" value={client.name} disabled /></Field>
              <Field label="Código"><input className="input mono" value={client.code} disabled /></Field>
              <Field label="Marcas"><input className="input" value={client.brands.join(', ')} disabled /></Field>
              <Field label="Denominação social" className="full"><input className="input" value={client.legalName ?? ''} onChange={(e) => u({ legalName: e.target.value })} /></Field>
              <Field label="NIF" hint={client.nif && !/^\d{9}$/.test(client.nif) ? '9 dígitos' : undefined}><input className="input mono" inputMode="numeric" maxLength={9} value={client.nif ?? ''} onChange={(e) => u({ nif: e.target.value.replace(/\D/g, '') })} /></Field>
              <Field label="Email de faturação"><input className="input" type="email" value={client.billingEmail ?? ''} onChange={(e) => u({ billingEmail: e.target.value })} /></Field>
              <Field label="Prazo de pagamento (dias)"><input className="input num" type="number" min={0} value={client.paymentDays ?? ''} onChange={(e) => u({ paymentDays: e.target.value === '' ? undefined : Number(e.target.value) })} /></Field>
              <Field label="Morada de faturação" className="full"><input className="input" value={client.billingAddress ?? ''} onChange={(e) => u({ billingAddress: e.target.value })} /></Field>
              <Field label="Account responsável"><select className="select" value={client.accountOwnerId ?? ''} onChange={(e) => u({ accountOwnerId: e.target.value || undefined })}><option value="">—</option>{users.map((x) => <option key={x.id} value={x.id}>{x.name}{x.role ? ` · ${x.role}` : ''}</option>)}</select></Field>
              <Field label="Início do contrato"><input className="input" type="date" value={client.contractStart ?? ''} onChange={(e) => u({ contractStart: e.target.value || undefined })} /></Field>
              <Field label="Fim do contrato"><input className="input" type="date" value={client.contractEnd ?? ''} min={client.contractStart} onChange={(e) => u({ contractEnd: e.target.value || undefined })} /></Field>
              <Field label="Faturas com nota de encomenda (PO)"><label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={!!client.poRequired} onChange={(e) => u({ poRequired: e.target.checked })} />O cliente exige nº de PO em cada fatura</label></Field>
              <Field label="Notas" className="full"><textarea className="input" rows={3} value={client.clientNotes ?? ''} onChange={(e) => u({ clientNotes: e.target.value })} /></Field>
            </div>
          </div>
        )}
        {tab === 'data' && <CostCenters items={client.costCenters ?? []} onChange={(costCenters) => u({ costCenters })} />}
        {tab === 'contacts' && <Contacts contacts={client.contacts ?? []} onChange={(contacts) => u({ contacts })} />}
      </fieldset>
      {tab === 'reporting' && <Reporting items={items} />}
    </>
  );
}

function Fees({ client, onChange, items }: { client: Client; onChange: (f: FeeRule[]) => void; items: ReturnType<typeof billingItems> }) {
  const fin = useStore((st) => canSeeBilling(st.users.find((x) => x.id === st.currentUserId)));
  const fees = client.fees ?? [];
  const set = (id: string, p: Partial<FeeRule>) => onChange(fees.map((f) => (f.id === id ? { ...f, ...p } : f)));
  const add = (kind: FeeKind) => onChange([...fees, { id: uid('fee'), kind, label: feeKindLabel(kind), ...(kind === 'commission' || kind === 'techPct' ? { pct: 5 } : { amount: 1000 }), start: today().slice(0, 8) + '01' }]);
  const byFee = (id: string) => items.filter((i) => i.key.startsWith(`fee|${id}|`)).reduce((a, i) => a + i.amount, 0);
  const t = billingTotals(items);
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="kpis">
        <div className="kpi hero"><div className="k">Fees (todas as campanhas)</div><div className="v">{eur(t.fees)}</div><div className="d">{t.media ? fmt((t.fees / t.media) * 100, 'pct') : '—'} do media líquido</div></div>
        <div className="kpi"><div className="k">Media líquido</div><div className="v">{eur(t.media)}</div><div className="d">custos técnicos {eur(t.tech)}</div></div>
        <div className="kpi"><div className="k">Total a faturar</div><div className="v">{eur(t.total)}</div><div className="d">sem IVA</div></div>
        {fin && <div className="kpi"><div className="k">Fees já faturados</div><div className="v">{eur(items.filter((i) => i.kind === 'fee' && i.status !== 'Por faturar').reduce((a, i) => a + i.amount, 0))}</div><div className="d">por faturar {eur(items.filter((i) => i.kind === 'fee' && i.status === 'Por faturar').reduce((a, i) => a + i.amount, 0))}</div></div>}
      </div>
      <div className="card">
        <div className="card-h"><h2>Estrutura de fees</h2><span className="sub">aplicada automaticamente na faturação de todas as campanhas do cliente</span></div>
        <div className="card-b stack" style={{ gap: 10 }}>
          {fees.length === 0 && <div className="empty small">Sem fees definidos. Adicione o primeiro abaixo.</div>}
          {fees.map((f) => {
            const k = FEE_KINDS.find((x) => x.kind === f.kind)!;
            const pctKind = k.unit === '%';
            return (
              <div key={f.id} className="fee-row">
                <div className="fee-main">
                  <Field label="Tipo"><select className="select" value={f.kind} onChange={(e) => { const kind = e.target.value as FeeKind; const pk = kind === 'commission' || kind === 'techPct'; set(f.id, { kind, pct: pk ? f.pct ?? 5 : undefined, amount: pk ? undefined : f.amount ?? 1000, media: kind === 'retainer' || kind === 'techPct' ? undefined : f.media }); }}>{FEE_KINDS.map((x) => <option key={x.kind} value={x.kind}>{x.label}</option>)}</select></Field>
                  <Field label="Designação (aparece na fatura)"><input className="input" value={f.label} onChange={(e) => set(f.id, { label: e.target.value })} /></Field>
                  {pctKind
                    ? <Field label="Percentagem (%)"><input className="input num" type="number" step={0.5} min={0} value={f.pct ?? ''} onChange={(e) => set(f.id, { pct: e.target.value === '' ? undefined : Number(e.target.value) })} /></Field>
                    : <Field label={f.kind === 'retainer' ? 'Valor por mês (€)' : 'Valor por campanha (€)'}><input className="input num" type="number" step={100} min={0} value={f.amount ?? ''} onChange={(e) => set(f.id, { amount: e.target.value === '' ? undefined : Number(e.target.value) })} /></Field>}
                  <Field label="Início"><input className="input" type="date" value={f.start ?? ''} onChange={(e) => set(f.id, { start: e.target.value || undefined })} /></Field>
                  <Field label="Fim"><input className="input" type="date" value={f.end ?? ''} min={f.start} onChange={(e) => set(f.id, { end: e.target.value || undefined })} /></Field>
                  <div className="fee-total"><span className="small muted">Valor gerado</span><b>{eur(byFee(f.id))}</b></div>
                  <button type="button" className="btn icon ghost" aria-label={`Remover ${f.label}`} title="Remover fee" onClick={() => onChange(fees.filter((x) => x.id !== f.id))}><Trash2 size={14} /></button>
                </div>
                {(f.kind === 'commission' || f.kind === 'campaign') && (
                  <div className="row small" style={{ gap: 6 }}>
                    <span className="muted">Aplica-se a:</span>
                    <div className="seg" role="group" aria-label={`Meios de ${f.label}`}>
                      <button type="button" className={!f.media?.length ? 'on' : ''} onClick={() => set(f.id, { media: undefined })}>Todos os meios</button>
                      {ALL_MEDIA.map((m) => <button type="button" key={m} aria-pressed={!!f.media?.includes(m)} className={f.media?.includes(m) ? 'on' : ''} onClick={() => { const cur = f.media ?? []; const next = cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m]; set(f.id, { media: next.length ? next : undefined }); }}>{m}</button>)}
                    </div>
                  </div>
                )}
                <span className="small muted">{k.hint}.</span>
              </div>
            );
          })}
          <div className="row">
            <span className="small muted edit-only">Adicionar:</span>
            {FEE_KINDS.map((k) => <button type="button" key={k.kind} className="btn sm" onClick={() => add(k.kind)}><Plus size={13} />{k.label}</button>)}
          </div>
        </div>
      </div>
    </div>
  );
}

function CostCenters({ items, onChange }: { items: CostCenter[]; onChange: (c: CostCenter[]) => void }) {
  const set = (id: string, p: Partial<CostCenter>) => onChange(items.map((c) => (c.id === id ? { ...c, ...p } : c)));
  return (
    <div className="card" style={{ maxWidth: 980, marginTop: 16 }}>
      <div className="card-h"><h2>Centros de custo</h2><span className="sub">quando existem, cada pedido de compra tem de indicar o seu centro de custo</span></div>
      <div className="card-b stack">
        <table className="tbl">
          <thead><tr><th>Código</th><th>Designação</th><th><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>
            {items.map((c) => (
              <tr key={c.id}>
                <td style={{ width: 180 }}><input className="input mono" style={{ height: 28 }} aria-label="Código do centro de custo" value={c.code} onChange={(e) => set(c.id, { code: e.target.value.toUpperCase() })} /></td>
                <td><input className="input" style={{ height: 28 }} aria-label="Designação do centro de custo" value={c.name} onChange={(e) => set(c.id, { name: e.target.value })} /></td>
                <td style={{ width: 40 }}><button type="button" className="btn icon ghost" aria-label={`Remover ${c.code}`} onClick={() => onChange(items.filter((x) => x.id !== c.id))}><Trash2 size={14} /></button></td>
              </tr>
            ))}
            {items.length === 0 && <tr><td colSpan={3} className="muted small">Este cliente não usa centros de custo.</td></tr>}
          </tbody>
        </table>
        <button type="button" className="btn sm" style={{ justifySelf: 'start' }} onClick={() => onChange([...items, { id: uid('cc'), code: '', name: '' }])}><Plus size={13} />Adicionar centro de custo</button>
      </div>
    </div>
  );
}

function Contacts({ contacts, onChange }: { contacts: ClientContact[]; onChange: (c: ClientContact[]) => void }) {
  const set = (id: string, p: Partial<ClientContact>) => onChange(contacts.map((c) => (c.id === id ? { ...c, ...p } : c)));
  return (
    <div className="card" style={{ maxWidth: 980 }}>
      <div className="card-h"><h2>Contactos do cliente</h2></div>
      <div className="card-b stack">
        <table className="tbl">
          <thead><tr><th>Nome</th><th>Função</th><th>Email</th><th>Telefone</th><th><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>
            {contacts.map((c) => (
              <tr key={c.id}>
                <td><input className="input" style={{ height: 28 }} aria-label="Nome" value={c.name} onChange={(e) => set(c.id, { name: e.target.value })} /></td>
                <td><input className="input" style={{ height: 28 }} aria-label="Função" value={c.role} onChange={(e) => set(c.id, { role: e.target.value })} /></td>
                <td><input className="input" style={{ height: 28 }} type="email" aria-label="Email" value={c.email} onChange={(e) => set(c.id, { email: e.target.value })} /></td>
                <td><input className="input" style={{ height: 28 }} aria-label="Telefone" value={c.phone ?? ''} onChange={(e) => set(c.id, { phone: e.target.value })} /></td>
                <td style={{ width: 40 }}><button type="button" className="btn icon ghost" aria-label={`Remover ${c.name}`} onClick={() => onChange(contacts.filter((x) => x.id !== c.id))}><Trash2 size={14} /></button></td>
              </tr>
            ))}
            {contacts.length === 0 && <tr><td colSpan={5} className="muted small">Sem contactos.</td></tr>}
          </tbody>
        </table>
        <button type="button" className="btn sm" style={{ justifySelf: 'start' }} onClick={() => onChange([...contacts, { id: uid('ct'), name: '', role: '', email: '' }])}><Plus size={13} />Adicionar contacto</button>
      </div>
    </div>
  );
}

/** Planned vs. delivered vs. billed, per campaign and per month. */
function Reporting({ items }: { items: ReturnType<typeof billingItems> }) {
  const { campaigns, lines } = useClient();
  const fin = useStore((s) => canSeeBilling(s.users.find((u) => u.id === s.currentUserId)));
  const day = today();
  const rows = campaigns.map((c) => {
    const ls = lines.filter((l) => l.campaignId === c.id);
    const planned = ls.reduce((a, l) => a + (l.values.net ?? 0), 0);
    const real = ls.reduce((a, l) => a + (l.actual?.spend ?? 0), 0);
    const expected = ls.reduce((a, l) => a + (l.values.net ?? 0) * pacing(l, day).elapsed, 0);
    const its = items.filter((i) => i.campaignId === c.id);
    const t = billingTotals(its);
    return { c, planned, real, expected, fees: t.fees, total: t.total, billed: t.billed, paid: t.paid };
  }).sort((a, b) => a.c.start.localeCompare(b.c.start));
  const client = billingTotals(items.filter((i) => !i.campaignId));
  const sum = (k: 'planned' | 'real' | 'fees' | 'total' | 'billed' | 'paid' | 'expected') => rows.reduce((a, r) => a + r[k], 0);
  const months = items.length ? monthsBetween(items[0].month, items[items.length - 1].month) : [];
  const byMonth = months.map((m) => { const its = items.filter((i) => i.month === m); const t = billingTotals(its); return { m, ...t }; });
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="kpis">
        <div className="kpi hero"><div className="k">Planeado (media líq.)</div><div className="v">{eur(sum('planned'))}</div><div className="d">{campaigns.length} campanhas</div></div>
        <div className="kpi"><div className="k">Executado (real)</div><div className="v">{eur(sum('real'))}</div><div className="d">{sum('planned') ? fmt((sum('real') / sum('planned')) * 100, 'pct') : '—'} do planeado · esperado à data {eur(sum('expected'))}</div></div>
        <div className="kpi"><div className="k">Fees</div><div className="v">{eur(sum('fees') + client.fees)}</div><div className="d">inclui {eur(client.fees)} de fees mensais</div></div>
        {fin && <div className="kpi"><div className="k">Faturado</div><div className="v">{eur(sum('billed') + client.billed)}</div><div className="d">pago {eur(sum('paid') + client.paid)}</div></div>}
        {fin && <div className="kpi"><div className="k">Por faturar</div><div className="v">{eur(sum('total') + client.total - sum('billed') - client.billed)}</div><div className="d">sem IVA</div></div>}
      </div>
      <div className="card">
        <div className="card-h"><h2>Por campanha</h2><span className="sub">planeado, executado (acompanhamento) e faturação</span></div>
        <div className="card-b" tabIndex={0} role="region" aria-label="Reporting por campanha" style={{ overflowX: 'auto' }}>
          <table className="tbl">
            <thead><tr><th>Campanha</th><th>Estado</th><th className="r">Budget</th><th className="r">Planeado</th><th className="r">Executado</th><th className="r">Execução</th><th className="r">Fees</th><th className="r">Total a faturar</th>{fin && <><th className="r">Faturado</th><th className="r">Pago</th></>}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.c.id}>
                  <td><b style={{ fontWeight: 600 }}>{r.c.number} · {r.c.name}</b><div className="small muted">{r.c.brand}</div></td>
                  <td>{r.c.status}</td>
                  <td className="r">{eur(r.c.budget)}</td>
                  <td className="r">{eur(r.planned)}</td>
                  <td className="r">{r.real ? eur(r.real) : '—'}</td>
                  <td className="r">{r.planned && r.real ? fmt((r.real / r.planned) * 100, 'pct') : '—'}</td>
                  <td className="r">{eur(r.fees)}</td>
                  <td className="r">{eur(r.total)}</td>
                  {fin && <><td className="r">{eur(r.billed)}</td><td className="r">{eur(r.paid)}</td></>}
                </tr>
              ))}
              {client.total > 0 && (
                <tr><td><b style={{ fontWeight: 600 }}>Fees mensais do cliente</b><div className="small muted">sem campanha associada</div></td><td /><td /><td /><td /><td /><td className="r">{eur(client.fees)}</td><td className="r">{eur(client.total)}</td>{fin && <><td className="r">{eur(client.billed)}</td><td className="r">{eur(client.paid)}</td></>}</tr>
              )}
            </tbody>
            <tfoot><tr><td>Total</td><td /><td className="r">{eur(campaigns.reduce((a, c) => a + c.budget, 0))}</td><td className="r">{eur(sum('planned'))}</td><td className="r">{eur(sum('real'))}</td><td className="r">{sum('planned') ? fmt((sum('real') / sum('planned')) * 100, 'pct') : '—'}</td><td className="r">{eur(sum('fees') + client.fees)}</td><td className="r">{eur(sum('total') + client.total)}</td>{fin && <><td className="r">{eur(sum('billed') + client.billed)}</td><td className="r">{eur(sum('paid') + client.paid)}</td></>}</tr></tfoot>
          </table>
        </div>
      </div>
      <div className="card">
        <div className="card-h"><h2>Por mês</h2><span className="sub">faturação prevista (media pro rata aos dias de cada inserção + fees)</span></div>
        <div className="card-b" tabIndex={0} role="region" aria-label="Reporting por mês" style={{ overflowX: 'auto' }}>
          <table className="tbl">
            <thead><tr><th>Mês</th><th className="r">Media</th><th className="r">Custos técnicos</th><th className="r">Fees</th><th className="r">Total</th>{fin && <><th className="r">Faturado</th><th className="r">Por faturar</th></>}</tr></thead>
            <tbody>{byMonth.map((r) => (
              <tr key={r.m}><td>{monthLabel(r.m)}</td><td className="r">{eur(r.media)}</td><td className="r">{eur(r.tech)}</td><td className="r">{eur(r.fees)}</td><td className="r"><b>{eur(r.total)}</b></td>{fin && <><td className="r">{eur(r.billed)}</td><td className="r">{eur(r.toBill)}</td></>}</tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
