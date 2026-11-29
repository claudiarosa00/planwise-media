import { useEffect, useState } from 'react';
import { AlertTriangle, Calculator, Copy, Lock, Trash2, Unlock, X } from 'lucide-react';
import { useStore } from '../store/store';
import { DEFAULT_INPUTS, isOfflineLine, relevantMetrics, solve, UNIT_COST_FIELD } from '../engine/calc';
import { MEDIA_PROFILES, metricLabel, profileOf } from '../domain/media';
import LineNamings from './LineNamings';
import BroadcastPlanner from './BroadcastPlanner';
import TargetingSection from './TargetingSection';
import { breakTotals, durationFromFormat, isBreakMedia, TARGETS } from '../domain/audiences';
import { platformOptions } from './plannerShared';
import { Field, Select, ConfirmButton, TagInput } from '../ui/common';
import { fmt, METRICS, parseNum } from '../ui/format';
import type { BuyType, CampaignType, FunnelStage, MetricKey, PlanLine } from '../domain/types';

const COST_KEYS: MetricKey[] = ['gross', 'discountPct', 'net', 'techCost', 'otherCost', 'total'];
const OFFLINE_KEYS: MetricKey[] = ['insertions', 'unitPrice', 'grp', 'cpp', 'reachPct', 'frequency'];
const METRIC_KEYS: MetricKey[] = ['impressions', 'reach', 'frequency', 'clicks', 'views', 'leads', 'conversions', 'ctr', 'vtr', 'cvr', 'cpm', 'cpc', 'cpv', 'cpl', 'cpa'];

function MetricInput({ line, k }: { line: PlanLine; k: MetricKey }) {
  const setMetric = useStore((s) => s.setMetric);
  const toggle = useStore((s) => s.toggleMetricMode);
  const manual = line.manual.includes(k) || k === 'techCost' || k === 'otherCost';
  const meta = METRICS[k];
  const value = line.values[k];
  const [text, setText] = useState('');
  const [editing, setEditing] = useState(false);
  const res = solve(line);
  const why = !manual ? res.derivedBy[k] : undefined;
  const alwaysAuto = k === 'total';
  const shown = editing ? text : value === undefined ? '' : fmt(value, meta.kind);
  const commit = () => {
    setEditing(false);
    if (alwaysAuto) return;
    const n = parseNum(text);
    if (text.trim() === '' && line.manual.includes(k)) setMetric(line.id, k, undefined);
    else if (n !== undefined) setMetric(line.id, k, n);
  };
  return (
    <div className="metric-field">
      <div className="top">
        <label htmlFor={`m-${line.id}-${k}`}>{metricLabel(k, line.media, meta.label)}</label>
        {!alwaysAuto && k !== 'techCost' && k !== 'otherCost' && (
          <button className={'mode-toggle' + (manual ? ' manual' : '')} onClick={() => toggle(line.id, k)}
            title={manual ? 'Valor introduzido: clique para passar a calculado' : 'Valor calculado: clique para introduzir manualmente'}>
            {manual ? <Lock size={10} /> : <Calculator size={10} />}{manual ? 'Manual' : 'Auto'}
          </button>
        )}
      </div>
      <input id={`m-${line.id}-${k}`} className={'input num' + (manual ? '' : ' auto')} value={shown} inputMode="decimal"
        placeholder={manual ? 'Introduzir valor' : 'Sem dados suficientes'}
        onFocus={() => { setEditing(true); setText(value === undefined ? '' : String(+value.toFixed(meta.kind === 'money4' ? 4 : 2))); }}
        onChange={(e) => setText(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setEditing(false); } }}
        readOnly={alwaysAuto} />
      <div className="why">{why ? `ƒ ${why}` : manual ? 'Introduzido pelo planeador' : ''}</div>
    </div>
  );
}

/** All fields of one insertion (plan line). Used inline in the campaign builder and in the planner drawer. */
export function InsertionForm({ lineId, showNamings = true }: { lineId: string; showNamings?: boolean }) {
  const line = useStore((s) => s.lines.find((l) => l.id === lineId));
  const settings = useStore((s) => s.settings);
  const update = useStore((s) => s.updateLine);
  const setBuyType = useStore((s) => s.setBuyType);
  const editor = useStore((s) => s.users.find((u) => u.id === line?.updatedBy));
  const applyBreakPlan = useStore((s) => s.applyBreakPlan);
  const campaignUrl = useStore((s) => s.campaigns.find((c) => c.id === line?.campaignId)?.landingUrl ?? '');
  const [bpOpen, setBpOpen] = useState(false);
  const campaign = useStore((s) => s.campaigns.find((c) => c.id === line?.campaignId));
  if (!line) return null;
  const tx = settings.taxonomy;
  const rel = relevantMetrics(line);
  const res = solve(line);
  const u = (patch: Partial<PlanLine>) => update(line.id, patch);
  const offline = isOfflineLine(line);
  const profile = profileOf(line.media);
  const platformsFor = (supplier: string) => tx.platforms[supplier] ?? [];
  const changeMedia = (media: string) => {
    const p = MEDIA_PROFILES[media];
    if (!p) return u({ media });
    // switching medium re-seeds channel, supplier, format and buying model from the media profile
    u({ media, channel: p.channel, supplier: p.supplier, platform: p.platform, format: p.format, buyType: p.buyType,
      values: { ...p.values }, manual: DEFAULT_INPUTS[p.buyType], duration: p.duration, placement: '' });
  };
  const metricKeys = (offline ? OFFLINE_KEYS : METRIC_KEYS).filter((k) => rel.has(k));

  return (
    <fieldset className="ins-fieldset">
      {res.warnings.length > 0 && (
        <div className="warnings">
          {res.warnings.map((w, i) => <div key={i} className={'warn-row ' + w.severity}><AlertTriangle size={14} style={{ flex: 'none', marginTop: 2 }} /><span><b>{METRICS[w.field].label}:</b> {w.message}</span></div>)}
        </div>
      )}
      <section className="fsec sec-id">
        <div className="section-t">Identificação e estratégia</div>
        <div className="form-grid">
          <Field label="Meio" hint="adapta campos e cálculo"><Select value={line.media} options={tx.media} onChange={changeMedia} /></Field>
          <Field label="Canal"><Select value={line.channel} options={tx.channels[line.media] ?? []} onChange={(channel) => u({ channel })} /></Field>
          <Field label="Fornecedor"><Select value={line.supplier} options={tx.suppliers} onChange={(supplier) => u({ supplier, platform: platformsFor(supplier)[0] ?? line.platform })} /></Field>
          <Field label={offline ? 'Suporte / estação / publicação' : 'Plataforma / Publisher'}>
            <Select value={line.platform} options={platformsFor(line.supplier).length ? platformsFor(line.supplier) : platformOptions(tx)}
              onChange={(platform) => u({ platform, supplier: Object.entries(tx.platforms).find(([, ps]) => ps.includes(platform))?.[0] ?? line.supplier })} />
          </Field>
          <Field label="Formato"><Select value={line.format} options={tx.formats} onChange={(format) => u(line.media !== 'Digital' && durationFromFormat(format) ? { format, duration: durationFromFormat(format) } : { format })} /></Field>
          <Field label="Objetivo de comunicação"><Select value={line.objective} options={tx.objectives} onChange={(objective) => u({ objective })} /></Field>
          <Field label="Fase do funil"><Select value={line.funnel} options={['Awareness', 'Consideration', 'Conversion', 'Loyalty']} onChange={(v) => u({ funnel: v as FunnelStage })} /></Field>
          <Field label="Branding ou Performance">
            <div className="seg" style={{ alignSelf: 'start' }}>{(['Branding', 'Performance'] as CampaignType[]).map((t) => (
              <button type="button" key={t} className={line.campaignType === t ? 'on' : ''} onClick={() => u({ campaignType: t })}>{t}</button>
            ))}</div>
          </Field>
          <Field label="Tipo de compra" hint="ajusta métricas"><Select value={line.buyType} options={tx.buyTypes} onChange={(v) => setBuyType(line.id, v as BuyType)} /></Field>
          <Field label="Temas / contextos editoriais" hint={line.media === 'Digital' ? '1 ad e 1 UTM por tema' : undefined}><TagInput value={line.themes?.length ? line.themes : line.theme ? [line.theme] : []} onChange={(themes) => u({ themes, theme: themes[0] ?? '' })} suggestions={tx.themes} placeholder="Escolher temas…" /></Field>
          <Field label="Início"><input type="date" className="input" value={line.start} onChange={(e) => u({ start: e.target.value })} /></Field>
          <Field label="Fim"><input type="date" className="input" value={line.end} min={line.start} onChange={(e) => u({ end: e.target.value })} /></Field>
          {profile.placementLabel && line.media !== 'Digital' && (
            <Field label={profile.placementLabel} className="span2"><input className="input" value={line.placement ?? ''} onChange={(e) => u({ placement: e.target.value })} placeholder={({ TV: 'Ex.: Prime-time, Telejornal', Rádio: 'Ex.: Manhãs 7h-10h, Drive-time', Imprensa: 'Ex.: Secção Economia, página ímpar', Exterior: 'Ex.: Circuito Lisboa centro, 200 faces', Cinema: 'Ex.: Salas Lisboa e Porto' } as Record<string, string>)[line.media] ?? ''} /></Field>
          )}
          {profile.durationLabel && line.media !== 'Digital' && (
            <Field label={profile.durationLabel}><input type="number" min={1} className="input num" value={line.duration ?? ''} onChange={(e) => u({ duration: Number(e.target.value) || undefined })} /></Field>
          )}
          {line.media !== 'Digital' && (
            <>
              <Field label={line.media === 'Imprensa' || line.media === 'Exterior' ? 'Peças / criatividades' : 'Spots / peças'} hint="1 naming por peça × versão" className="span2">
                <TagInput value={line.creatives} onChange={(creatives) => u({ creatives })} placeholder="Ex.: Hero30s" />
              </Field>
              <Field label="Versões por peça"><input type="number" min={1} max={10} className="input" value={line.versions} onChange={(e) => u({ versions: Math.max(1, Math.min(10, Number(e.target.value) || 1)) })} /></Field>
            </>
          )}
        </div>
      </section>
      {line.media === 'Digital' && <TargetingSection line={line} onChange={u} />}
      {isBreakMedia(line.media) && (() => {
        const bt = breakTotals(line);
        const tgt = TARGETS.find((x) => x.id === line.breakPlan?.target);
        return (
          <section className="fsec sec-breaks">
            <div className="section-t">Plano de breaks · audiências</div>
            {line.breakPlan && bt.spots > 0 ? (
              <div className="bp-summary">
                <div><span>Target</span><b>{tgt?.label}</b></div>
                <div><span>Spots</span><b>{bt.spots}</b></div>
                <div><span>GRP</span><b>{bt.grp.toFixed(1).replace('.', ',')}</b></div>
                <div><span>Cobertura</span><b>{bt.reach.toFixed(1).replace('.', ',')}%</b></div>
                <div><span>OTS</span><b>{bt.frequency.toFixed(2).replace('.', ',')}</b></div>
                <div><span>% Prime</span><b>{bt.grp ? Math.round((bt.primeGrp / bt.grp) * 100) : 0}%</b></div>
              </div>
            ) : <p className="small muted" style={{ margin: '0 0 8px' }}>Ainda sem plano de breaks. Planeie spot a spot por programa e dia, com ratings do target escolhido.</p>}
            <div className="row" style={{ marginTop: 8 }}>
              <button type="button" className="btn primary" onClick={() => setBpOpen(true)}>{line.breakPlan ? `Editar plano de ${line.media}` : `Planear ${line.media} por break`}</button>
              {line.breakPlan && <button type="button" className="btn ghost" onClick={() => applyBreakPlan(line.id, undefined)}>Desligar plano de breaks</button>}
              {line.breakPlan && <span className="small muted">Spots, GRP, cobertura e investimento bruto vêm do plano de breaks.</span>}
            </div>
            {bpOpen && campaign && (line.media === 'TV' || line.media === 'Rádio') && <BroadcastPlanner campaign={campaign} media={line.media} onClose={() => setBpOpen(false)} />}
          </section>
        );
      })()}
      <section className="fsec sec-cost">
        <div className="section-t">Custos e investimento</div>
        <div className="form-grid three">{COST_KEYS.map((k) => <MetricInput key={k} line={line} k={k} />)}</div>
      </section>
      <section className="fsec sec-met">
        <div className="section-t">Métricas estimadas <span className="muted" style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>· {line.media} · {line.buyType}{rel.has('views') ? ' · vídeo' : ''}</span></div>
        <div className="form-grid three">{metricKeys.map((k) => <MetricInput key={k} line={line} k={k} />)}</div>
        <p className="small muted" style={{ marginBottom: 0 }}>
          <Unlock size={11} /> Escolha quais os valores a introduzir (Manual) e quais calcular (Auto).{offline ? ' GRP = Investimento ÷ CPP · Frequência = GRP ÷ Reach %.' : ''}
        </p>
      </section>
      <section className="fsec sec-notes">
        <div className="section-t">Observações</div>
        <textarea className="input" rows={3} value={line.notes} onChange={(e) => u({ notes: e.target.value })} placeholder="Notas para a equipa ou para o cliente" />
        {editor && line.updatedAt && <div className="small muted" style={{ marginTop: 6 }}>Última alteração por {editor.name} · {new Date(line.updatedAt).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' })}</div>}
      </section>
      {showNamings && (
        <section className="fsec sec-naming">
          <div className="section-t">{line.media === 'Digital' ? 'Namings e UTMs gerados para esta inserção' : 'Namings offline desta inserção'}</div>
          {line.media === 'Digital' && (
            <div className="form-grid" style={{ marginBottom: 10 }}>
              <Field label="URL de destino" hint={campaignUrl ? 'vazio = URL da campanha' : 'obrigatório para os UTMs'} className="full">
                <input className="input mono" type="url" value={line.landingUrl ?? ''} placeholder={campaignUrl || 'https://…'} onChange={(e) => u({ landingUrl: e.target.value.trim() || undefined })} />
              </Field>
            </div>
          )}
          <LineNamings lineId={line.id} />
        </section>
      )}
    </fieldset>
  );
}

export default function LineEditor({ lineId, onClose }: { lineId: string; onClose: () => void }) {
  const line = useStore((s) => s.lines.find((l) => l.id === lineId));
  const duplicate = useStore((s) => s.duplicateLine);
  const del = useStore((s) => s.deleteLines);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  if (!line) return null;
  const unit = UNIT_COST_FIELD[line.buyType];

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label="Editar linha de planeamento">
        <div className="drawer-h">
          <div style={{ minWidth: 0 }}>
            <div className="small muted">{line.media} · {line.channel} · {line.supplier}</div>
            <h3>{line.platform} — {line.format}</h3>
            <div className="row" style={{ marginTop: 6 }}>
              <span className="pill brand">{line.buyType}</span>
              <span className="pill neutral">{line.funnel}</span>
              <span className={'pill ' + (line.campaignType === 'Branding' ? 'brand' : 'good')}>{line.campaignType}</span>
              <span className="small muted">Custo unitário: <b className="num">{fmt(line.values[unit], METRICS[unit].kind)}</b></span>
            </div>
          </div>
          <button className="btn icon ghost" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="drawer-b">
          <InsertionForm lineId={line.id} />
        </div>
        <div className="drawer-f">
          <button className="btn" onClick={() => duplicate(line.id)}><Copy size={14} />Duplicar</button>
          <ConfirmButton className="btn danger" label="Confirmar eliminação" onConfirm={() => { del([line.id]); onClose(); }}><Trash2 size={14} />Eliminar</ConfirmButton>
          <button className="btn primary" style={{ marginLeft: 'auto' }} onClick={onClose}>Concluído</button>
        </div>
      </aside>
    </>
  );
}
