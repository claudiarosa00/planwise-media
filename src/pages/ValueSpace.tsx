import { useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, FileSpreadsheet, Loader2, Search } from 'lucide-react';
import { saveFile } from '../export/download';
import type { Negotiation } from '../domain/types';
import { useStore } from '../store/store';
import { minerRows, sum, measure, type MinerRow } from '../domain/miner';
import { negotiationUsage } from '../domain/negotiations';
import { mediaColor } from '../domain/media';
import { eur, fmt } from '../ui/format';
import { Value } from './FinanceSpace';

type Tab = 'overview' | 'deals' | 'suppliers';

/**
 * Value team: the value the agency generates for every client through negotiation — savings
 * against rate card, agreements with TV channels and radio stations and their consumption,
 * and the agency's volume with each media owner.
 */
export default function ValueSpace() {
  const [tab, setTab] = useState<Tab>('overview');
  const clients = useStore((s) => s.clients);
  const [clientId, setClientId] = useState('');
  const ids = clientId ? [clientId] : undefined;
  return (
    <>
      <div className="page-head">
        <div><h1>Value</h1><p>{clientId ? clients.find((c) => c.id === clientId)?.name : 'Todos os clientes da agência'}</p></div>
        <div className="actions">
          <select className="select" style={{ width: 'auto' }} aria-label="Cliente" value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">Todos os clientes</option>{[...clients].sort((a, b) => a.name.localeCompare(b.name, 'pt')).map((c) => <option key={c.id} value={c.id}>{c.number} · {c.name}</option>)}
          </select>
        </div>
      </div>
      <div className="tabs" role="tablist">
        {([['overview', 'Valor gerado'], ['deals', 'Negociações e compromissos'], ['suppliers', 'Fornecedores']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'overview' && <Value clientIds={ids} />}
      {tab === 'deals' && <Deals clientIds={ids} />}
      {tab === 'suppliers' && <Suppliers clientIds={ids} />}
    </>
  );
}

/** Every TV / radio agreement with its consumption, discount tier and what is at risk. */
function Deals({ clientIds }: { clientIds?: string[] }) {
  const clients = useStore((s) => s.clients);
  const campaigns = useStore((s) => s.campaigns);
  const lines = useStore((s) => s.lines);
  const negotiations = useStore((s) => s.negotiations);
  const setActive = useStore((s) => s.setActiveClient);
  const go = useStore((s) => s.go);
  const years = [...new Set(negotiations.map((n) => String(n.year)))].sort();
  const [year, setYear] = useState(years.includes(String(new Date().getFullYear())) ? String(new Date().getFullYear()) : years.slice(-1)[0] ?? 'Todos');
  const [only, setOnly] = useState<'all' | 'risk'>('all');
  const [q, setQ] = useState('');
  const [media, setMedia] = useState('');
  const [status, setStatus] = useState('');
  const [group, setGroup] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const notify = useStore((s) => s.notify);
  const settings = useStore((s) => s.settings);
  const groups = [...new Set(negotiations.map((n) => n.supplier))].sort();
  const rows = useMemo(() => negotiations
    .filter((n) => (!clientIds || clientIds.includes(n.clientId)) && (year === 'Todos' || String(n.year) === year) && (!media || n.media === media) && (!status || n.status === status) && (!group || n.supplier === group)
      && (!q || `${n.station} ${n.supplier} ${clients.find((c) => c.id === n.clientId)?.name ?? ''} ${n.notes}`.toLowerCase().includes(q.toLowerCase())))
    .map((n) => {
      const u = negotiationUsage(n, campaigns, lines);
      const next = [...n.tiers].sort((a, b) => a.minGross - b.minGross).find((t) => u.gross < t.minGross);
      const risk = n.commitment > 0 && u.consumption < 0.9;
      return { n, u, next, risk, client: clients.find((c) => c.id === n.clientId) };
    })
    .sort((a, b) => Number(b.risk) - Number(a.risk) || b.n.commitment - a.n.commitment), [negotiations, campaigns, lines, clients, clientIds, year, media, status, group, q]);
  const shown = rows.filter((r) => only === 'all' || r.risk);
  const commit = rows.reduce((a, r) => a + r.n.commitment, 0);
  const net = rows.reduce((a, r) => a + r.u.net, 0);
  const gap = rows.reduce((a, r) => a + Math.max(0, r.n.commitment - r.u.net), 0);
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row" style={{ gap: 8 }}>
        <div className="seg" role="group" aria-label="Ano">{['Todos', ...years].map((y) => <button key={y} className={year === y ? 'on' : ''} onClick={() => setYear(y)}>{y}</button>)}</div>
        <div className="seg" role="group" aria-label="Mostrar"><button className={only === 'all' ? 'on' : ''} onClick={() => setOnly('all')}>Todos os acordos</button><button className={only === 'risk' ? 'on' : ''} onClick={() => setOnly('risk')}>Abaixo do compromisso</button></div>
        <button className="btn sm primary" style={{ marginLeft: 'auto' }} disabled={busy || !shown.length} onClick={async () => {
          setBusy(true);
          try {
            const { negotiationsWorkbookBytes } = await import('../export/excel');
            const bytes = await negotiationsWorkbookBytes(shown.map((r) => ({ n: r.n, u: r.u, client: r.client?.name ?? '', next: r.next })), settings.agency, year);
            const r = await saveFile(`negociacoes_${year}_${new Date().toISOString().slice(0, 10)}.xlsx`, bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ['Value']);
            notify(r === 'saved' ? `${shown.length} acordos exportados` : 'Não foi possível exportar');
          } finally { setBusy(false); }
        }}>{busy ? <Loader2 size={13} className="spin" /> : <FileSpreadsheet size={13} />}Exportar Excel</button>
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 320 }}><Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--ink-3)' }} /><input className="input" style={{ paddingLeft: 30 }} placeholder="Canal, estação, grupo, cliente…" aria-label="Procurar acordos" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="select" style={{ width: 'auto' }} aria-label="Meio" value={media} onChange={(e) => setMedia(e.target.value)}><option value="">TV e Rádio</option><option>TV</option><option>Rádio</option></select>
        <select className="select" style={{ width: 'auto' }} aria-label="Grupo de media" value={group} onChange={(e) => setGroup(e.target.value)}><option value="">Todos os grupos</option>{groups.map((g) => <option key={g}>{g}</option>)}</select>
        <select className="select" style={{ width: 'auto' }} aria-label="Estado do acordo" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todos os estados</option>{['Em negociação', 'Proposta enviada', 'Fechado'].map((x) => <option key={x}>{x}</option>)}</select>
      </div>
      <div className="kpis">
        <div className="kpi hero"><div className="k">Compromissos</div><div className="v">{eur(commit)}</div><div className="d">{rows.length} acordos · {rows.filter((r) => r.n.status === 'Fechado').length} fechados</div></div>
        <div className="kpi"><div className="k">Investido (líquido)</div><div className="v">{eur(net)}</div><div className="d">{commit ? fmt((net / commit) * 100, 'pct') : '—'} do compromisso</div></div>
        <div className="kpi"><div className="k">Por cumprir</div><div className="v" style={{ color: gap ? 'var(--warn)' : undefined }}>{eur(gap)}</div><div className="d">{rows.filter((r) => r.risk).length} acordos abaixo de 90%</div></div>
        <div className="kpi"><div className="k">Poupança nos acordos</div><div className="v" style={{ color: 'var(--good)' }}>{eur(rows.reduce((a, r) => a + r.u.gross - r.u.net, 0))}</div><div className="d">face ao valor de tabela</div></div>
      </div>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Acordos com canais e estações">
        <table className="tbl">
          <thead><tr><th>Canal / estação</th><th>Cliente</th>{year === 'Todos' && <th className="r">Ano</th>}<th>Estado</th><th className="r">Desconto</th><th title="Desconto extra do próximo escalão e investimento bruto que falta para lá chegar">Próximo escalão</th><th className="r">Compromisso</th><th className="r">Investido</th><th style={{ minWidth: 150 }}>Consumo</th><th className="r">Share no meio</th><th><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>
            {shown.map(({ n, u, next, risk, client }) => [
              <tr key={n.id}>
                <td><button className="btn icon ghost" aria-expanded={open === n.id} aria-label={`${open === n.id ? 'Esconder' : 'Ver'} condições de ${n.station} (${client?.name ?? ''})`} onClick={() => setOpen(open === n.id ? null : n.id)} style={{ marginRight: 4 }}><ChevronDown size={14} style={{ transform: open === n.id ? 'none' : 'rotate(-90deg)' }} /></button><i className="dot" style={{ background: mediaColor(n.media), marginRight: 6 }} /><b style={{ fontWeight: 600 }}>{n.station}</b><div className="small muted">{n.supplier} · {n.media}</div></td>
                <td className="small" style={{ whiteSpace: 'nowrap' }}>{client ? `${client.number} · ${client.name}` : '—'}</td>
                {year === 'Todos' && <td className="r">{n.year}</td>}
                <td><span className={'pill ' + (n.status === 'Fechado' ? 'good' : n.status === 'Proposta enviada' ? 'warn' : 'neutral')}>{n.status}</span></td>
                <td className="r">{fmt(u.effectiveDiscount, 'pct')}</td>
                <td className="small" style={{ whiteSpace: 'nowrap' }} title={next ? `Faltam ${eur(next.minGross - u.gross)} de investimento bruto para mais ${fmt(next.extraDiscount, 'pct')} de desconto` : undefined}>{next ? <><b>+{fmt(next.extraDiscount, 'pct')}</b> <span className="muted">a</span> {eur(next.minGross - u.gross)}</> : n.tiers.length ? <span className="pill good">máximo</span> : '—'}</td>
                <td className="r">{eur(n.commitment)}</td>
                <td className="r">{eur(u.net)}</td>
                <td>
                  <div className="meter" style={{ margin: 0 }}><i style={{ width: `${Math.min(100, u.consumption * 100)}%`, background: u.consumption >= 1 ? 'var(--good)' : risk ? 'var(--warn)' : undefined }} /></div>
                  <span className="small muted">{n.commitment ? fmt(u.consumption * 100, 'pct') : 'sem compromisso'}</span>{risk && <span className="pill warn" style={{ marginLeft: 6 }}><AlertTriangle size={11} />abaixo</span>}
                </td>
                <td className="r small">{fmt(u.share * 100, 'pct')}{n.minSharePct ? <div className={u.share * 100 < n.minSharePct ? '' : 'muted'} style={{ color: u.share * 100 < n.minSharePct ? 'var(--warn)' : undefined }}>mín. {fmt(n.minSharePct, 'pct')}</div> : null}</td>
                <td><button className="btn sm ghost" title="Abrir o acordo nas negociações do cliente" onClick={() => { useStore.setState({ space: 'clients' }); setActive(n.clientId); go('negotiations'); }}>Editar</button></td>
              </tr>,
              open === n.id && <tr key={n.id + '-d'} className="group-row"><td colSpan={year === 'Todos' ? 11 : 10}><Terms n={n} /></td></tr>,
            ])}
            {!shown.length && <tr><td colSpan={year === 'Todos' ? 11 : 10} className="muted small">{only === 'risk' ? 'Todos os acordos estão a 90% ou mais do compromisso.' : 'Sem acordos para os filtros escolhidos.'}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The agency's volume with each media owner, across clients: the base for agency-level deals. */
function Suppliers({ clientIds }: { clientIds?: string[] }) {
  const clients = useStore((s) => s.clients);
  const campaigns = useStore((s) => s.campaigns);
  const lines = useStore((s) => s.lines);
  const all = useMemo(() => minerRows(clients, campaigns, lines), [clients, campaigns, lines]);
  const years = [...new Set(all.map((r) => r.year))].sort();
  const [year, setYear] = useState('Todos');
  const rows = all.filter((r) => r.kind === 'Media' && (!clientIds || clients.some((c) => clientIds.includes(c.id) && c.name === r.client)) && (year === 'Todos' || r.year === year));
  const m = new Map<string, MinerRow[]>();
  for (const r of rows) m.set(r.supplier, [...(m.get(r.supplier) ?? []), r]);
  const total = sum(rows).net;
  const list = [...m].map(([k, rs]) => ({ k, a: sum(rs), media: [...new Set(rs.map((r) => r.media))], clients: new Set(rs.map((r) => r.client)).size })).sort((a, b) => b.a.net - a.a.net);
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="seg" role="group" aria-label="Ano" style={{ justifySelf: 'start' }}>{['Todos', ...years].map((y) => <button key={y} className={year === y ? 'on' : ''} onClick={() => setYear(y)}>{y}</button>)}</div>
      <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Volume por fornecedor">
        <table className="tbl">
          <thead><tr><th>Fornecedor</th><th>Meios</th><th className="r">Clientes</th><th className="r">Valor de tabela</th><th className="r">Negociado</th><th className="r">Poupança</th><th className="r">Desconto</th><th style={{ minWidth: 140 }}>Peso no volume da agência</th></tr></thead>
          <tbody>
            {list.map(({ k, a, media, clients: n }) => (
              <tr key={k}>
                <td><b style={{ fontWeight: 600 }}>{k}</b></td>
                <td className="small">{media.map((x) => <span key={x} style={{ marginRight: 8, whiteSpace: 'nowrap' }}><i className="dot" style={{ background: mediaColor(x), marginRight: 4 }} />{x}</span>)}</td>
                <td className="r">{n}</td><td className="r">{eur(a.gross)}</td><td className="r"><b>{eur(a.net)}</b></td>
                <td className="r" style={{ color: 'var(--good)' }}>{eur(a.gross - a.net)}</td><td className="r">{fmt(measure(a, 'discount'), 'pct')}</td>
                <td><div className="meter" style={{ margin: 0 }}><i style={{ width: `${total ? (a.net / total) * 100 : 0}%` }} /></div><span className="small muted">{total ? fmt((a.net / total) * 100, 'pct') : '—'}</span></td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={8} className="muted small">Sem investimento para os filtros escolhidos.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Full terms of one agreement. */
function Terms({ n }: { n: Negotiation }) {
  const users = useStore((s) => s.users);
  const dayparts = Object.entries(n.discountMatrix?.[n.station] ?? {});
  const f = (k: string, v: string) => <div><div className="small muted">{k}</div><div style={{ fontWeight: 600 }}>{v}</div></div>;
  return (
    <div className="stack" style={{ gap: 10, padding: '4px 2px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
        {f('Desconto base', fmt(n.baseDiscount, 'pct'))}
        {f('Bónus de GRP', fmt(n.bonusPct, 'pct'))}
        {f('CPP garantido', n.cppGuaranteed ? eur(n.cppGuaranteed) : '—')}
        {f('Target', n.target)}
        {f('Sobretaxa de posição', fmt(n.positionSurchargePct, 'pct'))}
        {f('Share mínimo', n.minSharePct ? fmt(n.minSharePct, 'pct') : '—')}
      </div>
      {dayparts.length > 0 && <div className="small"><b>Desconto por daypart:</b> {dayparts.map(([d, v]) => `${d} ${fmt(v, 'pct')}`).join(' · ')}</div>}
      {n.tiers.length > 0 && <div className="small"><b>Escalões:</b> {[...n.tiers].sort((a, b) => a.minGross - b.minGross).map((t) => `a partir de ${eur(t.minGross)} bruto +${fmt(t.extraDiscount, 'pct')}`).join(' · ')}</div>}
      {n.notes && <div className="small"><b>Notas:</b> {n.notes}</div>}
      {n.log.length > 0 && <div className="small muted"><b>Histórico:</b> {n.log.slice(-3).map((l) => `${l.at.slice(0, 10).split('-').reverse().join('/')} ${users.find((u) => u.id === l.by)?.name ?? ''}: ${l.text}`).join(' · ')}</div>}
    </div>
  );
}
