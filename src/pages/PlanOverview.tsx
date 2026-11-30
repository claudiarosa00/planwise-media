import { aggregate, mondayOf } from '../engine/calc';
import { compact, eur, fmt, int, shortDate } from '../ui/format';
import { foldedColors } from '../ui/charts';
import { campaignMix } from '../domain/mix';
import type { Campaign, PlanLine } from '../domain/types';
import type { NamingTree } from '../engine/naming';

/** Plan totals, shown in the general-data step. */
export function PlanKpis({ campaign, lines, tree }: { campaign: Campaign; lines: PlanLine[]; tree: NamingTree | null }) {
  const t = aggregate(lines);
  const use = campaign.budget ? t.total / campaign.budget : 0;
  const mix = campaignMix(lines);
  const errors = tree ? new Set(tree.issues.filter((i) => i.severity === 'error').map((i) => i.nodeId)).size : 0;
  const cell = (k: string, v: string, d?: string) => (
    <div><div className="small muted">{k}</div><div className="num" style={{ font: '800 16px var(--f-display)' }}>{v}</div>{d && <div className="small muted num">{d}</div>}</div>
  );
  return (
    <div className="card">
      <div className="card-h"><h2>Resumo do plano</h2><span className="sub">{lines.length} inserções</span></div>
      <div className="card-b stack" style={{ gap: 14 }}>
        <div>
          <div className="small muted">Investimento planeado</div>
          <div className="num" style={{ font: '800 21px var(--f-display)', color: 'var(--accent)' }}>{eur(t.total)}</div>
          <div className={'meter' + (use > 1 ? ' over' : '')}><i style={{ width: `${Math.min(100, use * 100)}%` }} /></div>
          <div className="small muted" style={{ marginTop: 4 }}>{campaign.budget ? `${Math.round(use * 100)}% de ${eur(campaign.budget)} · ${use > 1 ? `${eur(t.total - campaign.budget)} acima` : `${eur(campaign.budget - t.total)} por alocar`}` : 'Defina o budget'}</div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
          {cell('Impressões', compact(t.impressions), `CPM ${fmt(t.cpm, 'money')}`)}
          {cell('Cliques', compact(t.clicks), `CTR ${fmt(t.ctr, 'pct')}`)}
          {cell('Views', compact(t.views), `CPV ${fmt(t.cpv, 'money4')}`)}
          {cell('Leads / Conv.', `${int(t.leads)} / ${int(t.conversions)}`, `CPA ${fmt(t.cpa, 'money')}`)}
          {cell('Branding', `${Math.round(mix.brandingShare * 100)}%`, eur(mix.branding))}
          {cell('Performance', lines.length ? `${100 - Math.round(mix.brandingShare * 100)}%` : '0%', eur(mix.performance))}
        </div>
        <div className="small" style={{ color: errors ? 'var(--bad)' : 'var(--ink-2)' }}>{tree?.nodes.length ?? 0} namings · {errors ? `${errors} com erro` : 'sem erros'}</div>
      </div>
    </div>
  );
}

/** Channel mix + compact flowchart. Clicking a bar selects that insertion. */
export function PlanFlowchart({ campaign, lines, selectedId, onSelect }: { campaign: Campaign; lines: PlanLine[]; selectedId?: string | null; onSelect?: (id: string) => void }) {
  const t = aggregate(lines);
  const channels = [...new Set(lines.map((l) => l.channel))];
  const pal = foldedColors(channels.map((k) => ({ k, v: lines.filter((l) => l.channel === k).reduce((a, l) => a + (l.values.total ?? 0), 0) })));
  const colorOf = pal.colorOf;
  const byChannel = pal.legend.map((c) => ({ c, v: lines.filter((l) => pal.bucket(l.channel) === c).reduce((a, l) => a + (l.values.total ?? 0), 0) }));
  const start = [campaign.start, ...lines.map((l) => l.start)].sort()[0];
  const end = [campaign.end, ...lines.map((l) => l.end)].sort().slice(-1)[0];
  const s0 = new Date(mondayOf(new Date(start + 'T00:00:00')) + 'T00:00:00').getTime();
  const span = new Date(end + 'T00:00:00').getTime() + 86400000 - s0;
  const weeks = Math.ceil(span / (7 * 86400000));
  const tickEvery = Math.max(1, Math.ceil(weeks / 12));
  const sorted = [...lines].sort((a, b) => channels.indexOf(a.channel) - channels.indexOf(b.channel) || a.start.localeCompare(b.start));
  return (
    <section className="overview-body" aria-label="Flowchart do plano">
      <div>
        <div className="ov-label">Mix por canal</div>
        <div style={{ display: 'flex', height: 12, gap: 2, borderRadius: 3, overflow: 'hidden', marginTop: 8 }}>
          {byChannel.map(({ c, v }) => <div key={c} title={`${c}: ${eur(v)}`} style={{ flex: v || 0.0001, background: colorOf(c) }} />)}
        </div>
        <div className="legend" style={{ marginTop: 8 }}>
          {byChannel.map(({ c, v }) => <span key={c}><i className="dot" style={{ background: colorOf(c) }} />{c} <b className="num">{t.total ? Math.round((v / t.total) * 100) : 0}%</b></span>)}
        </div>
      </div>
      <div style={{ minWidth: 0 }}>
        <div className="ov-label">Flowchart · {shortDate(start)} – {shortDate(end)}</div>
        <div className="mini-flow" style={{ backgroundSize: `calc(100% / ${weeks}) 100%`, maxHeight: 320 }}>
          {Array.from({ length: weeks }, (_, i) => i).filter((i) => i % tickEvery === 0).map((i) => (
            <span key={i} className="mf-tick" style={{ left: `${(i / weeks) * 100}%` }}>{shortDate(mondayOf(new Date(s0 + i * 7 * 86400000)))}</span>
          ))}
          {sorted.map((l) => {
            const a = new Date(l.start + 'T00:00:00').getTime() - s0;
            const b = new Date(l.end + 'T00:00:00').getTime() + 86400000 - s0;
            return (
              <button key={l.id} className={'mf-bar' + (selectedId === l.id ? ' on' : '')} onClick={() => onSelect?.(l.id)}
                title={`${l.platform} · ${l.format}\n${shortDate(l.start)} – ${shortDate(l.end)} · ${eur(l.values.total)}`}
                style={{ marginLeft: `${(a / span) * 100}%`, width: `max(6px, ${((b - a) / span) * 100}%)`, background: colorOf(l.channel) }}>
                <span>{l.platform} · {l.format}</span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
