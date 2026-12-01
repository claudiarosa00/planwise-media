import { campaignFolder } from '../domain/orders';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FileSpreadsheet, Loader2, Presentation } from 'lucide-react';
import { useStore } from '../store/store';
import { today, type Pacing } from '../domain/billing';
import { mediaColor } from '../domain/media';
import { breakdown, campaignReport, delivery, dimensionsFor, MEDIA_KPIS, RKEYS, ratios, type Figures, type RKey } from '../domain/reporting';
import { saveFile } from '../export/download';
import { compact, compactEur, eur, fmt, parseNum, shortDate } from '../ui/format';
import type { Campaign, LineActuals, PlanLine } from '../domain/types';

const PACE_CLS: Record<Pacing, string> = { 'Não iniciada': '', 'Sem dados': 'warn', 'Em linha': 'good', Abaixo: 'bad', Acima: 'warn', Concluída: 'good' };
const LABEL = Object.fromEntries(RKEYS.map((r) => [r.k, r.label])) as Record<RKey, string>;
const val = (k: RKey, v: number) => (k === 'spend' ? eur(v) : k === 'grp' ? fmt(v, 'dec') : compact(v));
const pctTxt = (v?: number) => (v === undefined ? '—' : fmt(v * 100, 'pct'));

function NumIn({ value, onCommit, label, dec = 0 }: { value?: number; onCommit: (v: number | undefined) => void; label: string; dec?: number }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input className="input num track-in" inputMode="decimal" aria-label={label} placeholder="—"
      value={text ?? (value === undefined ? '' : fmt(value, dec ? 'dec' : 'int'))}
      onFocus={() => setText(value === undefined ? '' : String(value))}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => { const v = text === null || text.trim() === '' ? undefined : parseNum(text); if (text !== null && v !== value) onCommit(v); setText(null); }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setText(null); (e.target as HTMLInputElement).blur(); } }} />
  );
}

/** Planned vs. real progress bar with the "expected to date" marker. */
function Progress({ real, planned, expected, color }: { real: number; planned: number; expected: number; color: string }) {
  const r = planned ? Math.min(1.25, real / planned) : 0;
  const e = planned ? Math.min(1, expected / planned) : 0;
  return (
    <div className="rep-prog" title={`Real ${pctTxt(planned ? real / planned : undefined)} do planeado · esperado à data ${pctTxt(planned ? expected / planned : undefined)}`}>
      <i style={{ width: `${(r / 1.25) * 100}%`, background: color }} />
      <b style={{ left: `${(e / 1.25) * 100}%` }} />
    </div>
  );
}

/**
 * Reporting da campanha: planned (plan estimates) vs. real (delivered), with exports to Excel
 * and PowerPoint for the client, and the table where the real figures are entered.
 */
export default function Tracking({ campaign, lines }: { campaign: Campaign; lines: PlanLine[] }) {
  const setActual = useStore((s) => s.setActual);
  const users = useStore((s) => s.users);
  const notify = useStore((s) => s.notify);
  const settings = useStore((s) => s.settings);
  const day = today();
  const rep = campaignReport(lines, day);
  const [tab, setTab] = useState(rep.byMedia[0]?.media ?? 'Digital');
  const [busy, setBusy] = useState<'' | 'xlsx' | 'pptx'>('');
  const mr = rep.byMedia.find((m) => m.media === tab) ?? rep.byMedia[0];
  const T = rep.total;
  const tp = ratios(T.planned), tr = ratios(T.real);

  // headline KPIs: investment + the volumes the plan actually has
  const head: RKey[] = (['spend', 'impressions', 'clicks', 'views', 'leads', 'grp'] as RKey[]).filter((k) => T.planned[k] > 0).slice(0, 6);
  const chart = rep.byMedia.map((m) => ({ media: m.media, Planeado: Math.round(m.planned.spend), Real: Math.round(m.real.spend), 'Esperado à data': Math.round(m.expected.spend) }));

  const exportAs = async (kind: 'xlsx' | 'pptx') => {
    setBusy(kind);
    try {
      const st = useStore.getState();
      const client = st.clients.find((c) => c.id === campaign.clientId);
      const stamp = new Date().toISOString().slice(0, 10);
      if (kind === 'xlsx') {
        const { reportWorkbookBytes } = await import('../export/excel');
        const r = await saveFile(`${campaign.number}_${campaign.code}_Reporting_${stamp}.xlsx`, await reportWorkbookBytes(campaign, lines, settings, day), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', campaignFolder(client, campaign, 'Reporting'));
        notify(r === 'saved' ? 'Reporting exportado para Excel' : r === 'declined' ? 'Exportação cancelada' : 'Não foi possível exportar');
      } else {
        const { reportDeckBytes } = await import('../export/ppt');
        const r = await saveFile(`${campaign.number}_${campaign.code}_Reporting_${stamp}.pptx`, await reportDeckBytes({ campaign, client, lines, settings, audiences: [], owner: st.users.find((u) => u.id === client?.accountOwnerId) }, day), 'application/vnd.openxmlformats-officedocument.presentationml.presentation', campaignFolder(client, campaign, 'Reporting'));
        notify(r === 'saved' ? 'Reporting exportado para PowerPoint' : r === 'declined' ? 'Exportação cancelada' : 'Não foi possível exportar');
      }
    } finally { setBusy(''); }
  };

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row">
        <div>
          <h2 style={{ fontSize: 17 }}>Reporting · planeado vs real</h2>
          <span className="small muted">Dados reais até {shortDate(day)}{rep.lastUpdate ? ` · última atualização ${shortDate(rep.lastUpdate.slice(0, 10))}${rep.lastBy ? ` por ${users.find((u) => u.id === rep.lastBy)?.name ?? ''}` : ''}` : ' · ainda sem dados reais'}</span>
        </div>
        <div className="row" style={{ marginLeft: 'auto' }}>
          <button className="btn" disabled={!!busy || !lines.length} onClick={() => exportAs('xlsx')}>{busy === 'xlsx' ? <Loader2 size={14} className="spin" /> : <FileSpreadsheet size={14} />}Exportar Excel</button>
          <button className="btn primary" disabled={!!busy || !lines.length} onClick={() => exportAs('pptx')}>{busy === 'pptx' ? <Loader2 size={14} className="spin" /> : <Presentation size={14} />}Exportar PowerPoint</button>
        </div>
      </div>

      <div className="rep-kpis">
        {head.map((k) => {
          const d = delivery(T.real[k], T.planned[k]);
          const exp = delivery(T.real[k], T.expected[k]);
          return (
            <div key={k} className="rep-kpi">
              <div className="k">{LABEL[k]}</div>
              <div className="v">{val(k, T.real[k])}</div>
              <div className="d">de {val(k, T.planned[k])} planeado · <b>{pctTxt(d)}</b></div>
              <Progress real={T.real[k]} planned={T.planned[k]} expected={T.expected[k]} color="var(--accent)" />
              <div className="d" style={{ color: exp !== undefined && (exp < 0.9 || exp > 1.1) ? 'var(--bad)' : undefined }}>{exp === undefined ? 'por iniciar' : `${pctTxt(exp)} do esperado à data`}</div>
            </div>
          );
        })}
      </div>

      <div className="grid">
        <div className="card span-7">
          <div className="card-h"><h2>Investimento por meio</h2><span className="sub">planeado, esperado à data e real</span></div>
          <div className="card-b" style={{ height: 260 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} margin={{ top: 6, right: 6, left: 0, bottom: 0 }} barGap={2} barCategoryGap={18}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="media" tickLine={false} axisLine={{ stroke: 'var(--line-strong)' }} />
                <YAxis tickLine={false} axisLine={false} tickFormatter={(v) => compactEur(v)} width={58} />
                <Tooltip cursor={{ fill: 'var(--surface-2)' }} formatter={(v: number) => eur(v)} contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 6, fontSize: 12 }} />
                <Bar dataKey="Planeado" fill="var(--line-strong)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="Esperado à data" fill="var(--ink-3)" fillOpacity={0.45} radius={[3, 3, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="Real" radius={[3, 3, 0, 0]} isAnimationActive={false}>{chart.map((c) => <Cell key={c.media} fill={mediaColor(c.media)} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="legend" style={{ padding: '0 16px 12px' }}><span><i className="dot" style={{ background: 'var(--line-strong)' }} />Planeado</span><span><i className="dot" style={{ background: 'var(--ink-3)', opacity: 0.45 }} />Esperado à data</span><span><i className="dot" style={{ background: 'var(--accent)' }} />Real (cor do meio)</span></div>
        </div>
        <div className="card span-5">
          <div className="card-h"><h2>Custos unitários</h2><span className="sub">planeado vs real</span></div>
          <div className="card-b">
            <table className="tbl">
              <thead><tr><th>KPI</th><th className="r">Planeado</th><th className="r">Real</th><th className="r">Variação</th></tr></thead>
              <tbody>
                {([['CPM', tp.cpm, tr.cpm, 'money'], ['CTR', tp.ctr, tr.ctr, 'pct'], ['CPC', tp.cpc, tr.cpc, 'money'], ['CPL', tp.cpl, tr.cpl, 'money'], ['CPA', tp.cpa, tr.cpa, 'money'], ['CPP (GRP)', tp.cpp, tr.cpp, 'money']] as [string, number | undefined, number | undefined, 'money' | 'pct'][])
                  .filter(([, p]) => p !== undefined).map(([k, p, r, kind]) => {
                    const v = p && r !== undefined ? r / p - 1 : undefined;
                    const good = v === undefined ? undefined : k === 'CTR' ? v >= 0 : v <= 0;
                    return <tr key={k}><td>{k}</td><td className="r">{kind === 'pct' ? fmt(p, 'pct') : fmt(p, 'money')}</td><td className="r"><b>{r === undefined ? '—' : kind === 'pct' ? fmt(r, 'pct') : fmt(r, 'money')}</b></td>
                      <td className="r" style={{ color: good === undefined ? undefined : good ? 'var(--good)' : 'var(--bad)' }}>{v === undefined ? '—' : `${v > 0 ? '+' : ''}${fmt(v * 100, 'pct')}`}</td></tr>;
                  })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-h"><h2>Por meio</h2><span className="sub">execução do investimento e alertas de ritmo</span></div>
        <div className="card-b" tabIndex={0} role="region" aria-label="Reporting por meio" style={{ overflowX: 'auto' }}>
          <table className="tbl">
            <thead><tr><th>Meio</th><th className="r">Planeado</th><th className="r">Real</th><th style={{ minWidth: 180 }}>Execução</th><th>Principais KPIs (real / planeado)</th><th className="r">Alertas</th></tr></thead>
            <tbody>{rep.byMedia.map((m) => (
              <tr key={m.media}>
                <td><span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><i className="dot" style={{ background: mediaColor(m.media) }} /><b>{m.media}</b></span></td>
                <td className="r">{eur(m.planned.spend)}</td>
                <td className="r"><b>{eur(m.real.spend)}</b></td>
                <td><Progress real={m.real.spend} planned={m.planned.spend} expected={m.expected.spend} color={mediaColor(m.media)} /><span className="small muted">{pctTxt(delivery(m.real.spend, m.planned.spend))} · esperado {pctTxt(delivery(m.expected.spend, m.planned.spend))}</span></td>
                <td className="small">{(MEDIA_KPIS[m.media] ?? []).filter((k) => m.planned[k] > 0).map((k) => `${LABEL[k]} ${val(k, m.real[k])} / ${val(k, m.planned[k])}`).join(' · ') || '—'}</td>
                <td className="r">{m.alerts ? <span className="pill bad">{m.alerts}</span> : <span className="pill good">0</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>

      <Insights campaign={campaign} media={rep.byMedia.map((m) => m.media)} />

      <MediaDetail rep={rep} />

      <div className="card">
        <div className="card-h"><h2>Valores reais por inserção</h2></div>
        <div className="card-b stack" style={{ gap: 10 }}>
          <div className="media-tabs" role="tablist" aria-label="Meio">
            {rep.byMedia.map((m) => <button key={m.media} role="tab" aria-selected={tab === m.media} className={tab === m.media ? 'on' : ''} onClick={() => setTab(m.media)}><i className="dot" style={{ background: mediaColor(m.media) }} />{m.media}</button>)}
          </div>
          {mr && <LineTable lines={mr.lines} kpis={MEDIA_KPIS[mr.media] ?? []} onSet={setActual} />}
          <p className="small muted" style={{ margin: 0 }}>O ritmo compara o real com o planeado proporcional aos dias decorridos: abaixo de 90% ou acima de 110% gera alerta.</p>
        </div>
      </div>
    </div>
  );
}

function LineTable({ lines, kpis, onSet }: { lines: ReturnType<typeof campaignReport>['byMedia'][number]['lines']; kpis: RKey[]; onSet: (id: string, p: Partial<LineActuals>) => void }) {
  const ks = kpis.filter((k) => lines.some((r) => r.planned[k] > 0));
  return (
    <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Valores reais por inserção">
      <table className="tbl track-tbl">
        <thead><tr>
          <th>Suporte</th><th>Formato</th><th>Período</th><th className="r">Tempo</th>
          <th className="r">Planeado</th><th className="r">Real (€)</th><th className="r">Execução</th><th>Ritmo</th>
          {ks.map((k) => <th key={k} className="r">{LABEL[k]}<div className="small muted" style={{ fontWeight: 500 }}>real / plano</div></th>)}
        </tr></thead>
        <tbody>{lines.map(({ line: l, planned, status, elapsed }) => (
          <tr key={l.id}>
            <td><b style={{ fontWeight: 600 }}>{l.platform}</b><div className="small muted">{l.channel} · {l.supplier}</div></td>
            <td>{l.format}</td>
            <td className="small">{shortDate(l.start)} – {shortDate(l.end)}</td>
            <td className="r"><div className="meter" style={{ margin: 0, width: 60, marginLeft: 'auto' }}><i style={{ width: `${elapsed * 100}%` }} /></div><span className="small muted">{Math.round(elapsed * 100)}%</span></td>
            <td className="r">{eur(planned.spend)}</td>
            <td className="r"><NumIn label={`Real ${l.platform} ${l.format}`} value={l.actual?.spend} onCommit={(spend) => onSet(l.id, { spend })} /></td>
            <td className="r">{l.actual?.spend !== undefined && planned.spend ? fmt((l.actual.spend / planned.spend) * 100, 'pct') : '—'}</td>
            <td><span className={'pill ' + PACE_CLS[status]}>{status}</span></td>
            {ks.map((k) => (
              <td key={k} className="r">
                <NumIn label={`${LABEL[k]} ${l.platform} ${l.format}`} dec={k === 'grp' ? 1 : 0} value={l.actual?.[k as keyof LineActuals] as number | undefined} onCommit={(v) => onSet(l.id, { [k]: v })} />
                <div className="small muted">{planned[k] ? val(k, planned[k]) : '—'}</div>
              </td>
            ))}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

/** Free-text insights on the campaign's performance, overall and per medium; they go into the exports. */
function Insights({ campaign, media }: { campaign: Campaign; media: string[] }) {
  const update = useStore((s) => s.updateCampaign);
  const me = useStore((s) => s.currentUserId);
  const users = useStore((s) => s.users);
  const ins = campaign.insights ?? {};
  const [tab, setTab] = useState('general');
  const save = (patch: Partial<NonNullable<Campaign['insights']>>) => update(campaign.id, { insights: { ...ins, ...patch, updatedAt: new Date().toISOString(), updatedBy: me } });
  const value = tab === 'general' ? ins.general ?? '' : ins.media?.[tab] ?? '';
  const filled = (k: string) => !!(k === 'general' ? ins.general : ins.media?.[k])?.trim();
  return (
    <div className="card">
      <div className="card-h"><h2>Insights e comentários</h2><span className="sub">vão para as exportações de reporting (Excel e PowerPoint){ins.updatedAt ? ` · editado ${shortDate(ins.updatedAt.slice(0, 10))} por ${users.find((u) => u.id === ins.updatedBy)?.name ?? '—'}` : ''}</span></div>
      <div className="card-b stack" style={{ gap: 10 }}>
        <div className="media-tabs" role="tablist" aria-label="Insights">
          <button role="tab" aria-selected={tab === 'general'} className={tab === 'general' ? 'on' : ''} onClick={() => setTab('general')}>Campanha{filled('general') ? ' ✓' : ''}</button>
          {media.map((m) => <button key={m} role="tab" aria-selected={tab === m} className={tab === m ? 'on' : ''} onClick={() => setTab(m)}><i className="dot" style={{ background: mediaColor(m) }} />{m}{filled(m) ? ' ✓' : ''}</button>)}
        </div>
        <textarea className="input" rows={5} aria-label={tab === 'general' ? 'Insights da campanha' : `Insights de ${tab}`} value={value}
          placeholder={tab === 'general' ? 'Ex.: a campanha está em linha com o planeado; o digital está a gerar leads abaixo do CPL objetivo; recomendamos reforçar a TV na última semana…' : `Desempenho de ${tab}: o que está a correr bem, o que está abaixo do esperado e o que recomendamos.`}
          onChange={(e) => (tab === 'general' ? save({ general: e.target.value }) : save({ media: { ...(ins.media ?? {}), [tab]: e.target.value } }))} />
      </div>
    </div>
  );
}

/** Detail of one medium by a dimension: vehicle, format, theme, segment, creative, spot, daypart… */
function MediaDetail({ rep }: { rep: ReturnType<typeof campaignReport> }) {
  const [media, setMedia] = useState(rep.byMedia[0]?.media ?? 'Digital');
  const [dimKey, setDimKey] = useState('');
  const mr = rep.byMedia.find((m) => m.media === media) ?? rep.byMedia[0];
  if (!mr) return null;
  const dims = dimensionsFor(mr.media);
  const dim = dims.find((d) => d.key === dimKey) ?? dims[0];
  const rows = breakdown(mr.lines, dim);
  const kpis = (MEDIA_KPIS[mr.media] ?? []).filter((k) => mr.planned[k] > 0);
  const col = mediaColor(mr.media);
  const bc = mr.media === 'TV' || mr.media === 'Rádio';
  const chart = rows.slice(0, 10).map((r) => ({ name: r.value.length > 28 ? r.value.slice(0, 27) + '…' : r.value, Planeado: Math.round(r.planned.spend), Real: Math.round(r.real.spend) }));
  const unit = (f: Figures) => { const r = ratios(f); return mr.media === 'Digital' ? `CPM ${fmt(r.cpm, 'money')} · CTR ${fmt(r.ctr, 'pct')}${r.cpl ? ` · CPL ${fmt(r.cpl, 'money')}` : ''}` : bc ? `CPP ${fmt(r.cpp, 'money')}` : r.cpm ? `CPM ${fmt(r.cpm, 'money')}` : ''; };
  return (
    <div className="card">
      <div className="card-h"><h2>Detalhe por meio</h2><span className="sub">planeado vs real por {dim.label.toLowerCase()}</span></div>
      <div className="card-b stack" style={{ gap: 12 }}>
        <div className="media-tabs" role="tablist" aria-label="Meio do detalhe">
          {rep.byMedia.map((m) => <button key={m.media} role="tab" aria-selected={m.media === mr.media} className={m.media === mr.media ? 'on' : ''} onClick={() => { setMedia(m.media); setDimKey(''); }}><i className="dot" style={{ background: mediaColor(m.media) }} />{m.media}</button>)}
        </div>
        <div className="row">
          <span className="small muted">Ver por</span>
          <div className="seg" role="group" aria-label="Dimensão">{dims.map((d) => <button key={d.key} className={d.key === dim.key ? 'on' : ''} onClick={() => setDimKey(d.key)}>{d.label}</button>)}</div>
        </div>
        <div className="grid">
          <div className="span-5" style={{ height: Math.max(220, chart.length * 34 + 40) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 0 }} barGap={1} barCategoryGap={8}>
                <CartesianGrid horizontal={false} />
                <XAxis type="number" tickLine={false} axisLine={false} tickFormatter={(v) => compactEur(v)} />
                <YAxis type="category" dataKey="name" width={150} tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
                <Tooltip cursor={{ fill: 'var(--surface-2)' }} formatter={(v: number) => eur(v)} contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 6, fontSize: 12 }} />
                <Bar dataKey="Planeado" fill="var(--line-strong)" radius={[0, 3, 3, 0]} isAnimationActive={false} />
                <Bar dataKey="Real" fill={col} radius={[0, 3, 3, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="span-7" style={{ minWidth: 0 }}>
            <div className="tbl-wrap" tabIndex={0} role="region" aria-label={`Detalhe de ${mr.media} por ${dim.label}`} style={{ boxShadow: 'none', maxHeight: 420 }}>
              <table className="tbl">
                <thead><tr><th>{dim.label}</th><th className="r">Planeado</th><th className="r">Real</th><th style={{ minWidth: 120 }}>Execução</th>{kpis.map((k) => <th key={k} className="r">{LABEL[k]}<div className="small muted" style={{ fontWeight: 500 }}>real / plano</div></th>)}<th>Custos reais</th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.value}>
                    <td><b style={{ fontWeight: 600 }}>{r.value}</b><div className="small muted">{r.lines} {r.lines === 1 ? 'inserção' : 'inserções'}</div></td>
                    <td className="r">{eur(r.planned.spend)}</td>
                    <td className="r"><b>{eur(r.real.spend)}</b></td>
                    <td><Progress real={r.real.spend} planned={r.planned.spend} expected={r.expected.spend} color={col} /><span className="small muted">{pctTxt(delivery(r.real.spend, r.planned.spend))}</span></td>
                    {kpis.map((k) => <td key={k} className="r">{val(k, r.real[k])}<div className="small muted">{val(k, r.planned[k])}</div></td>)}
                    <td className="small">{unit(r.real)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {dim.allocated && <p className="small muted" style={{ margin: '6px 0 0' }}>Os valores reais entram por inserção; por {dim.label.toLowerCase()} são repartidos pelo peso de cada uma no plano{bc && (dim.key === 'copy' || dim.key === 'daypart') ? ' (GRP de cada spot / faixa no plano de breaks)' : ''}.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

export type { Figures };
