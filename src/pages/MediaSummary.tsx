import { aggregate } from '../engine/calc';
import { mediaColor, profileOf } from '../domain/media';
import { compact, eur, fmt } from '../ui/format';
import type { PlanLine } from '../domain/types';

const SINGULAR: Record<string, string> = { Inserções: 'inserção', Faces: 'face', Semanas: 'semana', Spots: 'spot', Salas: 'sala' };

/** The few big numbers of one medium (Digital and the offline media other than TV/Radio). */
export default function MediaSummary({ media, lines }: { media: string; lines: PlanLine[] }) {
  const t = aggregate(lines);
  const unit = profileOf(media).unitLabel;
  const units = lines.reduce((a, l) => a + (l.values.insertions ?? 0), 0);
  const vehicles = new Set(lines.map((l) => l.platform)).size;
  const net = lines.reduce((a, l) => a + (l.values.net ?? 0), 0);
  const gross = lines.reduce((a, l) => a + (l.values.gross ?? 0), 0);
  const kpis: [string, string, string?][] = media === 'Digital'
    ? [
        ['Investimento', eur(t.total), `${lines.length} ${lines.length === 1 ? 'inserção' : 'inserções'}`],
        ['Impressões', compact(t.impressions), t.cpm ? `CPM ${fmt(t.cpm, 'money')}` : undefined],
        ['Cliques', compact(t.clicks), t.ctr ? `CTR ${fmt(t.ctr, 'pct')}` : undefined],
        ['Views', compact(t.views), t.cpv ? `CPV ${fmt(t.cpv, 'money4')}` : undefined],
        ['Leads / conv.', `${compact(t.leads)} / ${compact(t.conversions)}`, t.cpl ? `CPL ${fmt(t.cpl, 'money')}` : undefined],
      ]
    : [
        ['Investimento', eur(t.total), gross ? `desconto médio ${fmt((1 - net / gross) * 100, 'pct')}` : undefined],
        [unit, fmt(units, 'int'), units ? `${eur(net / units)} por ${SINGULAR[unit] ?? unit.toLowerCase()}` : undefined],
        ['Suportes', String(vehicles), `${lines.length} ${lines.length === 1 ? 'inserção' : 'inserções'}`],
        ...(t.impressions ? [['Impressões', compact(t.impressions), t.cpm ? `CPM ${fmt(t.cpm, 'money')}` : undefined] as [string, string, string?]] : []),
      ];
  return (
    <div className="kpis media-kpis" style={{ borderTop: `3px solid ${mediaColor(media)}` }} aria-label={`Resumo de ${media}`} role="group">
      {kpis.map(([k, v, d]) => (
        <div className="kpi" key={k}><div className="k">{k}</div><div className="v">{v}</div>{d && <div className="d">{d}</div>}</div>
      ))}
    </div>
  );
}
