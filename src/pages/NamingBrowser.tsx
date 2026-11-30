import { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronRight, ClipboardCopy, Pencil, RotateCcw, Search } from 'lucide-react';
import { useStore } from '../store/store';
import { buildNamingTree, finalName, type NamingTree } from '../engine/naming';
import type { Campaign, NamingNode } from '../domain/types';
import { copyText } from '../export/download';
import { buildUtms, UTM_PARAMS, utmTSV } from '../engine/utm';

type Issue = { severity: string; message: string };

/** Naming tree for a whole campaign, built from its general fields + all insertions. */
export function useCampaignTree(campaign: Campaign | undefined) {
  const lines = useStore((s) => s.lines);
  const settings = useStore((s) => s.settings);
  const overrides = useStore((s) => s.overrides);
  return useMemo(() => {
    if (!campaign) return null;
    return buildNamingTree(campaign, lines.filter((l) => l.campaignId === campaign.id), settings, overrides);
  }, [campaign, lines, settings, overrides]);
}

export function issuesByNode(tree: NamingTree) {
  const m = new Map<string, Issue[]>();
  tree.issues.forEach((i) => m.set(i.nodeId, [...(m.get(i.nodeId) ?? []), i]));
  return m;
}

function NodeRow({ node, issues, editing, onEdit, onSave, onReset, meta }: {
  node: NamingNode; issues: Issue[]; editing: boolean; onEdit: () => void; onSave: (v: string) => void; onReset: () => void; meta?: string;
}) {
  const [text, setText] = useState(finalName(node));
  const notify = useStore((s) => s.notify);
  const sev = issues.some((i) => i.severity === 'error') ? 'error' : issues.length ? 'warning' : null;
  return (
    <div className="tree-node">
      <span className={'lvl ' + node.level}>{({ campaign: 'CMP', adgroup: 'ADG', ad: 'AD', offline: 'OFF', offlinePiece: 'PEÇA' } as Record<string, string>)[node.level]}</span>
      {editing
        ? <input autoFocus value={text} aria-label="Editar naming" onChange={(e) => setText(e.target.value)} onBlur={() => onSave(text)}
            onKeyDown={(e) => { if (e.key === 'Enter') onSave(text); if (e.key === 'Escape') onSave(finalName(node)); }} />
        : <span className={'name' + (node.override ? ' edited' : '')} title={finalName(node)} onDoubleClick={() => { setText(finalName(node)); onEdit(); }}>{finalName(node) || <em className="muted">(vazio)</em>}</span>}
      {sev && <span className={'issue-ico ' + sev} title={issues.map((i) => i.message).join('\n')}>{sev === 'error' ? <AlertCircle size={14} /> : <AlertTriangle size={14} />}</span>}
      {meta && <span className="small muted" style={{ fontFamily: 'var(--f-body)', flex: 'none' }}>{meta}</span>}
      <span className="tools">
        <button className="btn icon ghost" style={{ width: 24, height: 24 }} title="Editar" aria-label="Editar naming" onClick={() => { setText(finalName(node)); onEdit(); }}><Pencil size={12} /></button>
        <button className="btn icon ghost" style={{ width: 24, height: 24 }} title="Copiar" aria-label="Copiar naming" onClick={async () => { if (await copyText(finalName(node))) notify('Naming copiado'); }}><ClipboardCopy size={12} /></button>
        {node.override && <button className="btn icon ghost" style={{ width: 24, height: 24 }} title="Repor gerado" aria-label="Repor naming gerado" onClick={onReset}><RotateCcw size={12} /></button>}
      </span>
    </div>
  );
}

/**
 * Tree / table browser. With `lineId`, shows only the branch produced by that insertion
 * (its platform campaign, its ad groups and ads).
 */
export function NamingBrowser({ tree, lineId, maxHeight = 560, toolbar = true }: { tree: NamingTree; lineId?: string; maxHeight?: number; toolbar?: boolean }) {
  const setOverride = useStore((s) => s.setOverride);
  const lines = useStore((s) => s.lines);
  const [editing, setEditing] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [view, setView] = useState<'tree' | 'table' | 'utm'>('tree');
  const campaigns = useStore((s) => s.campaigns);
  const settings = useStore((s) => s.settings);
  const notify = useStore((s) => s.notify);
  const campaignId = lines.find((l) => l.id === tree.nodes[0]?.lineIds[0])?.campaignId;
  const campaign = campaigns.find((c) => c.id === campaignId);
  const utms = useMemo(() => (campaign ? buildUtms(campaign, lines.filter((l) => l.campaignId === campaign.id), tree, settings) : []), [campaign, lines, tree, settings]);
  const issues = useMemo(() => issuesByNode(tree), [tree]);
  const hasDigital = lineId ? lines.find((x) => x.id === lineId)?.media === 'Digital' : tree.byLevel.ad.length > 0;
  const lineMedia = (id: string) => lines.find((x) => x.id === id)?.media ?? '';
  const lineLabel = (id: string) => { const l = lines.find((x) => x.id === id); return l ? `${l.platform} · ${l.format}` : ''; };

  const inScope = (n: NamingNode) => !lineId || n.lineIds.includes(lineId);
  const kidsOf = (n: NamingNode) => (tree.children.get(n.id) ?? []).filter(inScope);
  const selfMatch = (n: NamingNode) => (!q || finalName(n).toLowerCase().includes(q.toLowerCase())) && (!onlyIssues || issues.has(n.id));
  const matches = (n: NamingNode): boolean => selfMatch(n) || kidsOf(n).some(matches);
  const roots = [...tree.byLevel.campaign, ...tree.byLevel.offline].filter(inScope);

  const save = (n: NamingNode, v: string) => { setOverride(n.id, v === n.generated ? undefined : v); setEditing(null); };
  const renderNode = (n: NamingNode): JSX.Element | null => {
    if (!matches(n)) return null;
    const kids = kidsOf(n);
    const isCol = collapsed.has(n.id);
    const meta = n.level === 'campaign' ? `${n.lineIds.length} ins. · ${kids.length} ad grp` : n.level === 'adgroup' ? `${kids.length} ads` : n.level === 'offline' ? `${lineMedia(n.lineIds[0])} · ${kids.length} ${kids.length === 1 ? 'peça' : 'peças'}` : undefined;
    return (
      <div key={n.id}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          {kids.length > 0
            ? <button className="btn icon ghost" style={{ width: 20, height: 20 }} aria-label={isCol ? 'Expandir' : 'Recolher'}
                onClick={() => setCollapsed((s) => { const x = new Set(s); if (x.has(n.id)) x.delete(n.id); else x.add(n.id); return x; })}>
                <ChevronRight size={13} style={{ transform: isCol ? 'none' : 'rotate(90deg)', transition: 'transform .12s' }} /></button>
            : <span style={{ width: 20, flex: 'none' }} />}
          <div style={{ flex: 1, minWidth: 0 }}>
            <NodeRow node={n} issues={issues.get(n.id) ?? []} editing={editing === n.id} onEdit={() => setEditing(n.id)} meta={meta}
              onSave={(v) => save(n, v)} onReset={() => setOverride(n.id, undefined)} />
          </div>
        </div>
        {kids.length > 0 && !isCol && <div className="tree-children">{kids.map(renderNode)}</div>}
      </div>
    );
  };

  const flat = roots.filter((r) => r.level === 'campaign').flatMap((c) => kidsOf(c).flatMap((g) => kidsOf(g).map((a) => ({ c, g, a }))));
  const offRows = roots.filter((r) => r.level === 'offline').flatMap((o) => { const k = kidsOf(o); return k.length ? k.map((p) => ({ o, p: p as NamingNode | undefined })) : [{ o, p: undefined as NamingNode | undefined }]; })
    .filter(({ o, p }) => (!q || [o, p].some((n) => n && finalName(n).toLowerCase().includes(q.toLowerCase()))) && (!onlyIssues || [o, p].some((n) => n && issues.has(n.id))));
  const visibleFlat = flat.filter(({ c, g, a }) => (!q || [c, g, a].some((n) => finalName(n).toLowerCase().includes(q.toLowerCase()))) && (!onlyIssues || [c, g, a].some((n) => issues.has(n.id))));
  const cellStyle = (n: NamingNode) => ({ color: n.override ? 'var(--warn)' : undefined });

  return (
    <div className="stack" style={{ gap: 10 }}>
      {toolbar && (
        <div className="row">
          <div className="seg"><button className={view === 'tree' ? 'on' : ''} onClick={() => setView('tree')}>Árvore</button><button className={view === 'table' ? 'on' : ''} onClick={() => setView('table')}>Tabela</button>{hasDigital && <button className={view === 'utm' ? 'on' : ''} onClick={() => setView('utm')}>UTMs</button>}</div>
          <div style={{ position: 'relative', flex: 1, minWidth: 160 }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--ink-3)' }} />
            <input className="input" style={{ paddingLeft: 30 }} placeholder="Procurar naming…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Procurar naming" />
          </div>
          <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} />Só com alertas</label>
          {view === 'tree' && <>
            <button className="btn sm ghost" onClick={() => setCollapsed(new Set([...tree.byLevel.adgroup, ...tree.byLevel.offline].map((g) => g.id)))}>Recolher ads / peças</button>
            <button className="btn sm ghost" onClick={() => setCollapsed(new Set())}>Expandir</button>
          </>}
        </div>
      )}
      {roots.length === 0
        ? <div className="empty small">Ainda não há namings. Adicione uma inserção para os gerar.</div>
        : view === 'utm' ? (() => {
            const rows = utms.filter((r) => (!lineId || r.lineId === lineId) && (!q || (r.url + r.adName).toLowerCase().includes(q.toLowerCase())) && (!onlyIssues || r.issues.length));
            return (
              <div className="stack" style={{ gap: 8 }}>
                <div className="row small">
                  <span className="muted">{rows.length} UTMs · 1 por anúncio digital (criatividade × versão × tema)</span>
                  <button className="btn sm" style={{ marginLeft: 'auto' }} onClick={async () => notify((await copyText(utmTSV(rows))) ? `${rows.length} UTMs copiados` : 'Não foi possível copiar')}><ClipboardCopy size={12} />Copiar UTMs</button>
                </div>
                <div className="tbl-wrap" style={{ maxHeight, boxShadow: 'none' }}>
                  <table className="tbl utm-table" style={{ fontSize: 11 }}>
                    <thead><tr><th>Ad</th>{UTM_PARAMS.map((p) => <th key={p}>{p}</th>)}<th>URL final</th><th><span className="sr-only">Ações</span></th></tr></thead>
                    <tbody>{rows.map((r) => (
                      <tr key={r.adId}>
                        <td className="mono" title={`${r.campaignName} › ${r.adGroupName}`}>{r.adName}</td>
                        {UTM_PARAMS.map((p) => <td key={p} className="mono">{r.params[p] || <span className="muted">—</span>}</td>)}
                        <td className="mono utm-url" title={r.url}>{r.landingUrl ? r.url : <span style={{ color: 'var(--warn)' }}>defina o URL de destino</span>}</td>
                        <td>
                          <span className="row" style={{ gap: 2, flexWrap: 'nowrap' }}>
                            {r.issues.length > 0 && <span className="issue-ico warning" title={r.issues.join('\n')}><AlertTriangle size={13} /></span>}
                            <button className="btn icon ghost" style={{ width: 22, height: 22 }} title="Copiar URL" aria-label="Copiar URL com UTMs" onClick={async () => notify((await copyText(r.url)) ? 'URL copiado' : 'Não foi possível copiar')}><ClipboardCopy size={12} /></button>
                          </span>
                        </td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </div>
            );
          })()
        : view === 'tree'
          ? <div className="tree" style={{ maxHeight, overflow: 'auto' }}>{roots.map(renderNode)}</div>
          : (
            <div className="tbl-wrap" style={{ maxHeight, boxShadow: 'none' }}>
              {flat.length > 0 && <table className="tbl" style={{ fontSize: 11.5 }}>
                <thead><tr>{!lineId && <th>Inserção</th>}<th>Campaign</th><th>Ad Group / Ad Set</th><th>Ad</th><th><span className="sr-only">Ações</span></th></tr></thead>
                <tbody>{visibleFlat.map(({ c, g, a }) => {
                  const bad = [c, g, a].some((n) => issues.get(n.id)?.some((i) => i.severity === 'error'));
                  return (
                    <tr key={a.id}>
                      {!lineId && <td className="muted" style={{ fontFamily: 'var(--f-body)' }}>{lineLabel(a.lineIds[0])}</td>}
                      <td className="mono" style={cellStyle(c)}>{finalName(c)}</td>
                      <td className="mono" style={cellStyle(g)}>{finalName(g)}</td>
                      <td className="mono" style={cellStyle(a)}>{finalName(a)}</td>
                      <td>{bad ? <span className="issue-ico error"><AlertCircle size={14} /></span> : <span style={{ color: 'var(--good)', display: 'grid' }}><CheckCircle2 size={14} /></span>}</td>
                    </tr>
                  );
                })}</tbody>
              </table>}
              {offRows.length > 0 && (
                <table className="tbl" style={{ fontSize: 11.5 }}>
                  <thead><tr>{!lineId && <th>Inserção</th>}<th>Inserção offline</th><th>Peça / spot</th><th><span className="sr-only">Ações</span></th></tr></thead>
                  <tbody>{offRows.map(({ o, p }) => {
                    const bad = [o, p].some((n) => n && issues.get(n.id)?.some((i) => i.severity === 'error'));
                    return (
                      <tr key={p?.id ?? o.id}>
                        {!lineId && <td className="muted" style={{ fontFamily: 'var(--f-body)' }}>{lineLabel(o.lineIds[0])}</td>}
                        <td className="mono" style={cellStyle(o)}>{finalName(o)}</td>
                        <td className="mono" style={p ? cellStyle(p) : undefined}>{p ? finalName(p) : <span className="muted">sem peças</span>}</td>
                        <td>{bad ? <span className="issue-ico error"><AlertCircle size={14} /></span> : <span style={{ color: 'var(--good)', display: 'grid' }}><CheckCircle2 size={14} /></span>}</td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              )}
            </div>
          )}
      <p className="small muted" style={{ margin: 0 }}>Duplo clique (ou lápis) para editar um naming. As edições ficam a laranja e mantêm-se quando o plano muda.</p>
    </div>
  );
}
