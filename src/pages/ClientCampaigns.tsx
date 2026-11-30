import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Plus, Search, Trash2 } from 'lucide-react';
import { useClient, useStore } from '../store/store';
import { eur, shortDate } from '../ui/format';
import { ConfirmButton, rowKeys } from '../ui/common';
import { ClientFilterBar, filterCampaigns } from './ClientDashboard';
import type { Campaign } from '../domain/types';

const statusCls: Record<string, string> = { Rascunho: 'neutral', 'Em aprovação': 'warn', Aprovada: 'good', 'Em curso': 'brand', Terminada: 'neutral' };
type SortKey = 'number' | 'name' | 'brand' | 'start' | 'budget' | 'planned' | 'lines' | 'status';
const PAGE = 50;

export default function ClientCampaigns() {
  const { client, campaigns, lines } = useClient();
  const filters = useStore((s) => s.filters);
  const openCampaign = useStore((s) => s.openCampaign);
  const createCampaign = useStore((s) => s.createCampaign);
  const duplicate = useStore((s) => s.duplicateCampaign);
  const del = useStore((s) => s.deleteCampaign);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: 'start', dir: -1 });
  const [page, setPage] = useState(0);

  const stats = useMemo(() => {
    const m = new Map<string, { planned: number; lines: number; b: number; p: number; mix?: string; mixLabel?: string }>();
    for (const l of lines) {
      const s = m.get(l.campaignId) ?? { planned: 0, lines: 0, b: 0, p: 0 };
      s.planned += l.values.total ?? 0; s.lines++;
      if (l.campaignType === 'Performance') s.p++; else s.b++;
      m.set(l.campaignId, s);
    }
    for (const s of m.values()) { s.mix = s.b && s.p ? 'neutral' : s.p ? 'good' : 'brand'; s.mixLabel = s.b && s.p ? 'Branding + Perf.' : s.p ? 'Performance' : 'Branding'; }
    return m;
  }, [lines]);

  const rows = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const val = (c: Campaign): string | number => {
      switch (sort.k) {
        case 'planned': return stats.get(c.id)?.planned ?? 0;
        case 'lines': return stats.get(c.id)?.lines ?? 0;
        case 'budget': return c.budget;
        default: return c[sort.k];
      }
    };
    return filterCampaigns(campaigns, filters)
      .filter((c) => !ql || `${c.number} ${c.name} ${c.code} ${c.brand}`.toLowerCase().includes(ql))
      .sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; });
  }, [campaigns, filters, q, sort, stats]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const pg = Math.min(page, pages - 1);
  const shown = rows.slice(pg * PAGE, pg * PAGE + PAGE);
  const th = (k: SortKey, label: string, r = false) => (
    <th className={r ? 'r' : ''} aria-sort={sort.k === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="th-sort" onClick={() => setSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : k === 'name' || k === 'brand' ? 1 : -1 }))}>{label}{sort.k === k && (sort.dir === 1 ? <ArrowUp size={11} style={{ verticalAlign: -1, marginLeft: 3 }} /> : <ArrowDown size={11} style={{ verticalAlign: -1, marginLeft: 3 }} />)}</button>
    </th>
  );

  if (!client) return null;
  return (
    <>
      <div className="page-head">
        <div><h1>Campanhas · {client.name}</h1><p>{campaigns.length} campanhas no total. Clique numa linha para abrir o construtor da campanha.</p></div>
        <div className="actions"><button className="btn primary" onClick={createCampaign}><Plus size={15} />Nova campanha</button></div>
      </div>
      <div className="row" style={{ marginBottom: 10 }}>
        <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: 420 }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--ink-3)' }} />
          <input className="input" style={{ paddingLeft: 30 }} placeholder="Procurar por nº, nome, código ou marca…" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} aria-label="Procurar campanhas" />
        </div>
      </div>
      <ClientFilterBar campaigns={campaigns} lines={lines} />
      <div className="tbl-wrap">
        <table className="tbl">
          <thead><tr>{th('number', 'Nº')}{th('name', 'Campanha')}<th>Código</th>{th('brand', 'Marca')}<th>Branding / Perf.</th>{th('status', 'Estado')}{th('start', 'Período')}{th('lines', 'Inserções', true)}{th('planned', 'Planeado', true)}{th('budget', 'Budget', true)}<th className="r">% budget</th><th><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>
            {shown.map((c) => {
              const s = stats.get(c.id);
              const use = c.budget ? (s?.planned ?? 0) / c.budget : 0;
              return (
                <tr key={c.id} className="clickable" onClick={() => openCampaign(c.id, 'insertions')} {...rowKeys(() => openCampaign(c.id, 'insertions'))}>
                  <td className="num muted">{c.number}</td>
                  <td><b style={{ fontWeight: 600 }}>{c.name || <em className="muted">Sem nome</em>}</b></td>
                  <td className="mono small">{c.code}</td><td>{c.brand}</td>
                  <td>{s?.mix ? <span className={'pill ' + s.mix}>{s.mixLabel}</span> : <span className="muted">—</span>}</td>
                  <td><span className={'pill ' + statusCls[c.status]}>{c.status}</span></td>
                  <td className="muted">{shortDate(c.start)} – {shortDate(c.end)} {c.year}</td>
                  <td className="r">{s?.lines ?? 0}</td><td className="r">{eur(s?.planned ?? 0)}</td><td className="r muted">{eur(c.budget)}</td>
                  <td className="r"><span style={{ color: use > 1 ? 'var(--bad)' : undefined }}>{c.budget ? `${Math.round(use * 100)}%` : '—'}</span></td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <div className="row" style={{ gap: 2, flexWrap: 'nowrap' }}>
                      <button className="btn icon ghost" title="Duplicar" aria-label="Duplicar campanha" onClick={() => openCampaign(duplicate(c.id), 'general')}><Copy size={14} /></button>
                      <ConfirmButton className="btn icon ghost" label="Eliminar?" onConfirm={() => del(c.id)}><Trash2 size={14} /></ConfirmButton>
                    </div>
                  </td>
                </tr>
              );
            })}
            {shown.length === 0 && <tr><td colSpan={12}><div className="empty"><h3>Sem campanhas</h3>Ajuste a pesquisa ou os filtros.</div></td></tr>}
          </tbody>
        </table>
      </div>
      <div className="row" style={{ marginTop: 10, justifyContent: 'space-between' }}>
        <span className="small muted">{rows.length ? `${pg * PAGE + 1}–${Math.min(rows.length, (pg + 1) * PAGE)} de ${rows.length}` : '0 resultados'}</span>
        <div className="row">
          <button className="btn sm" disabled={pg === 0} onClick={() => setPage(pg - 1)}>Anterior</button>
          <span className="small muted">Página {pg + 1} de {pages}</span>
          <button className="btn sm" disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)}>Seguinte</button>
        </div>
      </div>
    </>
  );
}
