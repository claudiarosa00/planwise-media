import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useState } from 'react';
import { compactEur, eur, monthLabel, shortDate } from './format';
import { SERIES } from './common';

export interface BarDatum { label: string; value: number; sub?: string }

/** Horizontal bar list: one measure, one hue, values labelled. Best for ranked breakdowns. */
export function BarList({ data, total, color = 'var(--accent)', colorOf, format = eur }: { data: BarDatum[]; total?: number; color?: string; colorOf?: (label: string) => string; format?: (n: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const sum = total ?? data.reduce((a, d) => a + d.value, 0);
  if (!data.length) return <div className="empty small">Sem dados para os filtros selecionados.</div>;
  return (
    <div className="bars" role="list">
      {data.map((d) => (
        <div className="bar-row" key={d.label} role="listitem" title={`${d.label}: ${format(d.value)}${d.sub ? ' · ' + d.sub : ''}`}>
          <span className="lab">{d.label}</span>
          <span className="track"><span className="fillbar" style={{ width: `${(d.value / max) * 100}%`, background: colorOf?.(d.label) ?? color, display: 'block' }} /></span>
          <span className="val">{format(d.value)}<small>{sum ? Math.round((d.value / sum) * 100) : 0}%</small></span>
        </div>
      ))}
    </div>
  );
}

/** Two-part share bar (e.g. Branding vs Performance). */
export function SplitBar({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const sum = parts.reduce((a, p) => a + p.value, 0) || 1;
  return (
    <div className="stack">
      <div style={{ display: 'flex', height: 18, gap: 2, borderRadius: 4, overflow: 'hidden' }}>
        {parts.filter((p) => p.value > 0).map((p) => (
          <div key={p.label} title={`${p.label}: ${eur(p.value)}`} style={{ width: `${(p.value / sum) * 100}%`, background: p.color }} />
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${parts.length}, minmax(0,1fr))`, gap: 12 }}>
        {parts.map((p) => (
          <div key={p.label}>
            <div className="row small" style={{ gap: 6, color: 'var(--ink-2)' }}><i className="dot" style={{ background: p.color }} />{p.label}</div>
            <div style={{ font: '800 17px var(--f-display)', fontVariantNumeric: 'tabular-nums' }}>{Math.round((p.value / sum) * 100)}%</div>
            <div className="small muted num">{eur(p.value)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Funnel: investment per stage, ordinal blue ramp, stages always in funnel order. */
export function FunnelBars({ data }: { data: { stage: string; value: number; volume: string }[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const ramp = ['#2370cd', '#338ced', '#6aabf1', '#9dc8f7'];
  return (
    <div className="stack" style={{ gap: 8 }}>
      {data.map((d, i) => (
        <div key={d.stage} style={{ display: 'grid', gridTemplateColumns: '110px minmax(0,1fr)', gap: 10, alignItems: 'center' }} title={`${d.stage}: ${eur(d.value)}`}>
          <span className="small" style={{ color: 'var(--ink-2)', fontWeight: 600 }}>{d.stage}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'var(--surface-2)', borderRadius: 4 }}>
            {/* narrow bars carry their value beside them instead of inside */}
            <div style={{ width: `${Math.max(4, (d.value / max) * 100)}%`, background: ramp[i], height: 30, borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', color: i < 2 ? '#fff' : '#0e3d7e', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', flex: 'none' }}>
              {d.value > 0 && d.value / max >= 0.35 ? eur(d.value) : ''}
            </div>
            {d.value > 0 && d.value / max < 0.35 && <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink)', whiteSpace: 'nowrap' }}>{eur(d.value)}</span>}
            <div style={{ display: 'none' }}>
            </div>
          </div>
          <span />
          <span className="small muted" style={{ marginTop: -4 }}>{d.volume}</span>
        </div>
      ))}
    </div>
  );
}

type Row = { period: string } & Record<string, number | string>;

function TimeTip({ active, payload, label, bucket }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string; bucket: 'week' | 'month' }) {
  if (!active || !payload?.length) return null;
  const total = payload.reduce((a, p) => a + (p.value || 0), 0);
  return (
    <div className="chart-tip">
      <div className="t">{bucket === 'week' ? `Semana de ${shortDate(label!)}` : monthLabel(label!)}</div>
      {[...payload].reverse().filter((p) => p.value > 0).map((p) => (
        <div className="r" key={p.name}><span><i className="dot" style={{ background: p.color }} />{p.name}</span><span>{eur(p.value)}</span></div>
      ))}
      <div className="r" style={{ borderTop: '1px solid var(--line)', marginTop: 4, paddingTop: 4, fontWeight: 700 }}><span>Total</span><span>{eur(total)}</span></div>
    </div>
  );
}

export function TimeChart({ rows, keys, colorOf, bucket }: { rows: Row[]; keys: string[]; colorOf: (k: string) => string; bucket: 'week' | 'month' }) {
  const [hover, setHover] = useState<string | null>(null);
  if (!rows.length) return <div className="empty small">Sem dados para os filtros selecionados.</div>;
  return (
    <div>
      <div className="legend" style={{ marginBottom: 8 }}>
        {keys.map((k) => (
          <span key={k} onMouseEnter={() => setHover(k)} onMouseLeave={() => setHover(null)} style={{ opacity: hover && hover !== k ? 0.45 : 1, cursor: 'default' }}>
            <i className="dot" style={{ background: colorOf(k) }} />{k}
          </span>
        ))}
      </div>
      <div style={{ height: 260 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 6, right: 6, left: 0, bottom: 0 }} barCategoryGap={bucket === 'week' ? 3 : 18}>
            <CartesianGrid vertical={false} strokeDasharray="0" />
            <XAxis dataKey="period" tickLine={false} axisLine={{ stroke: 'var(--line-strong)' }} tickFormatter={(v) => (bucket === 'week' ? shortDate(v) : monthLabel(v))} minTickGap={16} />
            <YAxis tickLine={false} axisLine={false} tickFormatter={(v) => compactEur(v)} width={58} />
            <Tooltip cursor={{ fill: 'var(--surface-2)' }} content={<TimeTip bucket={bucket} />} />
            {keys.map((k, i) => (
              <Bar key={k} dataKey={k} stackId="a" fill={colorOf(k)} stroke="var(--surface)" strokeWidth={1}
                fillOpacity={hover && hover !== k ? 0.3 : 1} radius={i === keys.length - 1 ? [3, 3, 0, 0] : 0} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Stable colour per category: by position in a fixed list (not by rank), folding past 8. */
export function colorMap(values: string[]) {
  const m = new Map<string, string>();
  values.forEach((v, i) => m.set(v, i < 8 ? SERIES[i] : 'var(--ink-3)'));
  return (k: string) => m.get(k) ?? 'var(--ink-3)';
}

/**
 * Categorical palette with a cap: the 7 largest categories keep their own colour and the
 * rest fold into one grey "Outros", so no two series ever share a colour.
 */
export function foldedColors(totals: { k: string; v: number }[], max = 7) {
  const sorted = [...totals].sort((a, b) => b.v - a.v);
  const top = sorted.slice(0, sorted.length > max + 1 ? max : max + 1).map((x) => x.k);
  const folded = sorted.length > top.length;
  const m = new Map<string, string>();
  top.forEach((k, i) => m.set(k, SERIES[i]));
  return {
    legend: folded ? [...top, 'Outros'] : top,
    bucket: (k: string) => (m.has(k) ? k : 'Outros'),
    colorOf: (k: string) => m.get(k) ?? 'var(--ink-3)',
  };
}
