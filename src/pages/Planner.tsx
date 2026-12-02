import { memo, useState } from 'react';
import { AlertTriangle, Copy, Maximize2, Trash2 } from 'lucide-react';
import { useActive, useStore } from '../store/store';
import { aggregate, relevantMetrics, solve } from '../engine/calc';
import { fmt, METRICS, parseNum, shortDate } from '../ui/format';
import { ConfirmButton, FilterBar } from '../ui/common';
import { platformOptions } from './plannerShared';
import { ALL_MEDIA, mediaColor } from '../domain/media';
import LineEditor from './LineEditor';
import type { BuyType, FunnelStage, MetricKey, PlanLine, Taxonomy } from '../domain/types';

type TextCol = { kind: 'select' | 'date' | 'tags'; key: keyof PlanLine; label: string; w: number; options?: (l: PlanLine, tx: Taxonomy) => string[] };
type NumCol = { kind: 'num'; key: MetricKey; label: string; w: number };
type Col = (TextCol | NumCol) & { group: 'strat' | 'cost' | 'met' };

const COLS: Col[] = [
  { kind: 'select', key: 'media', label: 'Meio', w: 100, group: 'strat', options: (_, tx) => tx.media },
  { kind: 'select', key: 'channel', label: 'Canal', w: 120, group: 'strat', options: (l, tx) => tx.channels[l.media] ?? [] },
  { kind: 'select', key: 'supplier', label: 'Fornecedor', w: 120, group: 'strat', options: (_, tx) => tx.suppliers },
  { kind: 'select', key: 'funnel', label: 'Funil', w: 124, group: 'strat', options: () => ['Awareness', 'Consideration', 'Conversion', 'Loyalty'] },
  { kind: 'select', key: 'objective', label: 'Objetivo', w: 150, group: 'strat', options: (_, tx) => tx.objectives },
  { kind: 'select', key: 'buyType', label: 'Compra', w: 92, group: 'strat', options: (_, tx) => tx.buyTypes },
  { kind: 'select', key: 'campaignType', label: 'Tipo', w: 112, group: 'strat', options: () => ['Branding', 'Performance'] },
  { kind: 'select', key: 'theme', label: 'Tema', w: 120, group: 'strat', options: (_, tx) => tx.themes },
  { kind: 'tags', key: 'segments', label: 'Segmentações', w: 200, group: 'strat' },
  { kind: 'date', key: 'start', label: 'Início', w: 118, group: 'strat' },
  { kind: 'date', key: 'end', label: 'Fim', w: 118, group: 'strat' },
  ...(['gross', 'discountPct', 'net', 'techCost', 'otherCost', 'total'] as MetricKey[]).map((k): Col => ({ kind: 'num', key: k, label: METRICS[k].short, w: k === 'discountPct' ? 72 : 100, group: 'cost' })),
  ...(['impressions', 'reach', 'frequency', 'clicks', 'views', 'leads', 'conversions', 'ctr', 'vtr', 'cvr', 'cpm', 'cpc', 'cpv', 'cpl', 'cpa', 'insertions', 'unitPrice', 'grp', 'cpp', 'reachPct'] as MetricKey[])
    .map((k): Col => ({ kind: 'num', key: k, label: METRICS[k].short, w: ['frequency', 'ctr', 'vtr', 'cvr'].includes(k) ? 72 : k === 'impressions' || k === 'reach' ? 108 : 88, group: 'met' })),
];

function NumCell({ line, k, rel, err, why, locked }: { line: PlanLine; k: MetricKey; rel: boolean; err: boolean; why?: string; locked?: boolean }) {
  const setMetric = useStore((s) => s.setMetric);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  // optional cost components read as inputs even when left at their default of zero
  const manual = line.manual.includes(k) || k === 'techCost' || k === 'otherCost';
  const v = line.values[k];
  const meta = METRICS[k];
  const readOnly = k === 'total' || locked;
  if (!rel) return <td className="cell-na" title={`${meta.label} não se aplica a ${line.buyType}`}><div className="cell">·</div></td>;
  const start = () => { if (readOnly) return; setText(v === undefined ? '' : String(+v.toFixed(meta.kind === 'money4' ? 4 : 2))); setEditing(true); };
  const commit = () => {
    setEditing(false);
    const n = parseNum(text);
    if (text.trim() === '') { if (line.manual.includes(k)) setMetric(line.id, k, undefined); return; }
    if (n !== undefined && n !== v) setMetric(line.id, k, n);
  };
  const cls = [!manual ? 'cell-auto' : '', err ? 'cell-err' : '', editing ? 'cell-editing' : ''].join(' ');
  return (
    <td className={cls} title={manual ? `${meta.label}: introduzido` : why ? `ƒ ${why}` : `${meta.label}: sem dados suficientes`}>
      <div className="cell r" tabIndex={editing ? -1 : 0} onClick={start} onKeyDown={(e) => { if (editing || e.target !== e.currentTarget) return; if (e.key === 'Enter' || /^[0-9,.-]$/.test(e.key)) { start(); if (/^[0-9]$/.test(e.key)) { setText(e.key); e.preventDefault(); } } }}>
        {editing
          ? <input autoFocus value={text} inputMode="decimal" aria-label={meta.label} onChange={(e) => setText(e.target.value)} onBlur={commit}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditing(false); }} />
          : <>{!manual && v !== undefined && <span className="fx">ƒ</span>}<span>{fmt(v, meta.kind)}</span></>}
      </div>
    </td>
  );
}

const Row = memo(function Row({ line, n, selected, onSelect, onOpen, tx, cols }: { line: PlanLine; n: number; selected: boolean; onSelect: (id: string) => void; onOpen: (id: string) => void; tx: Taxonomy; cols: Col[] }) {
  const update = useStore((s) => s.updateLine);
  const setBuyType = useStore((s) => s.setBuyType);
  const duplicate = useStore((s) => s.duplicateLine);
  const rel = relevantMetrics(line);
  const res = solve(line);
  const errFields = new Set(res.warnings.filter((w) => w.severity === 'error').map((w) => w.field));
  const hasErr = errFields.size > 0;
  const hasWarn = res.warnings.length > 0;
  const setText = (k: keyof PlanLine, v: string) => {
    if (k === 'buyType') return setBuyType(line.id, v as BuyType);
    const patch: Partial<PlanLine> = { [k]: v } as Partial<PlanLine>;
    if (k === 'media') patch.channel = tx.channels[v]?.[0] ?? '';
    if (k === 'funnel') patch.funnel = v as FunnelStage;
    update(line.id, patch);
  };
  let left = 0;
  const stick = (w: number) => { const s = { left, minWidth: w, maxWidth: w }; left += w; return s; };
  return (
    <tr className={selected ? 'selected' : ''}>
      <td className="sticky" style={stick(34)}><div className="cell" style={{ minWidth: 0, justifyContent: 'center' }}><input type="checkbox" aria-label={`Selecionar linha ${n}`} checked={selected} onChange={() => onSelect(line.id)} style={{ width: 'auto' }} /></div></td>
      <td className="sticky" style={stick(42)}>
        <div className="cell" style={{ minWidth: 0, color: 'var(--ink-3)', justifyContent: 'space-between' }}>
          <span className="num">{n}</span>
          {hasWarn && <span title={res.warnings.map((w) => w.message).join('\n')} style={{ color: hasErr ? 'var(--bad)' : 'var(--warn)', display: 'grid' }}><AlertTriangle size={13} /></span>}
        </div>
      </td>
      <td className="sticky" style={stick(170)}>
        <div className="cell"><select aria-label="Plataforma" value={line.platform} onChange={(e) => update(line.id, { platform: e.target.value, supplier: Object.entries(tx.platforms).find(([, ps]) => ps.includes(e.target.value))?.[0] ?? line.supplier })}>
          {platformOptions(tx).concat(platformOptions(tx).includes(line.platform) ? [] : [line.platform]).map((o) => <option key={o}>{o}</option>)}
        </select></div>
      </td>
      <td className="sticky" style={{ ...stick(180), boxShadow: '2px 0 0 var(--line-strong)' }}>
        <div className="cell"><select aria-label="Formato" value={line.format} onChange={(e) => update(line.id, { format: e.target.value })}>
          {tx.formats.concat(tx.formats.includes(line.format) ? [] : [line.format]).map((o) => <option key={o}>{o}</option>)}
        </select></div>
      </td>
      {cols.map((c) => {
        if (c.kind === 'num') return <NumCell key={c.key} line={line} k={c.key} rel={rel.has(c.key)} err={errFields.has(c.key)} why={line.breakPlan ? 'planeado por break (editar no planeador de ' + line.media + ')' : res.derivedBy[c.key]} locked={!!line.breakPlan && c.key !== 'techCost' && c.key !== 'otherCost'} />;
        if (c.kind === 'select') {
          const opts = c.options!(line, tx);
          const val = String(line[c.key]);
          return <td key={c.key}><div className="cell" style={{ minWidth: c.w }}><select aria-label={c.label} value={val} onChange={(e) => setText(c.key, e.target.value)}>
            {(opts.includes(val) ? opts : [val, ...opts]).map((o) => <option key={o}>{o}</option>)}</select></div></td>;
        }
        if (c.kind === 'date') return <td key={c.key}><div className="cell" style={{ minWidth: c.w }}><input type="date" aria-label={c.label} value={String(line[c.key])} onChange={(e) => e.target.value && update(line.id, { [c.key]: e.target.value } as Partial<PlanLine>)} /></div></td>;
        return <td key={c.key}><div className="cell" style={{ minWidth: c.w, maxWidth: c.w, overflow: 'hidden', cursor: 'pointer' }} onClick={() => onOpen(line.id)} title={line.segments.join(', ')}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{line.segments.length ? `${line.segments.length} · ${line.segments.join(', ')}` : <span className="muted">Adicionar…</span>}</span></div></td>;
      })}
      <td><div className="cell" style={{ minWidth: 0, gap: 2 }}>
        <button className="btn icon ghost" title="Abrir detalhe" aria-label="Abrir detalhe" onClick={() => onOpen(line.id)}><Maximize2 size={14} /></button>
        <button className="btn icon ghost" title="Duplicar" aria-label="Duplicar" onClick={() => duplicate(line.id)}><Copy size={14} /></button>
      </div></td>
    </tr>
  );
});

/** Columns of the quick-edit grid for one medium: its own strategy fields and only the metrics that apply to it. */
function colsFor(m: string, ls: PlanLine[]): Col[] {
  const digital = m === 'Digital';
  const rel = new Set<MetricKey>(ls.flatMap((l) => [...relevantMetrics(l)]));
  return COLS.filter((c) => {
    if (c.key === 'media') return false; // the grid is always one medium
    if (c.kind === 'num') return c.group === 'cost' || rel.has(c.key);
    if (!digital && (c.key === 'segments' || c.key === 'theme')) return false;
    return true;
  }).map((c) => (!digital && c.key === 'channel' ? { ...c, label: m === 'TV' ? 'Canal' : m === 'Rádio' ? 'Rádio' : 'Canal' } : c));
}

export default function Planner({ media: tabMedia }: { embedded?: boolean; media?: string }) {
  const active = useActive();
  const { campaign } = active;
  // the grid is always by medium: it follows the media tab, or offers its own medium picker from "Plano total"
  const present = ALL_MEDIA.filter((m) => active.lines.some((l) => l.media === m));
  const [pick, setPick] = useState<string>(present[0] ?? 'Digital');
  const media = tabMedia ?? (present.includes(pick) ? pick : present[0] ?? 'Digital');
  const lines = active.lines.filter((l) => l.media === media);
  const filtered = active.filtered.filter((l) => l.media === media);
  const tx = useStore((s) => s.settings.taxonomy);
  const del = useStore((s) => s.deleteLines);
  const notify = useStore((s) => s.notify);
  const [sel, setSel] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [view, setView] = useState<'all' | 'numbers'>('all');
  if (!campaign) return <div className="empty"><h3>Sem campanha ativa</h3></div>;
  const t = aggregate(filtered);
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const allSel = filtered.length > 0 && filtered.every((l) => sel.includes(l.id));
  const issues = filtered.filter((l) => solve(l).warnings.some((w) => w.severity === 'error')).length;
  const mediaCols = colsFor(media, lines);
  const cols = view === 'all' ? mediaCols : mediaCols.filter((c) => c.group !== 'strat' || c.key === 'buyType' || c.key === 'funnel');
  const groups = [
    { g: 'strat', label: view === 'all' ? 'Identificação e estratégia' : 'Estratégia', span: cols.filter((c) => c.group === 'strat').length },
    { g: 'cost', label: 'Custos e investimento', span: cols.filter((c) => c.group === 'cost').length },
    { g: 'met', label: 'Métricas estimadas', span: cols.filter((c) => c.group === 'met').length },
  ];
  const totalCell = (k: MetricKey) => {
    const map: Partial<Record<MetricKey, number | undefined>> = {
      gross: t.gross, net: t.net, techCost: t.techCost, otherCost: t.otherCost, total: t.total, impressions: t.impressions, reach: undefined,
      clicks: t.clicks, views: t.views, leads: t.leads, conversions: t.conversions, ctr: t.ctr, vtr: t.vtr, cpm: t.cpm, cpc: t.cpc, cpv: t.cpv, cpl: t.cpl, cpa: t.cpa,
      discountPct: t.gross ? (1 - t.net / t.gross) * 100 : undefined, grp: t.grp || undefined, insertions: t.insertions || undefined,
    };
    return fmt(map[k], METRICS[k].kind);
  };
  let left = 0;
  const stick = (w: number) => { const s = { left, minWidth: w, maxWidth: w }; left += w; return s; };
  const headStick = [stick(34), stick(42), stick(170), stick(180)];

  return (
    <>
      {!tabMedia && present.length > 0 && (
        <div className="row" style={{ marginBottom: 10 }}>
          <span className="small muted">Meio na grelha</span>
          <div className="seg" role="tablist" aria-label="Meio na grelha">{present.map((m) => <button key={m} role="tab" aria-selected={m === media} className={m === media ? 'on' : ''} onClick={() => { setPick(m); setSel([]); }}><i className="dot" style={{ background: mediaColor(m), marginRight: 5 }} />{m}</button>)}</div>
        </div>
      )}
      <div className="row" style={{ marginBottom: 10 }}>
        <span className="small muted">Células a cinza com <span className="fx">ƒ</span> são calculadas; ao escrever num valor calculado ele passa a manual. Apague o valor para voltar a automático.</span>
        {sel.length > 0 && (
          <ConfirmButton className="btn sm danger" label={`Eliminar ${sel.length}?`} onConfirm={() => { del(sel); notify(`${sel.length} inserção(ões) eliminada(s)`); setSel([]); }}>
            <Trash2 size={14} />Eliminar ({sel.length})
          </ConfirmButton>
        )}
      </div>
      <FilterBar lines={lines} right={<>
        <div className="seg"><button className={view === 'all' ? 'on' : ''} style={{ height: 30 }} onClick={() => setView('all')}>Vista completa</button><button className={view === 'numbers' ? 'on' : ''} style={{ height: 30 }} onClick={() => setView('numbers')}>Custos e métricas</button></div>
        <span className="small muted num">{filtered.length} linhas · {fmt(t.total, 'money')}</span>
        {issues > 0 && <span className="pill bad"><AlertTriangle size={12} />{issues} com erros</span>}
      </>} />
      <div className="sheet-wrap">
        <table className="sheet">
          <thead>
            <tr className="groups">
              <td className="sticky" style={headStick[0]} aria-hidden="true" />
              <td className="sticky" style={headStick[1]} aria-hidden="true" />
              <th className="sticky g-strat" style={headStick[2]}>Linha</th>
              <td className="sticky g-strat" style={{ ...headStick[3], boxShadow: 'inset 0 -2px 0 var(--ink-2), 2px 0 0 var(--line-strong)' }} aria-hidden="true" />
              {groups.filter((g) => g.span > 0).map((g) => <th key={g.g} colSpan={g.span} className={'g-' + g.g}>{g.label}</th>)}
              <td aria-hidden="true" />
            </tr>
            <tr className="cols">
              <th className="sticky" style={headStick[0]}><input type="checkbox" aria-label="Selecionar todas" checked={allSel} onChange={() => setSel(allSel ? [] : filtered.map((l) => l.id))} /></th>
              <th className="sticky" style={headStick[1]}>#</th>
              <th className="sticky" style={headStick[2]}>{media === 'Digital' ? 'Plataforma' : 'Suporte'}</th>
              <th className="sticky" style={{ ...headStick[3], boxShadow: '2px 0 0 var(--line-strong)' }}>Formato</th>
              {cols.map((c) => <th key={c.key} className={c.kind === 'num' ? 'r' : ''} style={{ minWidth: c.w }} title={c.kind === 'num' ? METRICS[c.key].label : c.label}>{c.label}</th>)}
              <th style={{ minWidth: 72 }}><span className="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((l, i) => <Row key={l.id} line={l} n={i + 1} selected={sel.includes(l.id)} onSelect={toggle} onOpen={setOpen} tx={tx} cols={cols} />)}
            {filtered.length === 0 && <tr><td colSpan={cols.length + 5}><div className="empty"><h3>Sem linhas</h3>Ajuste os filtros ou adicione uma nova linha.</div></td></tr>}
          </tbody>
          <tfoot>
            <tr>
              <td className="sticky" style={headStick[0]} />
              <td className="sticky" style={headStick[1]} />
              <td className="sticky" style={headStick[2]}><div className="cell">Total</div></td>
              <td className="sticky" style={{ ...headStick[3], boxShadow: '2px 0 0 var(--line-strong)' }}><div className="cell muted" style={{ fontWeight: 500 }}>{filtered.length} linhas</div></td>
              {cols.map((c) => {
                if (c.kind !== 'num') {
                  if (c.key === 'start' && filtered.length) return <td key={c.key}><div className="cell">{shortDate(filtered.reduce((m, l) => (l.start < m ? l.start : m), filtered[0].start))}</div></td>;
                  if (c.key === 'end' && filtered.length) return <td key={c.key}><div className="cell">{shortDate(filtered.reduce((m, l) => (l.end > m ? l.end : m), filtered[0].end))}</div></td>;
                  return <td key={c.key} />;
                }
                return <td key={c.key}><div className="cell r">{['frequency', 'reach', 'cvr'].includes(c.key) ? '' : totalCell(c.key)}</div></td>;
              })}
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      {open && <LineEditor lineId={open} onClose={() => setOpen(null)} />}
    </>
  );
}
