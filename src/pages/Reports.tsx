import { campaignFolder } from '../domain/orders';
import { CampaignOrders } from './Orders';
import { FolderControl } from '../ui/FolderControl';
import { useMemo, useRef, useState } from 'react';
import { FileJson, FileSpreadsheet, Upload, Loader2, PackageOpen, Presentation } from 'lucide-react';
import { useActive, useIsAdmin, useStore } from '../store/store';
import { aggregate, mondayOf } from '../engine/calc';
import { compact, eur, fmt, int, longDate, shortDate } from '../ui/format';
import { BarList } from '../ui/charts';
import { FUNNEL_ORDER } from '../ui/common';
import { mediaColor, mediaFlow } from '../domain/media';
import { saveFile } from '../export/download';
import ExportExcel from './ExportExcel';
import { campaignMix } from '../domain/mix';
import { exportPlanJSON, parsePlanJSON } from '../integrations/adapters';
import type { PlanLine } from '../domain/types';

/** Weekly activation calendar with one row per medium (insertions of the same medium merged). */
function Flowchart({ lines, start, end }: { lines: PlanLine[]; start: string; end: string }) {
  const first = lines.reduce((m, l) => (l.start && l.start < m ? l.start : m), start);
  const last = lines.reduce((m, l) => (l.end && l.end > m ? l.end : m), end);
  const s0 = new Date(mondayOf(new Date(first + 'T00:00:00')) + 'T00:00:00');
  const e0 = new Date(last + 'T00:00:00');
  const weeks: Date[] = [];
  for (let d = new Date(s0); d <= e0; d = new Date(d.getTime() + 7 * 86400000)) weeks.push(d);
  const total = e0.getTime() + 86400000 - s0.getTime();
  const rows = mediaFlow(lines);
  const grand = rows.reduce((a, r) => a + r.total, 0);
  const colorOf = mediaColor;
  const pos = (d: string, endOfDay = false) => new Date(d + 'T00:00:00').getTime() + (endOfDay ? 86400000 : 0) - s0.getTime();
  return (
    <div className="flow">
      <div className="flow-grid" style={{ gridTemplateColumns: `minmax(110px, 150px) 100px 56px minmax(0, 1fr)` }}>
        <div className="flow-head" style={{ borderLeft: 0 }}>Meio</div>
        <div className="flow-head" style={{ textAlign: 'right', paddingRight: 8, borderLeft: 0 }}>Investimento</div>
        <div className="flow-head" style={{ textAlign: 'right', paddingRight: 8, borderLeft: 0 }}>%</div>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${weeks.length}, minmax(0,1fr))` }}>
          {weeks.map((w) => <div key={w.toISOString()} className="flow-head">{shortDate(mondayOf(w))}</div>)}
        </div>
        {rows.map((r) => (
          <div className="flow-row" key={r.media}>
            <div className="flow-label"><i className="dot" style={{ background: colorOf(r.media), marginRight: 6 }} /><b style={{ fontWeight: 600 }}>{r.media}</b></div>
            <div className="flow-label num" style={{ textAlign: 'right', paddingRight: 8 }}>{eur(r.total)}</div>
            <div className="flow-label num muted" style={{ textAlign: 'right', paddingRight: 8 }}>{grand ? fmt((r.total / grand) * 100, 'pct') : '—'}</div>
            <div className="flow-cell" style={{ borderLeft: 0, backgroundImage: `repeating-linear-gradient(to right, var(--line) 0 1px, transparent 1px calc(100% / ${weeks.length}))` }}>
              {r.ranges.map((g) => (
                <div key={g.start} className="flow-bar" title={`${r.media}: ${shortDate(g.start)} – ${shortDate(g.end)}`}
                  style={{ left: `${(pos(g.start) / total) * 100}%`, width: `max(4px, ${((pos(g.end, true) - pos(g.start)) / total) * 100}%)`, background: colorOf(r.media) }} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Reports() {
  const { campaign, lines } = useActive();
  const campaigns = useStore((s) => s.campaigns);
  const allLines = useStore((s) => s.lines);
  const settings = useStore((s) => s.settings);
  const clients = useStore((s) => s.clients);
  const negotiations = useStore((s) => s.negotiations);
  const audiences = useStore((s) => s.audiences);
  const users = useStore((s) => s.users);
  const billing = useStore((s) => s.billing);
  const tasks = useStore((s) => s.tasks);
  const pos = useStore((s) => s.pos);
  const pms = useStore((s) => s.pms);
  const adopsValidated = useStore((s) => s.adopsValidated);
  const orders = useStore((s) => s.orders);
  const state = { campaigns, lines: allLines, settings, clients, negotiations, audiences, users, billing, tasks, pos, adopsValidated, pms, orders };
  const importState = useStore((s) => s.importState);
  const admin = useIsAdmin();
  const notify = useStore((s) => s.notify);
  const [importErr, setImportErr] = useState('');
  const [pptBusy, setPptBusy] = useState(false);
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
          <div className="card span-4"><div className="card-h"><h2>Mix por meio</h2></div><div className="card-b"><BarList data={byMedia} colorOf={mediaColor} /></div></div>
          <div className="card span-4"><div className="card-h"><h2>Mix por canal</h2></div><div className="card-b"><BarList data={byChannel} /></div></div>
          <div className="card span-4"><div className="card-h"><h2>Investimento por fase do funil</h2></div><div className="card-b"><BarList data={byFunnel} color="var(--s3)" /></div></div>
          <div className="card span-12">
            <div className="card-h"><h2>Flowchart</h2><span className="sub">calendário semanal de ativação por meio</span></div>
            <div className="card-b"><Flowchart lines={lines} start={campaign.start} end={campaign.end} /></div>
          </div>
        </div>

        <div className="card">
          <div className="card-h"><h2>Ordens de publicidade</h2><span className="sub">a enviar a cada fornecedor para comprar a campanha</span></div>
          <div className="card-b"><CampaignOrders campaign={campaign} lines={lines} /></div>
        </div>

        <div className="card">
          <div className="card-h"><h2>Exportações</h2></div>
          <div className="card-b">
            <div style={{ marginBottom: 12 }}><FolderControl /></div>
            <div className="grid">
              <div className="span-4 stack" style={{ gap: 8, padding: 14, border: '1px solid var(--line)', borderRadius: 8 }}>
                <div className="row"><FileSpreadsheet size={18} color="var(--good)" /><b>Excel do plano</b><span className="pill good" style={{ marginLeft: 'auto' }}>Disponível</span></div>
                <span className="small muted">Resumo executivo, uma folha detalhada por meio com fórmulas, flowchart por meio e namings. Para trabalhar e validar o plano.</span>
                <div style={{ justifySelf: 'start' }}><ExportExcel campaign={campaign} lines={lines} small /></div>
              </div>
              <div className="span-4 stack" style={{ gap: 8, padding: 14, border: '1px solid var(--line)', borderRadius: 8 }}>
                <div className="row"><FileJson size={18} color="var(--accent)" /><b>Plano completo (JSON)</b><span className="pill good" style={{ marginLeft: 'auto' }}>Disponível</span></div>
                <span className="small muted">Backup completo: clientes (com fichas e fees), campanhas, inserções e valores reais, negociações, audiências, faturação, tarefas, equipa, settings e regras. Pode ser reimportado aqui.</span>
                <div className="row">
                  <button className="btn sm" onClick={async () => say(await saveFile(`planwise_backup_${new Date().toISOString().slice(0, 10)}.json`, exportPlanJSON(state), 'application/json', ['Backups']), 'Plano')}>Exportar</button>
                  <button className="btn sm" disabled={!admin} title={admin ? undefined : 'A importação substitui todos os dados: só a equipa de IT a pode fazer'} onClick={() => fileRef.current?.click()}><Upload size={13} />Importar</button>
                  <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try { importState(parsePlanJSON(await f.text())); setImportErr(''); notify('Plano importado'); } catch (err) { setImportErr((err as Error).message); }
                    e.target.value = '';
                  }} />
                </div>
                {importErr && <span className="small" style={{ color: 'var(--bad)' }}>{importErr}</span>}
              </div>
              <div className="span-4 stack" style={{ gap: 8, padding: 14, border: '1px solid var(--line)', borderRadius: 8 }}>
                <div className="row"><PackageOpen size={18} color="var(--s3)" /><b>Pedido de materiais</b><span className="pill good" style={{ marginLeft: 'auto' }}>Disponível</span></div>
                <span className="small muted">Para as agências criativas: formatos do plano com as especificações técnicas, peças a produzir com os nomes dos ficheiros, URLs com UTMs e prazos de entrega.</span>
                <button className="btn sm" style={{ justifySelf: 'start' }} disabled={!lines.length} onClick={() => useStore.getState().createPMFromPlan(campaign.id)}><PackageOpen size={13} />Criar pedido do plano</button>
              </div>
              <div className="span-4 stack" style={{ gap: 8, padding: 14, border: '1px solid var(--line)', borderRadius: 8 }}>
                <div className="row"><Presentation size={18} color="var(--s2)" /><b>Apresentação (PowerPoint)</b><span className="pill good" style={{ marginLeft: 'auto' }}>Disponível</span></div>
                <span className="small muted">Apresentação para o cliente: capa, objetivos e racional, o plano em números, distribuição por meio, calendário, um diapositivo por meio e as audiências digitais explicadas.</span>
                <button className="btn sm primary" style={{ justifySelf: 'start' }} disabled={!lines.length || pptBusy} onClick={async () => {
                  setPptBusy(true);
                  try {
                    const { planDeckBytes } = await import('../export/ppt');
                    const st = useStore.getState();
                    const client = st.clients.find((x) => x.id === campaign.clientId);
                    const bytes = await planDeckBytes({ campaign, client, lines, settings, audiences: st.audiences.filter((a) => a.clientId === campaign.clientId), owner: st.users.find((u) => u.id === client?.accountOwnerId) });
                    say(await saveFile(`${campaign.number ?? ''}_${campaign.code}_Apresentacao_${new Date().toISOString().slice(0, 10)}.pptx`, bytes, 'application/vnd.openxmlformats-officedocument.presentationml.presentation', campaignFolder(client, campaign, 'Planos')), 'Apresentação');
                  } finally { setPptBusy(false); }
                }}>{pptBusy ? <Loader2 size={13} className="spin" /> : <Presentation size={13} />}Exportar PowerPoint</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
