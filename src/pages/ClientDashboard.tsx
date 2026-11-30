import { useMemo, useState } from 'react';
import { ArrowRight, Plus, X } from 'lucide-react';
import { applyFilters, useClient, useStore } from '../store/store';
import { aggregate, spendOverTime } from '../engine/calc';
import { compact, eur, fmt, int, shortDate } from '../ui/format';
import { BarList, foldedColors, FunnelBars, SplitBar, TimeChart } from '../ui/charts';
import { FUNNEL_ORDER, MultiSelect, rowKeys } from '../ui/common';
import type { Campaign, Filters, PlanLine } from '../domain/types';

const STATUSES = ['Rascunho', 'Em aprovação', 'Aprovada', 'Em curso', 'Terminada'];
const statusCls: Record<string, string> = { Rascunho: 'neutral', 'Em aprovação': 'warn', Aprovada: 'good', 'Em curso': 'brand', Terminada: 'neutral' };

export function filterCampaigns(cs: Campaign[], f: Filters) {
  return cs.filter((c) => (!f.year.length || f.year.includes(String(c.year))) && (!f.status.length || f.status.includes(c.status)));
}

export function ClientFilterBar({ campaigns, lines }: { campaigns: Campaign[]; lines: PlanLine[] }) {
  const f = useStore((s) => s.filters);
  const set = useStore((s) => s.setFilters);
  const clear = useStore((s) => s.clearFilters);
  const uniq = (k: keyof PlanLine) => [...new Set(lines.map((l) => String(l[k])))].sort();
  const years = [...new Set(campaigns.map((c) => String(c.year)))].sort().reverse();
  const chips = (Object.entries(f) as [keyof Filters, string[]][]).flatMap(([k, vs]) => vs.map((v) => ({ k, v })));
  return (
    <div className="filterbar">
      <MultiSelect label="Ano" options={years} value={f.year} onChange={(year) => set({ year })} />
      <MultiSelect label="Estado" options={STATUSES} value={f.status} onChange={(status) => set({ status })} />
      <MultiSelect label="Branding / Performance" options={['Branding', 'Performance']} value={f.campaignType} onChange={(v) => set({ campaignType: v as Filters['campaignType'] })} />
      <span style={{ width: 1, height: 20, background: 'var(--line-strong)' }} />
      <MultiSelect label="Meio" options={uniq('media')} value={f.media} onChange={(media) => set({ media })} />
      <MultiSelect label="Canal" options={uniq('channel')} value={f.channel} onChange={(channel) => set({ channel })} />
      <MultiSelect label="Plataforma" options={uniq('platform')} value={f.platform} onChange={(platform) => set({ platform })} />
      {chips.map(({ k, v }) => (
        <span className="chip accent" key={k + v}>{v}<button aria-label={`Remover filtro ${v}`} onClick={() => set({ [k]: (f[k] as string[]).filter((x) => x !== v) } as Partial<Filters>)}><X size={12} /></button></span>
      ))}
      {chips.length > 0 && <button className="btn ghost sm" onClick={clear}>Limpar filtros</button>}
    </div>
  );
}

const sumBy = (lines: PlanLine[], key: (l: PlanLine) => string) => {
  const m = new Map<string, number>();
  for (const l of lines) m.set(key(l), (m.get(key(l)) ?? 0) + (l.values.total ?? 0));
  return [...m.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
};

export default function ClientDashboard() {
  const { client, campaigns, lines } = useClient();
  const filters = useStore((s) => s.filters);
  const openCampaign = useStore((s) => s.openCampaign);
  const createCampaign = useStore((s) => s.createCampaign);
  const go = useStore((s) => s.go);
  const [timeBy, setTimeBy] = useState<'channel' | 'campaignType' | 'brand'>('channel');

  const cs = useMemo(() => filterCampaigns(campaigns, filters), [campaigns, filters]);
  const csIds = useMemo(() => new Set(cs.map((c) => c.id)), [cs]);
  const campById = useMemo(() => new Map(campaigns.map((c) => [c.id, c])), [campaigns]);
  const ls = useMemo(() => applyFilters(lines.filter((l) => csIds.has(l.campaignId)), filters), [lines, csIds, filters]);
  const t = useMemo(() => aggregate(ls), [ls]);
  const byCampaign = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of ls) m.set(l.campaignId, (m.get(l.campaignId) ?? 0) + (l.values.total ?? 0));
    return m;
  }, [ls]);
  const rawKey = (l: PlanLine) => (timeBy === 'brand' ? campById.get(l.campaignId)?.brand ?? '' : timeBy === 'campaignType' ? l.campaignType : l.channel);
  // colours come from the unfiltered client, so filtering never repaints a series; small categories fold into "Outros"
  const palette = useMemo(() => {
    const m = new Map<string, number>();
    lines.forEach((l) => m.set(rawKey(l), (m.get(rawKey(l)) ?? 0) + (l.values.total ?? 0)));
    return foldedColors([...m.entries()].map(([k, v]) => ({ k, v })));
  }, [lines, timeBy]);
  const rows = useMemo(() => spendOverTime(ls, 'month', (l) => palette.bucket(rawKey(l))), [ls, palette]);
  const colorOf = palette.colorOf;
  const visibleKeys = palette.legend.filter((k) => rows.some((r) => (r as Record<string, unknown>)[k]));
  const budget = cs.reduce((a, c) => a + c.budget, 0);
  const live = cs.filter((c) => c.status === 'Em curso');
  const upcoming = cs.filter((c) => ['Aprovada', 'Em aprovação', 'Rascunho'].includes(c.status)).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 6);
  const top = [...cs].sort((a, b) => (byCampaign.get(b.id) ?? 0) - (byCampaign.get(a.id) ?? 0)).slice(0, 8);
  const funnel = FUNNEL_ORDER.map((stage) => {
    const a = aggregate(ls.filter((l) => l.funnel === stage));
    const volume = stage === 'Awareness' ? `${compact(a.impressions)} impressões` : stage === 'Consideration' ? `${compact(a.clicks)} cliques · ${compact(a.views)} views` : stage === 'Conversion' ? `${int(a.leads)} leads · ${int(a.conversions)} conversões` : '';
    return { stage, value: a.total, volume };
  }).filter((f) => f.value > 0);

  if (!client) return null;
  return (
    <>
      <div className="page-head">
        <div>
          <div className="small muted">{client.sector} · {client.brands.join(', ')}</div>
          <h1>Dashboard {client.name}</h1>
          <p>{cs.length} de {campaigns.length} campanhas · {ls.length} inserções incluídas pelos filtros.</p>
        </div>
        <div className="actions">
          <button className="btn" onClick={() => go('client-campaigns')}>Ver todas as campanhas</button>
          <button className="btn primary" onClick={createCampaign}><Plus size={15} />Nova campanha</button>
        </div>
      </div>
      <ClientFilterBar campaigns={campaigns} lines={lines} />

      <div className="kpis" style={{ marginBottom: 16 }}>
        <div className="kpi hero">
          <div className="k">Investimento planeado</div>
          <div className="v">{compact(t.total)} €</div>
          <div className="d">Budget aprovado {compact(budget)} € · {budget ? Math.round((t.total / budget) * 100) : 0}%</div>
        </div>
        <div className="kpi"><div className="k">Campanhas</div><div className="v">{int(cs.length)}</div><div className="d">{live.length} em curso</div></div>
        <div className="kpi"><div className="k">Impressões</div><div className="v">{compact(t.impressions)}</div><div className="d">CPM {fmt(t.cpm, 'money')}</div></div>
        <div className="kpi"><div className="k">Cliques</div><div className="v">{compact(t.clicks)}</div><div className="d">CTR {fmt(t.ctr, 'pct')}</div></div>
        <div className="kpi"><div className="k">Views</div><div className="v">{compact(t.views)}</div><div className="d">CPV {fmt(t.cpv, 'money4')}</div></div>
        <div className="kpi"><div className="k">Leads</div><div className="v">{compact(t.leads)}</div><div className="d">CPL {fmt(t.cpl, 'money')}</div></div>
        <div className="kpi"><div className="k">Conversões</div><div className="v">{compact(t.conversions)}</div><div className="d">CPA {fmt(t.cpa, 'money')}</div></div>
      </div>

      <div className="grid">
        <div className="card span-8">
          <div className="card-h">
            <h2>Investimento mensal</h2><span className="sub">todas as campanhas filtradas</span>
            <div className="right"><div className="seg">
              {([['channel', 'Canal'], ['campaignType', 'Tipo'], ['brand', 'Marca']] as const).map(([k, l]) => <button key={k} className={timeBy === k ? 'on' : ''} onClick={() => setTimeBy(k)}>{l}</button>)}
            </div></div>
          </div>
          <div className="card-b"><TimeChart rows={rows as never} keys={visibleKeys} colorOf={colorOf} bucket="month" /></div>
        </div>
        <div className="card span-4">
          <div className="card-h"><h2>Branding vs Performance</h2></div>
          <div className="card-b" style={{ display: 'grid', gap: 20 }}>
            <SplitBar parts={[
              { label: 'Branding', value: ls.filter((l) => l.campaignType === 'Branding').reduce((a, l) => a + (l.values.total ?? 0), 0), color: 'var(--s1)' },
              { label: 'Performance', value: ls.filter((l) => l.campaignType === 'Performance').reduce((a, l) => a + (l.values.total ?? 0), 0), color: 'var(--s2)' },
            ]} />
            <div><div className="section-t">Por fase do funil</div><FunnelBars data={funnel} /></div>
          </div>
        </div>
        <div className="card span-3"><div className="card-h"><h2>Por meio</h2></div><div className="card-b"><BarList data={sumBy(ls, (l) => l.media)} format={(n) => compact(n) + ' €'} /></div></div>
        <div className="card span-3"><div className="card-h"><h2>Por marca</h2></div><div className="card-b"><BarList data={sumBy(ls, (l) => campById.get(l.campaignId)?.brand ?? '')} format={(n) => compact(n) + ' €'} /></div></div>
        <div className="card span-3"><div className="card-h"><h2>Por canal</h2></div><div className="card-b"><BarList data={sumBy(ls, (l) => l.channel)} format={(n) => compact(n) + ' €'} /></div></div>
        <div className="card span-3"><div className="card-h"><h2>Por plataforma</h2></div><div className="card-b"><BarList data={sumBy(ls, (l) => l.platform).slice(0, 8)} total={t.total} format={(n) => compact(n) + ' €'} /></div></div>

        <div className="card span-8">
          <div className="card-h"><h2>Campanhas com maior investimento</h2><div className="right"><button className="btn sm" onClick={() => go('client-campaigns')}>Ver todas<ArrowRight size={13} /></button></div></div>
          <div className="card-b">
            <div className="tbl-wrap" style={{ boxShadow: 'none' }}>
              <table className="tbl">
                <thead><tr><th>Campanha</th><th>Estado</th><th>Período</th><th className="r">Planeado</th><th className="r">Budget</th></tr></thead>
                <tbody>{top.map((c) => (
                  <tr key={c.id} className="clickable" onClick={() => openCampaign(c.id, 'insertions')} {...rowKeys(() => openCampaign(c.id, 'insertions'))}>
                    <td><b style={{ fontWeight: 600 }}>{c.name}</b><div className="small muted">{c.brand} · Nº {c.number}</div></td><td><span className={'pill ' + statusCls[c.status]}>{c.status}</span></td>
                    <td className="muted">{shortDate(c.start)} – {shortDate(c.end)} {c.year}</td><td className="r">{eur(byCampaign.get(c.id))}</td><td className="r muted">{eur(c.budget)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </div>
        </div>
        <div className="card span-4">
          <div className="card-h"><h2>Próximas campanhas</h2></div>
          <div className="card-b stack" style={{ gap: 6 }}>
            {upcoming.length === 0 && <div className="small muted">Sem campanhas planeadas para os filtros atuais.</div>}
            {upcoming.map((c) => (
              <button key={c.id} className="list-btn" onClick={() => openCampaign(c.id, 'insertions')}>
                <span style={{ minWidth: 0 }}><span className="ins-t">{c.name}</span><span className="ins-s">{shortDate(c.start)} {c.year} · {eur(c.budget)}</span></span>
                <span className={'pill ' + statusCls[c.status]}>{c.status}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
