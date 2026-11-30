import { useMemo, useRef, useState } from 'react';
import { FileJson, FileSpreadsheet, FileText, Upload } from 'lucide-react';
import { useActive, useStore } from '../store/store';
import { aggregate, mondayOf } from '../engine/calc';
import { compact, eur, fmt, int, longDate, shortDate } from '../ui/format';
import { BarList, foldedColors } from '../ui/charts';
import { FUNNEL_ORDER } from '../ui/common';
import { saveFile } from '../export/download';
import ExportExcel from './ExportExcel';
import { campaignMix } from '../domain/mix';
import { ADAPTERS, exportPlanJSON, parsePlanJSON } from '../integrations/adapters';
import type { PlanLine } from '../domain/types';

function Flowchart({ lines, start, end }: { lines: PlanLine[]; start: string; end: string }) {
  const s0 = new Date(mondayOf(new Date(start + 'T00:00:00')) + 'T00:00:00');
  const e0 = new Date(end + 'T00:00:00');
  const weeks: Date[] = [];
  for (let d = new Date(s0); d <= e0; d = new Date(d.getTime() + 7 * 86400000)) weeks.push(d);
  const total = e0.getTime() + 86400000 - s0.getTime();
  const channels = [...new Set(lines.map((l) => l.channel))];
  const pal = foldedColors(channels.map((k) => ({ k, v: lines.filter((l) => l.channel === k).reduce((a, l) => a + (l.values.total ?? 0), 0) })));
  const colorOf = pal.colorOf;
  const sorted = [...lines].sort((a, b) => channels.indexOf(a.channel) - channels.indexOf(b.channel) || a.start.localeCompare(b.start));
  return (
    <div className="flow">
      <div className="legend" style={{ marginBottom: 10 }}>{pal.legend.map((c) => <span key={c}><i className="dot" style={{ background: colorOf(c) }} />{c}</span>)}</div>
      <div className="flow-grid" style={{ gridTemplateColumns: `minmax(220px, 280px) 90px minmax(0, 1fr)` }}>
        <div className="flow-head" style={{ borderLeft: 0 }}>Linha</div>
        <div className="flow-head" style={{ textAlign: 'right', paddingRight: 8, borderLeft: 0 }}>Total</div>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${weeks.length}, minmax(0,1fr))` }}>
          {weeks.map((w) => <div key={w.toISOString()} className="flow-head">{shortDate(mondayOf(w))}</div>)}
        </div>
        {sorted.map((l) => {
          const ls = new Date(l.start + 'T00:00:00').getTime() - s0.getTime();
          const le = new Date(l.end + 'T00:00:00').getTime() + 86400000 - s0.getTime();
          return (
            <div className="flow-row" key={l.id}>
              <div className="flow-label" title={`${l.platform} · ${l.format}`}><b style={{ fontWeight: 600 }}>{l.platform}</b> <span className="muted">· {l.format}</span></div>
              <div className="flow-label num" style={{ textAlign: 'right', paddingRight: 8 }}>{eur(l.values.total)}</div>
              <div className="flow-cell" style={{ borderLeft: 0, backgroundImage: `repeating-linear-gradient(to right, var(--line) 0 1px, transparent 1px calc(100% / ${weeks.length}))` }}>
                <div className="flow-bar" title={`${shortDate(l.start)} – ${shortDate(l.end)} · ${eur(l.values.total)}`}
                  style={{ left: `${(ls / total) * 100}%`, width: `max(4px, ${((le - ls) / total) * 100}%)`, background: colorOf(l.channel) }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function Reports() {
  const { campaign, lines } = useActive();
  const campaigns = useStore((s) => s.campaigns);
  const allLines = useStore((s) => s.lines);
  const settings = useStore((s) => s.settings);
  const overrides = useStore((s) => s.overrides);
  const clients = useStore((s) => s.clients);
  const negotiations = useStore((s) => s.negotiations);
  const audiences = useStore((s) => s.audiences);
  const users = useStore((s) => s.users);
  const state = { campaigns, lines: allLines, settings, overrides, clients, negotiations, audiences, users };
  const importState = useStore((s) => s.importState);
  const notify = useStore((s) => s.notify);
  const [importErr, setImportErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const t = useMemo(() => aggregate(lines), [lines]);
  if (!campaign) return null;
  const mix = campaignMix(lines);

  const byMedia = [...new Set(lines.map((l) => l.media))].map((m) => ({ label: m, value: lines.filter((l) => l.media === m).reduce((a, l) => a + (l.values.total ?? 0), 0) })).sort((a, b) => b.value - a.value);
  const byChannel = [...new Set(lines.map((l) => l.channel))].map((c) => ({ label: c, value: lines.filter((l) => l.channel === c).reduce((a, l) => a + (l.values.total ?? 0), 0) })).sort((a, b) => b.value - a.value);
  const byFunnel = FUNNEL_ORDER.map((f) => ({ label: f, value: lines.filter((l) => l.funnel === f).reduce((a, l) => a + (l.values.total ?? 0), 0) })).filter((x) => x.value > 0);

  const say = (r: string, what: string) => notify(r === 'saved' ? `${what} exportado` : r === 'declined' ? 'Exportação cancelada' : 'Não foi possível exportar');

  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <span className="small muted">Vista executiva para apresentar o plano ao cliente ou à equipa, e exportação para Excel e outros sistemas.</span>
        <div style={{ marginLeft: 'auto' }}>
          <ExportExcel campaign={campaign} lines={lines} />
        </div>
      </div>

      <div className="stack" style={{ gap: 16 }}>
        <section className="exec-hero">
          <div>
            <div className="eyebrow">{campaign.client} · {campaign.brand} · Plano de meios {campaign.year}</div>
            <h2>{campaign.name}</h2>
            <p>{campaign.notes || `Campanha ${mix.label.toLowerCase()} com objetivo de ${campaign.objective.toLowerCase()}.`}</p>
            <div className="row" style={{ marginTop: 14 }}>
              <span className={'pill ' + mix.tone}>{mix.label}</span>
              {campaign.funnel.map((f) => <span key={f} className="chip">{f}</span>)}
              <span className="small muted">{longDate(campaign.start)} – {longDate(campaign.end)}</span>
            </div>
            <div className="small" style={{ marginTop: 14, color: 'var(--ink-2)', display: 'grid', gap: 4 }}>
              <span><b>Meios:</b> {[...new Set(lines.map((l) => l.media))].join(', ') || '—'}</span>
              <span><b>Suportes:</b> {[...new Set(lines.map((l) => l.platform))].join(', ') || '—'}</span>
            </div>
          </div>
          <div className="exec-stats">
            <div><div className="v" style={{ color: 'var(--accent)' }}>{eur(t.total)}</div><div className="k">Investimento total · {campaign.budget ? Math.round((t.total / campaign.budget) * 100) : 0}% do budget</div></div>
            <div><div className="v">{compact(t.impressions)}</div><div className="k">Impressões · CPM {fmt(t.cpm, 'money')}</div></div>
            <div><div className="v">{compact(t.clicks)}</div><div className="k">Cliques · CTR {fmt(t.ctr, 'pct')}</div></div>
            <div><div className="v">{compact(t.views)}</div><div className="k">Views · CPV {fmt(t.cpv, 'money4')}</div></div>
            <div><div className="v">{int(t.leads)}</div><div className="k">Leads · CPL {fmt(t.cpl, 'money')}</div></div>
            <div><div className="v">{int(t.conversions)}</div><div className="k">Conversões · CPA {fmt(t.cpa, 'money')}</div></div>
          </div>
        </section>

        {campaign.rationale && (
          <div className="card">
            <div className="card-h"><h2>Racional do plano</h2></div>
            <div className="card-b rationale-text">{campaign.rationale}</div>
          </div>
        )}
        <div className="grid">
          <div className="card span-4"><div className="card-h"><h2>Mix por meio</h2></div><div className="card-b"><BarList data={byMedia} color="var(--s7)" /></div></div>
          <div className="card span-4"><div className="card-h"><h2>Mix por canal</h2></div><div className="card-b"><BarList data={byChannel} /></div></div>
          <div className="card span-4"><div className="card-h"><h2>Investimento por fase do funil</h2></div><div className="card-b"><BarList data={byFunnel} color="var(--s3)" /></div></div>
          <div className="card span-12">
            <div className="card-h"><h2>Flowchart</h2><span className="sub">calendário semanal de ativação</span></div>
            <div className="card-b"><Flowchart lines={lines} start={campaign.start} end={campaign.end} /></div>
          </div>
        </div>

        <div className="card">
          <div className="card-h"><h2>Exportações e integrações</h2><span className="sub">a arquitetura separa o modelo de dados dos formatos externos</span></div>
          <div className="card-b">
            <div className="grid">
              <div className="span-4 stack" style={{ gap: 8, padding: 14, border: '1px solid var(--line)', borderRadius: 8 }}>
                <div className="row"><FileSpreadsheet size={18} color="var(--good)" /><b>Excel do plano</b><span className="pill good" style={{ marginLeft: 'auto' }}>Disponível</span></div>
                <span className="small muted">Resumo executivo, plano detalhado com fórmulas e subtotais, flowchart semanal e namings. Filtros e painéis fixos.</span>
                <div style={{ justifySelf: 'start' }}><ExportExcel campaign={campaign} lines={lines} small /></div>
              </div>
              <div className="span-4 stack" style={{ gap: 8, padding: 14, border: '1px solid var(--line)', borderRadius: 8 }}>
                <div className="row"><FileJson size={18} color="var(--accent)" /><b>Plano completo (JSON)</b><span className="pill good" style={{ marginLeft: 'auto' }}>Disponível</span></div>
                <span className="small muted">Backup completo: clientes, campanhas, inserções, negociações, audiências, equipa, settings e namings editados. Pode ser reimportado aqui.</span>
                <div className="row">
                  <button className="btn sm" onClick={async () => say(await saveFile('plano_completo.json', exportPlanJSON(state), 'application/json'), 'Plano')}>Exportar</button>
                  <button className="btn sm" onClick={() => fileRef.current?.click()}><Upload size={13} />Importar</button>
                  <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try { importState(parsePlanJSON(await f.text())); setImportErr(''); notify('Plano importado'); } catch (err) { setImportErr((err as Error).message); }
                    e.target.value = '';
                  }} />
                </div>
                {importErr && <span className="small" style={{ color: 'var(--bad)' }}>{importErr}</span>}
              </div>
              {ADAPTERS.filter((a) => a.id !== 'json').map((a) => (
                <div key={a.id} className="span-4 stack" style={{ gap: 8, padding: 14, border: '1px dashed var(--line-strong)', borderRadius: 8 }}>
                  <div className="row"><FileText size={18} color="var(--ink-3)" /><b>{a.name}</b><span className="pill neutral" style={{ marginLeft: 'auto' }}>Integração futura</span></div>
                  <span className="small muted">{a.description}</span>
                  {a.toPayload
                    ? <button className="btn sm" style={{ justifySelf: 'start' }} onClick={async () => { const p = a.toPayload!({ campaign, lines, settings: state.settings, overrides: state.overrides }); say(await saveFile(p.filename, p.content, p.mime), a.name); }}>Pré-visualizar ficheiro de troca</button>
                    : <span className="small muted">Importação {a.direction === 'import' ? 'de ficheiro' : ''} prevista para a fase 2.</span>}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
