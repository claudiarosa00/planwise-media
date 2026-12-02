import { useMemo, useState } from 'react';
import { ChevronDown, Copy } from 'lucide-react';
import { useStore } from '../store/store';
import { mediaColor } from '../domain/media';
import { copyText } from '../export/download';
import { TagInput } from '../ui/common';
import { compact, eur, shortDate } from '../ui/format';
import type { NamingTree } from '../engine/naming';
import type { NamingNode, PlanLine } from '../domain/types';

/**
 * Estrutura: a wide view of a digital plan. For each format, the ad sets (segmentações) are the
 * rows and the themes are the columns; each cell shows the ads generated there. Ad sets and themes
 * are edited in place, so a social campaign with 5 ad sets × 7 themes fits on one screen.
 */
export default function PlanStructure({ lines, tree }: { lines: PlanLine[]; tree: NamingTree | null }) {
  const update = useStore((s) => s.updateLine);
  const notify = useStore((s) => s.notify);
  const tx = useStore((s) => s.settings.taxonomy);
  const digital = lines.filter((l) => l.media === 'Digital');
  const [closed, setClosed] = useState<string[]>([]);
  const nodes = tree?.nodes ?? [];
  const byParent = useMemo(() => {
    const m = new Map<string, NamingNode[]>();
    for (const n of nodes) if (n.parentId) m.set(n.parentId, [...(m.get(n.parentId) ?? []), n]);
    return m;
  }, [nodes]);
  const totalAds = digital.reduce((a, l) => a + nodes.filter((n) => n.level === 'ad' && n.lineIds.includes(l.id)).length, 0);

  if (!digital.length) return <div className="card"><div className="empty"><h3>Sem inserções digitais</h3>A estrutura mostra ad sets × temas das inserções digitais.</div></div>;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="small muted">{digital.length} formatos · {digital.reduce((a, l) => a + Math.max(1, l.segments.length), 0)} ad sets · {totalAds} anúncios. Os ad sets (segmentações) e os temas editam-se aqui; os nomes vêm das regras de naming.</div>
      {digital.map((l, idx) => {
        const adsets = nodes.filter((n) => n.level === 'adgroup' && n.lineIds.includes(l.id));
        const themes = l.themes?.length ? l.themes : [l.theme || '—'];
        const open = !closed.includes(l.id);
        const adsOf = (g: NamingNode, theme: string) => (byParent.get(g.id) ?? []).filter((a) => a.level === 'ad' && (themes.length === 1 || (a.context.theme ?? '') === theme || a.generated.includes(theme)));
        return (
          <section key={l.id} className="card struct-card" style={{ borderLeft: `4px solid ${mediaColor(l.media)}` }}>
            <header className="struct-h">
              <button className="btn icon ghost" aria-expanded={open} aria-label={`${open ? 'Recolher' : 'Abrir'} ${l.platform} ${l.format}`} onClick={() => setClosed((c) => (open ? [...c, l.id] : c.filter((x) => x !== l.id)))}><ChevronDown size={15} style={{ transform: open ? 'none' : 'rotate(-90deg)' }} /></button>
              <b>{l.platform}</b><span>{l.format}</span>
              <span className="pill neutral">{l.objective}</span><span className="pill neutral">{l.buyType}</span>
              <span className="small muted">{shortDate(l.start)} – {shortDate(l.end)}</span>
              <span className="struct-kpis small"><b>{eur(l.values.total)}</b> · {compact(l.values.impressions)} impr. · {compact(l.values.clicks)} cliques</span>
            </header>
            {open && (
              <div className="struct-b">
                <div className="struct-edit">
                  <div><span className="small muted">Ad sets</span><TagInput label={`Ad sets de ${l.platform} ${l.format}`} value={l.segments} suggestions={[...new Set(lines.flatMap((x) => x.segments))]} onChange={(segments) => update(l.id, { segments })} placeholder="Adicionar ad set…" /></div>
                  <div><span className="small muted">Temas</span><TagInput label={`Temas de ${l.platform} ${l.format}`} value={l.themes ?? []} suggestions={tx.themes} onChange={(themes) => update(l.id, { themes })} placeholder="Adicionar tema…" /></div>
                  <div><span className="small muted">Criatividades × versões</span><div className="small">{l.creatives.join(', ') || '—'} × {l.versions}</div></div>
                </div>
                <div className="tbl-wrap struct-wrap" tabIndex={0} role="region" aria-label={`Ad sets e temas · formato ${idx + 1}: ${l.platform} ${l.format}`}>
                  <table className="tbl struct-tbl">
                    <thead><tr><th>Ad set</th>{themes.map((t) => <th key={t}>{t}</th>)}</tr></thead>
                    <tbody>
                      {adsets.map((g) => (
                        <tr key={g.id}>
                          <th scope="row"><div className="struct-set">{g.context.segment ?? g.generated}</div><button className="link mono struct-name" title="Copiar o nome do ad set" onClick={async () => notify((await copyText(g.generated)) ? 'Nome do ad set copiado' : 'Não foi possível copiar')}>{g.generated}</button></th>
                          {themes.map((t) => {
                            const ads = adsOf(g, t);
                            return (
                              <td key={t}>
                                {ads.length ? (
                                  <button className="struct-cell" title={ads.map((a) => a.generated).join('\n') + '\n\nClique para copiar'} onClick={async () => notify((await copyText(ads.map((a) => a.generated).join('\n'))) ? `${ads.length} nomes copiados` : 'Não foi possível copiar')}>
                                    <b>{ads.length}</b> <span className="muted">{ads.length === 1 ? 'anúncio' : 'anúncios'}</span><Copy size={11} />
                                  </button>
                                ) : <span className="muted">—</span>}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                      {!adsets.length && <tr><td colSpan={themes.length + 1} className="muted small">Adicione ad sets acima.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
