import { useMemo, useState } from 'react';
import { ChevronRight, Download, FileSpreadsheet, Loader2, Search } from 'lucide-react';
import { useStore } from '../store/store';
import { DIMS, group, measure, MEASURES, minerRows, sum, type Group, type MinerDim, type MinerMeasure, type MinerRow } from '../domain/miner';
import { mediaColor } from '../domain/media';
import { teamOf } from '../domain/teams';
import { saveFile } from '../export/download';
import { compact, eur, fmt, monthLabel } from '../ui/format';
import { MultiSelect } from '../ui/common';

const FILTER_DIMS: MinerDim[] = ['year', 'month', 'client', 'brand', 'campaign', 'media', 'supplier', 'vehicle', 'format', 'kind'];
const DETAIL_DIMS: MinerDim[] = ['month', 'client', 'campaign', 'media', 'channel', 'supplier', 'vehicle', 'format', 'funnel', 'type'];
const dimLabel = (k: MinerDim) => DIMS.find((d) => d.k === k)!.label;
const show = (d: MinerDim, v: string) => (d === 'month' ? monthLabel(v) : v);
const csvCell = (v: string | number) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

function fmtMeasure(k: MinerMeasure, v: number | undefined) {
  const m = MEASURES.find((x) => x.k === k)!;
  if (v === undefined) return '—';
  if (m.kind === 'money') return k === 'cpm' || k === 'cpp' ? fmt(v, 'money') : eur(v);
  if (m.kind === 'pct') return fmt(v, 'pct');
  if (m.kind === 'dec') return fmt(v, 'dec');
  return v >= 1e5 ? compact(v) : fmt(v, 'int');
}

/**
 * Miner: every investment of every client as a table — group by any dimensions (year, month,
 * client, campaign, medium, format…), filter, pick the measures and export.
 */
export default function Miner() {
  const clients = useStore((s) => s.clients);
  const campaigns = useStore((s) => s.campaigns);
  const lines = useStore((s) => s.lines);
  const settings = useStore((s) => s.settings);
  const notify = useStore((s) => s.notify);
  const me = useStore((s) => s.users.find((u) => u.id === s.currentUserId));
  // fees are commercial: accounts, team leaders, finance, management and IT see them
  const seeFees = ['Finance', 'Direção', 'IT'].includes(teamOf(me)) || ['Account', 'Team Leader'].includes(me?.role ?? '');
  const all = useMemo(() => minerRows(clients, campaigns, lines).filter((r) => seeFees || r.kind === 'Media'), [clients, campaigns, lines, seeFees]);
  const [filters, setFilters] = useState<Partial<Record<MinerDim, string[]>>>({});
  const [q, setQ] = useState('');
  const [dims, setDims] = useState<MinerDim[]>(['client', 'media']);
  const [cols, setCols] = useState<MinerMeasure[]>(['gross', 'net', 'saving', 'discount', 'fee', 'total']);
  const [view, setView] = useState<'group' | 'detail'>('group');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [sortBy, setSortBy] = useState<MinerMeasure | 'label'>('total');
  const [limit, setLimit] = useState(150);
  const [busy, setBusy] = useState(false);
  const measures = MEASURES.filter((m) => seeFees || (m.k !== 'fee' && m.k !== 'total'));
  const shownCols = cols.filter((c) => measures.some((m) => m.k === c));

  const rows = useMemo(() => all.filter((r) => FILTER_DIMS.every((d) => !filters[d]?.length || filters[d]!.includes(String(r[d])))
    && (!q || `${r.client} ${r.campaign} ${r.vehicle} ${r.format} ${r.supplier} ${r.brand}`.toLowerCase().includes(q.toLowerCase()))), [all, filters, q]);
  const total = sum(rows);
  const groups = useMemo(() => group(rows, dims), [rows, dims]);
  const opts = (d: MinerDim) => [...new Set(all.map((r) => String(r[d])))].sort((a, b) => (d === 'month' || d === 'year' ? a.localeCompare(b) : a.localeCompare(b, 'pt')));
  // time dimensions stay in chronological order; the others follow the chosen column
  const sortGroups = (gs: Group[]) => {
    const d = dims[gs[0]?.depth ?? 0];
    const sb = sortBy !== 'label' && !shownCols.includes(sortBy) ? shownCols[0] ?? 'net' : sortBy;
    return [...gs].sort((a, b) => (sb === 'label' || d === 'year' || d === 'month' ? a.label.localeCompare(b.label, 'pt') : (measure(b.agg, sb) ?? 0) - (measure(a.agg, sb) ?? 0)));
  };
  const toggleDim = (d: MinerDim) => setDims((x) => (x.includes(d) ? x.filter((y) => y !== d) : x.length >= 4 ? x : [...x, d]));
  const toggleOpen = (k: string) => setOpen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const exportCsv = async () => {
    const head = [...DIMS.map((d) => d.label), ...measures.filter((m) => !['saving', 'discount', 'cpm', 'cpp'].includes(m.k)).map((m) => m.label)];
    const keys = measures.filter((m) => !['saving', 'discount', 'cpm', 'cpp'].includes(m.k)).map((m) => m.k as keyof MinerRow);
    const body = rows.map((r) => [...DIMS.map((d) => String(r[d.k])), ...keys.map((k) => (r[k] as number).toFixed(2))]);
    const res = await saveFile(`miner_${new Date().toISOString().slice(0, 10)}.csv`, '﻿' + [head, ...body].map((x) => x.map(csvCell).join(';')).join('\n'), 'text/csv');
    notify(res === 'saved' ? `${rows.length} linhas exportadas (CSV)` : res === 'declined' ? 'Exportação cancelada' : 'Não foi possível exportar');
  };
  const exportXlsx = async () => {
    setBusy(true);
    try {
      const { minerWorkbookBytes } = await import('../export/excel');
      const bytes = await minerWorkbookBytes(rows, dims, shownCols, settings.agency, filters);
      const res = await saveFile(`miner_${new Date().toISOString().slice(0, 10)}.xlsx`, bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      notify(res === 'saved' ? 'Miner exportado para Excel' : res === 'declined' ? 'Exportação cancelada' : 'Não foi possível exportar');
    } finally { setBusy(false); }
  };

  const renderGroup = (g: Group): JSX.Element[] => {
    const isOpen = open.has(g.key);
    const d = dims[g.depth];
    const out = [
      <tr key={g.key} className={'miner-g d' + g.depth}>
        <td>
          <span style={{ paddingLeft: g.depth * 18, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {g.children.length > 0
              ? <button className="btn icon ghost" style={{ width: 20, height: 20 }} aria-expanded={isOpen} aria-label={`${isOpen ? 'Recolher' : 'Expandir'} ${show(d, g.label)}`} onClick={() => toggleOpen(g.key)}><ChevronRight size={13} style={{ transform: isOpen ? 'rotate(90deg)' : 'none' }} /></button>
              : <span style={{ width: 20 }} />}
            {d === 'media' && g.label !== '—' && <i className="dot" style={{ background: mediaColor(g.label) }} />}
            <span style={{ fontWeight: g.depth === 0 ? 700 : 600 }}>{show(d, g.label)}</span>
            <span className="small muted">{g.agg.n} linhas</span>
          </span>
        </td>
        {shownCols.map((c) => <td key={c} className="r">{fmtMeasure(c, measure(g.agg, c))}</td>)}
      </tr>,
    ];
    if (isOpen) for (const ch of sortGroups(g.children)) out.push(...renderGroup(ch));
    return out;
  };

  return (
    <>
      <div className="page-head">
        <div><h1>Miner</h1><p>Todos os investimentos de todos os clientes, por mês (pro rata aos dias de cada inserção), com os fees da agência.</p></div>
        <div className="actions">
          <button className="btn" onClick={exportCsv} disabled={!rows.length}><Download size={14} />CSV</button>
          <button className="btn primary" onClick={exportXlsx} disabled={!rows.length || busy}>{busy ? <Loader2 size={14} className="spin" /> : <FileSpreadsheet size={14} />}Exportar Excel</button>
        </div>
      </div>

      <div className="kpis" style={{ marginBottom: 14 }}>
        <div className="kpi hero"><div className="k">Valor de tabela</div><div className="v">{eur(total.gross)}</div><div className="d">{rows.length} linhas</div></div>
        <div className="kpi"><div className="k">Investimento negociado</div><div className="v">{eur(total.net)}</div><div className="d">desconto médio {fmt(measure(total, 'discount'), 'pct')}</div></div>
        <div className="kpi"><div className="k">Poupança negociada</div><div className="v">{eur(total.gross - total.net)}</div><div className="d">tabela − negociado</div></div>
        {seeFees && <div className="kpi"><div className="k">Fees da agência</div><div className="v">{eur(total.fee)}</div><div className="d">{total.net ? fmt((total.fee / total.net) * 100, 'pct') : '—'} do negociado</div></div>}
        <div className="kpi"><div className="k">{seeFees ? 'Total' : 'Custos técnicos'}</div><div className="v">{eur(seeFees ? total.total : total.tech)}</div><div className="d">{seeFees ? 'negociado + técnicos + fees' : 'ad serving e outros'}</div></div>
      </div>

      <div className="card" style={{ marginBottom: 12 }}>
        <div className="card-b stack" style={{ gap: 10 }}>
          <div className="row">
            <span className="small muted" style={{ minWidth: 70 }}>Filtros</span>
            {FILTER_DIMS.map((d) => <MultiSelect key={d} label={dimLabel(d)} options={opts(d)} value={filters[d] ?? []} onChange={(v) => setFilters((f) => ({ ...f, [d]: v }))} />)}
            {Object.values(filters).some((v) => v?.length) && <button className="btn sm ghost" onClick={() => setFilters({})}>Limpar filtros</button>}
            <div style={{ position: 'relative', flex: 1, minWidth: 180 }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--ink-3)' }} />
              <input className="input" style={{ paddingLeft: 30 }} placeholder="Procurar cliente, campanha, suporte, formato…" aria-label="Procurar no Miner" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
          <div className="row">
            <span className="small muted" style={{ minWidth: 70 }}>Vista</span>
            <div className="seg" role="group" aria-label="Vista"><button className={view === 'group' ? 'on' : ''} onClick={() => setView('group')}>Agrupada</button><button className={view === 'detail' ? 'on' : ''} onClick={() => setView('detail')}>Tabela detalhada</button></div>
            <MultiSelect label="Colunas" options={measures.map((m) => m.label)} value={shownCols.map((c) => MEASURES.find((m) => m.k === c)!.label)} onChange={(v) => setCols(measures.filter((m) => v.includes(m.label)).map((m) => m.k))} />
          </div>
          {view === 'group' && (
            <div className="row">
              <span className="small muted" style={{ minWidth: 70 }}>Agrupar por</span>
              <div className="miner-dims" role="group" aria-label="Agrupar por (até 4 níveis, pela ordem escolhida)">
                {DIMS.map((d) => { const i = dims.indexOf(d.k); return <button key={d.k} className={'chip-btn' + (i >= 0 ? ' on' : '')} aria-pressed={i >= 0} onClick={() => toggleDim(d.k)}>{i >= 0 && <b>{i + 1}</b>}{d.label}</button>; })}
              </div>
              <button className="btn sm ghost" onClick={() => setOpen(new Set(groups.flatMap(function all(g): string[] { return [g.key, ...g.children.flatMap(all)]; })))}>Expandir tudo</button>
              <button className="btn sm ghost" onClick={() => setOpen(new Set())}>Recolher</button>
            </div>
          )}
        </div>
      </div>

      {view === 'group' ? (
        <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Miner agrupado">
          <table className="tbl miner-tbl">
            <thead><tr>
              <th aria-sort={sortBy === 'label' ? 'ascending' : 'none'}><button type="button" className="th-sort" onClick={() => setSortBy('label')}>{dims.map(dimLabel).join(' › ') || 'Sem agrupamento'}</button></th>
              {shownCols.map((c) => <th key={c} className="r" aria-sort={sortBy === c ? 'descending' : 'none'}><button type="button" className="th-sort" onClick={() => setSortBy(c)}>{MEASURES.find((m) => m.k === c)!.label}{sortBy === c ? ' ▼' : ''}</button></th>)}
            </tr></thead>
            <tbody>
              {dims.length ? sortGroups(groups).flatMap(renderGroup) : null}
              {rows.length === 0 && <tr><td colSpan={shownCols.length + 1}><div className="empty"><h3>Sem dados</h3>Ajuste os filtros.</div></td></tr>}
            </tbody>
            <tfoot><tr><td>Total</td>{shownCols.map((c) => <td key={c} className="r">{fmtMeasure(c, measure(total, c))}</td>)}</tr></tfoot>
          </table>
        </div>
      ) : (
        <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Miner detalhado" style={{ maxHeight: 620 }}>
          <table className="tbl miner-tbl">
            <thead><tr>{DETAIL_DIMS.map((d) => <th key={d}>{dimLabel(d)}</th>)}{shownCols.map((c) => <th key={c} className="r">{MEASURES.find((m) => m.k === c)!.label}</th>)}</tr></thead>
            <tbody>
              {rows.slice(0, limit).map((r) => {
                const a = sum([r]);
                return <tr key={r.id}>{DETAIL_DIMS.map((d) => <td key={d} className="small">{d === 'media' && r.media !== '—' && <i className="dot" style={{ background: mediaColor(r.media), marginRight: 5 }} />}{d === 'campaign' && r.campaignNo ? `${r.campaignNo} · ` : ''}{show(d, String(r[d]))}</td>)}{shownCols.map((c) => <td key={c} className="r">{fmtMeasure(c, measure(a, c))}</td>)}</tr>;
              })}
            </tbody>
            <tfoot><tr><td colSpan={DETAIL_DIMS.length}>Total · {rows.length} linhas</td>{shownCols.map((c) => <td key={c} className="r">{fmtMeasure(c, measure(total, c))}</td>)}</tr></tfoot>
          </table>
          {rows.length > limit && <div style={{ padding: 10 }}><button className="btn sm" onClick={() => setLimit((l) => l + 300)}>Mostrar mais ({rows.length - limit} restantes)</button></div>}
        </div>
      )}
      {!seeFees && <p className="small muted">Os fees da agência só são visíveis para accounts, team leaders, finance, direção e IT.</p>}
    </>
  );
}
