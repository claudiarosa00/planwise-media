import { loc } from '../i18n';
import { CampaignOrders, OrderBadge, OrderButton } from './Orders';
import PlanStructure from './PlanStructure';
import { orderOfLine } from '../domain/orders';
import { useState, type ReactNode } from 'react';
import { AlertCircle, CalendarRange, FileSignature, Network, Rows4, CheckCircle2, Copy, LayoutList, Plus, Table2, Trash2, Tv } from 'lucide-react';
import { useStore } from '../store/store';
import { aggregate, solve } from '../engine/calc';
import { compact, eur, fmt, shortDate, decN } from '../ui/format';
import { ConfirmButton, rowKeys } from '../ui/common';
import { ALL_MEDIA, profileOf, mediaColor } from '../domain/media';
import { breakTotals, isBreakMedia, TARGETS } from '../domain/audiences';
import { InsertionForm } from './LineEditor';
import Planner from './Planner';
import { PlanFlowchart } from './PlanOverview';
import BroadcastSummary from './BroadcastSummary';
import MediaSummary from './MediaSummary';
import BroadcastPlanner from './BroadcastPlanner';
import type { Campaign, PlanLine, User } from '../domain/types';
import type { NamingTree } from '../engine/naming';

type Col = { h: string; r?: boolean; cell: (l: PlanLine) => ReactNode; foot?: (ls: PlanLine[]) => ReactNode };

const sum = (ls: PlanLine[], f: (l: PlanLine) => number | undefined) => ls.reduce((a, l) => a + (f(l) ?? 0), 0);
const dec = (n: number | undefined, d = 1) => decN(n, d);
const vehicle = (l: PlanLine) => <b style={{ fontWeight: 600 }}>{l.platform}</b>;
const formatCell = (l: PlanLine) => l.format;
const mediaCell = (l: PlanLine) => <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><i className="dot" style={{ background: mediaColor(l.media) }} />{l.media}</span>;
const period = (l: PlanLine) => <span className="muted">{shortDate(l.start)} – {shortDate(l.end)}</span>;
const money = (h: string, f: (l: PlanLine) => number | undefined, bold = false): Col => ({
  h, r: true, cell: (l) => (bold ? <b style={{ fontWeight: 600 }}>{eur(f(l))}</b> : eur(f(l))), foot: (ls) => eur(sum(ls, f)),
});

/** Table columns per medium: each one shows the metrics that matter for how it is bought. */
function columnsFor(media: string, nodesOf: (l: PlanLine) => number): Col[] {
  const p = profileOf(media);
  switch (media) {
    case 'all': return [
      { h: 'Meio', cell: mediaCell }, { h: 'Suporte', cell: vehicle }, { h: 'Formato', cell: formatCell },
      { h: 'Branding / Perf.', cell: (l) => <span className={'pill ' + (l.campaignType === 'Branding' ? 'brand' : 'good')}>{l.campaignType}</span> },
      { h: 'Período', cell: period }, money('Bruto', (l) => l.values.gross), money('Total', (l) => l.values.total, true),
      { h: 'Volume', r: true, cell: (l) => (l.media === 'Digital' ? `${compact(l.values.impressions)} impr.` : l.values.grp ? `${dec(l.values.grp, 0)} GRP` : `${compact(l.values.insertions)} ${profileOf(l.media).unitLabel.toLowerCase()}`) },
    ];
    case 'Digital': return [
      { h: 'Plataforma', cell: vehicle }, { h: 'Formato', cell: formatCell }, { h: 'Canal', cell: (l) => l.channel },
      { h: 'Branding / Perf.', cell: (l) => <span className={'pill ' + (l.campaignType === 'Branding' ? 'brand' : 'good')}>{l.campaignType}</span> },
      { h: 'Funil', cell: (l) => l.funnel }, { h: 'Compra', cell: (l) => l.buyType }, { h: 'Período', cell: period },
      money('Bruto', (l) => l.values.gross), money('Total', (l) => l.values.total, true),
      { h: 'Impressões', r: true, cell: (l) => compact(l.values.impressions), foot: (ls) => compact(sum(ls, (l) => l.values.impressions)) },
      { h: 'Cliques', r: true, cell: (l) => compact(l.values.clicks), foot: (ls) => compact(sum(ls, (l) => l.values.clicks)) },
      { h: 'Views', r: true, cell: (l) => compact(l.values.views), foot: (ls) => compact(sum(ls, (l) => l.values.views)) },
      { h: 'Namings', r: true, cell: (l) => nodesOf(l), foot: (ls) => sum(ls, nodesOf) },
    ];
    case 'TV': case 'Rádio': return [
      { h: media === 'TV' ? 'Canal' : 'Estação', cell: vehicle }, { h: 'Formato', cell: formatCell }, { h: 'Dur.', r: true, cell: (l) => (l.duration ? `${l.duration}s` : '—') },
      { h: 'Target', cell: (l) => TARGETS.find((x) => x.id === l.breakPlan?.target)?.label ?? <span className="muted">sem plano de breaks</span> },
      { h: 'Período', cell: period },
      { h: 'Spots', r: true, cell: (l) => fmt(l.values.insertions, 'int'), foot: (ls) => fmt(sum(ls, (l) => l.values.insertions), 'int') },
      { h: 'GRP', r: true, cell: (l) => dec(l.values.grp), foot: (ls) => dec(sum(ls, (l) => l.values.grp)) },
      { h: 'Cobertura', r: true, cell: (l) => (l.values.reachPct ? `${dec(l.values.reachPct)}%` : '—') },
      { h: 'OTS', r: true, cell: (l) => dec(l.values.frequency, 2) },
      { h: '% Prime', r: true, cell: (l) => { const t = breakTotals(l); return t.grp ? `${Math.round((t.primeGrp / t.grp) * 100)}%` : '—'; } },
      { h: 'CPP', r: true, cell: (l) => eur(l.values.cpp) },
      money('Bruto', (l) => l.values.gross), money('Líquido', (l) => l.values.net, true),
    ];
    default: return [
      { h: 'Suporte', cell: vehicle }, { h: 'Formato', cell: formatCell }, { h: p.placementLabel ?? 'Posição', cell: (l) => l.placement || <span className="muted">—</span> },
      { h: 'Período', cell: period },
      { h: p.unitLabel, r: true, cell: (l) => fmt(l.values.insertions, 'int'), foot: (ls) => fmt(sum(ls, (l) => l.values.insertions), 'int') },
      { h: p.unitPriceLabel, r: true, cell: (l) => eur(l.values.unitPrice) },
      money('Bruto', (l) => l.values.gross), { h: 'Desc.', r: true, cell: (l) => fmt(l.values.discountPct, 'pct') },
      money('Líquido', (l) => l.values.net, true), money('Total', (l) => l.values.total),
    ];
  }
}

function Editor({ l, users, me }: { l: PlanLine; users: User[]; me: string }) {
  const u = users.find((x) => x.id === l.updatedBy);
  if (!u) return <span className="muted">—</span>;
  return <span className={'avatar' + (u.id === me ? ' me' : '')} title={`Última alteração: ${u.name}${l.updatedAt ? ' · ' + new Date(l.updatedAt).toLocaleString(loc(), { dateStyle: 'short', timeStyle: 'short' }) : ''}`}>{u.initials}</span>;
}

export default function Insertions({ campaign, lines, tree, selectedId, onSelect, view, setView }: {
  campaign: Campaign; lines: PlanLine[]; tree: NamingTree | null; selectedId: string | null; onSelect: (id: string | null) => void;
  view: 'form' | 'grid' | 'structure' | 'orders'; setView: (v: 'form' | 'grid' | 'structure' | 'orders') => void;
}) {
  const addLine = useStore((s) => s.addLine);
  const duplicate = useStore((s) => s.duplicateLine);
  const orders = useStore((s) => s.orders);
  const dense = useStore((s) => s.dense);
  const del = useStore((s) => s.deleteLines);
  const users = useStore((s) => s.users);
  const me = useStore((s) => s.currentUserId);
  const [showFlow, setShowFlow] = useState(false);
  const [media, setMedia] = useState<string>('all');
  const [bcOpen, setBcOpen] = useState(false);
  const shown = media === 'all' ? lines : lines.filter((l) => l.media === media);
  const selected = shown.find((l) => l.id === selectedId) ?? shown[shown.length - 1];
  const t = aggregate(shown);
  const nodes = tree?.nodes ?? [];
  const namingErr = new Set((tree?.issues ?? []).filter((i) => i.severity === 'error').map((i) => i.nodeId));
  const lineNodes = (l: PlanLine) => nodes.filter((n) => n.level !== 'campaign' && n.lineIds[0] === l.id);
  const cols = columnsFor(media, (l) => lineNodes(l).length);
  const add = () => { const id = addLine(campaign.id, media === 'all' ? 'Digital' : media); onSelect(id); setView('form'); };
  const select = (id: string) => {
    onSelect(id);
    setView('form');
    setTimeout(() => document.getElementById('insertion-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };
  const count = (m: string) => lines.filter((l) => l.media === m).length;

  return (
    <div className={'stack' + (dense ? ' dense' : '')} style={{ gap: dense ? 6 : 10 }}>
      <div className="media-tabs" role="tablist" aria-label="Meio a planear">
        <button role="tab" aria-selected={media === 'all'} className={media === 'all' ? 'on' : ''} onClick={() => setMedia('all')}>Plano total</button>
        {ALL_MEDIA.map((m) => (
          <button key={m} role="tab" aria-selected={media === m} className={(media === m ? 'on' : '') + (count(m) ? '' : ' empty')} onClick={() => setMedia(m)}>
            <i className="dot" style={{ background: mediaColor(m) }} />{m}
          </button>
        ))}
      </div>

      <div className="row">
        <div className="seg">
          <button className={view === 'form' ? 'on' : ''} onClick={() => setView('form')}><LayoutList size={14} style={{ verticalAlign: -2, marginRight: 4 }} />Inserções</button>
          <button className={view === 'grid' ? 'on' : ''} onClick={() => setView('grid')}><Table2 size={14} style={{ verticalAlign: -2, marginRight: 4 }} />Grelha (edição rápida)</button>
          {(media === 'all' || media === 'Digital') && <button className={view === 'structure' ? 'on' : ''} onClick={() => setView('structure')} title="Ad sets × temas de cada formato digital, num só ecrã"><Network size={14} style={{ verticalAlign: -2, marginRight: 4 }} />Estrutura</button>}
          <button className={view === 'orders' ? 'on' : ''} onClick={() => setView('orders')}><FileSignature size={14} style={{ verticalAlign: -2, marginRight: 4 }} />OPs</button>
        </div>
        <button className={'btn' + (dense ? ' on-btn' : '')} aria-pressed={dense} onClick={() => useStore.setState({ dense: !dense })} title="Mais linhas e colunas no ecrã"><Rows4 size={15} />Compacto</button>
        <button className={'btn' + (showFlow ? ' on-btn' : '')} onClick={() => setShowFlow(!showFlow)} aria-pressed={showFlow} disabled={!shown.length}>
          <CalendarRange size={15} />{showFlow ? 'Esconder flowchart' : 'Ver flowchart'}
        </button>
        {/* TV and radio insertions are always created by planning breaks */}
        {media === 'TV' || media === 'Rádio'
          ? <button className="btn primary" style={{ marginLeft: 'auto' }} onClick={() => setBcOpen(true)}><Tv size={15} />{shown.length ? `Editar plano de ${media}` : `Planear ${media} por break`}</button>
          : <button className="btn primary" style={{ marginLeft: 'auto' }} onClick={add}><Plus size={15} />Adicionar inserção{media === 'all' ? '' : ` de ${media}`}</button>}
      </div>

      {bcOpen && (media === 'TV' || media === 'Rádio') && <BroadcastPlanner campaign={campaign} media={media} onClose={() => setBcOpen(false)} />}
      {(media === 'TV' || media === 'Rádio') && shown.length > 0 && view === 'form' && <BroadcastSummary campaign={campaign} lines={shown} media={media} />}
      {media !== 'all' && media !== 'TV' && media !== 'Rádio' && shown.length > 0 && view === 'form' && <MediaSummary media={media} lines={shown} />}
      {showFlow && shown.length > 0 && <PlanFlowchart campaign={campaign} lines={shown} selectedId={selected?.id} onSelect={select} />}

      {view === 'structure' && (media === 'all' || media === 'Digital') ? <PlanStructure lines={lines} tree={tree} />
      : view === 'orders' ? <div className="card"><div className="card-h"><h2>Ordens de publicidade</h2><span className="sub">a enviar a cada fornecedor para comprar a campanha · também pode exportar a OP de cada formato na lista de inserções</span></div><div className="card-b"><CampaignOrders campaign={campaign} lines={media === 'all' ? lines : lines.filter((l) => l.media === media)} /></div></div>
      : view === 'grid' ? <Planner embedded media={media === 'all' ? undefined : media} /> : shown.length === 0 ? (
        <div className="card"><div className="empty">
          <h3>{media === 'all' ? 'Ainda sem inserções' : `Sem inserções de ${media}`}</h3>
          <p>{media === 'all' ? 'Escolha um meio acima ou adicione a primeira inserção.' : isBreakMedia(media) ? `Adicione uma inserção de ${media} e planeie-a por breaks, com as audiências do target.` : `Adicione a primeira inserção de ${media}.`}</p>
          {media === 'TV' || media === 'Rádio'
            ? <button className="btn primary" onClick={() => setBcOpen(true)}><Tv size={15} />Planear {media} por break</button>
            : <button className="btn primary" onClick={add}><Plus size={15} />Adicionar inserção{media === 'all' ? '' : ` de ${media}`}</button>}
        </div></div>
      ) : (
        <>
          <div className="tbl-wrap ins-table">
            <table className="tbl">
              <thead><tr><th style={{ width: 30 }}>#</th>{cols.map((c) => <th key={c.h} className={c.r ? 'r' : ''}>{c.h}</th>)}<th style={{ width: 30 }}><span className="sr-only">Validação</span></th><th>Editado</th><th>OP</th><th style={{ width: 100 }}><span className="sr-only">Ações</span></th></tr></thead>
              <tbody>
                {shown.map((l, i) => {
                  const err = solve(l).warnings.some((w) => w.severity === 'error') || lineNodes(l).some((n) => namingErr.has(n.id));
                  return (
                    <tr key={l.id} className={'clickable' + (selected?.id === l.id ? ' row-on' : '')} onClick={() => select(l.id)} {...rowKeys(() => select(l.id))} aria-selected={selected?.id === l.id}>
                      <td className="muted num">{i + 1}</td>
                      {cols.map((c) => <td key={c.h} className={c.r ? 'r' : ''}>{c.cell(l)}</td>)}
                      <td>{err ? <span className="issue-ico error" title="Erro de cálculo ou de naming" role="img" aria-label="Erro de cálculo ou de naming"><AlertCircle size={14} /></span> : <span style={{ color: 'var(--good)', display: 'grid' }} role="img" aria-label="Sem erros"><CheckCircle2 size={14} /></span>}</td>
                      <td><Editor l={l} users={users} me={me} /></td>
                      <td><OrderBadge o={orderOfLine(orders, l.id)} lines={shown} /></td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <span className="row" style={{ gap: 2, flexWrap: 'nowrap' }}>
                          <OrderButton line={l} />
                          <button className="btn icon ghost" title="Duplicar" aria-label="Duplicar inserção" onClick={() => select(duplicate(l.id))}><Copy size={14} /></button>
                          <ConfirmButton className="btn icon ghost" label="Eliminar?" onConfirm={() => { del([l.id]); if (selected?.id === l.id) onSelect(null); }}><Trash2 size={14} /></ConfirmButton>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td />
                  {cols.map((c, i) => <td key={c.h} className={c.r ? 'r' : ''}>{i === 0 ? `${shown.length} ${shown.length === 1 ? 'inserção' : 'inserções'}` : c.foot ? c.foot(shown) : ''}</td>)}
                  <td /><td /><td /><td />
                </tr>
              </tfoot>
            </table>
          </div>
          {media !== 'all' && <div className="small muted">Total {media}: {eur(t.total)} · {Math.round((t.total / Math.max(1, aggregate(lines).total)) * 100)}% do plano</div>}

          {selected && (
            <div className="card" id="insertion-editor" style={{ minWidth: 0, scrollMarginTop: 12 }}>
              <div className="card-h">
                <div style={{ minWidth: 0 }}>
                  <h2 style={{ fontSize: 15 }}>{selected.platform} — {selected.format}</h2>
                </div>
                <div className="right">
                  <button className="btn sm" onClick={() => select(duplicate(selected.id))}><Copy size={13} />Duplicar</button>
                  <ConfirmButton label="Confirmar eliminação" onConfirm={() => { del([selected.id]); onSelect(null); }}><Trash2 size={13} />Eliminar</ConfirmButton>
                </div>
              </div>
              <div className="card-b ins-form ins-form-wide"><InsertionForm lineId={selected.id} /></div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
