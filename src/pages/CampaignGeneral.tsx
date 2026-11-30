import { ArrowRight } from 'lucide-react';
import { useStore } from '../store/store';
import { Field, FUNNEL_ORDER, Select, TagInput } from '../ui/common';
import { FIELD_LABELS, formatToken } from '../engine/naming';
import type { Campaign, CampaignStatus, FunnelStage, NamingField, PlanLine } from '../domain/types';
import type { NamingTree } from '../engine/naming';
import { PlanKpis } from './PlanOverview';

const STATUS: CampaignStatus[] = ['Rascunho', 'Em aprovação', 'Aprovada', 'Em curso', 'Terminada'];

export const campaignMissing = (c: Campaign) => [
  !c.brand.trim() && 'marca', !c.name.trim() && 'nome', !c.code.trim() && 'código', !(c.budget > 0) && 'budget', c.end < c.start && 'datas',
].filter(Boolean) as string[];

const suggestCode = (name: string, year: number) => {
  const words = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().split(/\s+/).filter((w) => w.length > 2 && !/^\d+$/.test(w));
  return (words.map((w) => w.slice(0, 4)).slice(0, 2).join('') || 'CMP') + String(year).slice(2);
};

/** Campaign-level naming pattern: fields known now are filled, insertion fields show as placeholders. */
function NamingPattern({ c }: { c: Campaign }) {
  const settings = useStore((s) => s.settings);
  const t = settings.templates.campaign;
  const known: Partial<Record<NamingField, string>> = { client: c.client, brand: c.brand, campaign: c.code, year: String(c.year), objective: c.objective };
  const insertionFields: NamingField[] = ['campaignType', 'media', 'channel', 'supplier', 'platform', 'funnel', 'buyType', 'theme', 'quarter', 'startMonth'];
  const parts = t.tokens.map((tok) => {
    if (tok.field === 'free') return { text: tok.text ?? '', ph: false };
    const v = known[tok.field];
    if (v && !(tok.field === 'objective' || insertionFields.includes(tok.field))) return { text: formatToken(v, t, tok.abbreviate, settings.abbreviations), ph: false };
    return { text: `{${FIELD_LABELS[tok.field]}}`, ph: true };
  }).filter((p) => p.text);
  return (
    <div className="mono small" style={{ background: 'var(--surface-2)', padding: '10px 12px', borderRadius: 6, wordBreak: 'break-all', lineHeight: 1.7 }}>
      {parts.map((p, i) => (
        <span key={i}>{i > 0 && <span className="muted">{t.separator}</span>}<span style={p.ph ? { color: 'var(--accent)', background: 'var(--accent-soft)', borderRadius: 3, padding: '1px 4px' } : { fontWeight: 600 }}>{p.text}</span></span>
      ))}
    </div>
  );
}

export default function CampaignGeneral({ campaign: c, lines, tree }: { campaign: Campaign; lines: PlanLine[]; tree: NamingTree | null }) {
  const update = useStore((s) => s.updateCampaign);
  const setTab = useStore((s) => s.setCampaignTab);
  const tx = useStore((s) => s.settings.taxonomy);
  const client = useStore((s) => s.clients.find((x) => x.id === c.clientId));
  const lineCount = lines.length;
  const u = (p: Partial<Campaign>) => update(c.id, p);
  const missing = campaignMissing(c);

  return (
    <div className="builder-grid">
      <div className="stack" style={{ gap: 16 }}>
        <div className="card tint-id">
          <div className="card-h"><h2>Identificação</h2><span className="sub">campos obrigatórios para avançar</span></div>
          <div className="card-b form-grid three">
            <Field label="Nº campanha" hint="automático"><input className="input num" value={c.number} disabled /></Field>
            <Field label="Cliente"><input className="input" value={`${client?.number ?? ''} · ${c.client}`} disabled /></Field>
            <Field label="Marca"><Select value={c.brand} options={client?.brands ?? []} onChange={(brand) => u({ brand })} /></Field>
            <Field label="Nome da campanha" className="full">
              <input id="c-name" className="input" value={c.name} placeholder="Ex.: Lançamento Vela 5G+"
                onChange={(e) => u({ name: e.target.value })}
                onBlur={() => { if (!c.code && c.name) u({ code: suggestCode(c.name, c.year) }); }} />
            </Field>
            <Field label="Código" hint="entra nos namings"><input id="c-code" className="input mono" value={c.code} onChange={(e) => u({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '') })} placeholder="LANC5G" /></Field>
            <Field label="Ano"><input id="c-year" type="number" className="input" value={c.year} onChange={(e) => u({ year: Number(e.target.value) })} /></Field>
            <Field label="Budget aprovado (€)"><input id="c-budget" type="number" min={0} step={1000} className="input num" value={c.budget || ''} onChange={(e) => u({ budget: Number(e.target.value) })} /></Field>
            <Field label="Início"><input id="c-start" type="date" className="input" value={c.start} onChange={(e) => u({ start: e.target.value })} /></Field>
            <Field label="Fim"><input id="c-end" type="date" className="input" value={c.end} min={c.start} onChange={(e) => u({ end: e.target.value })} /></Field>
            <Field label="Estado"><Select value={c.status} options={STATUS} onChange={(v) => u({ status: v as CampaignStatus })} /></Field>
          </div>
        </div>
        <div className="card tint-class">
          <div className="card-h"><h2>Classificação</h2></div>
          <div className="card-b form-grid">
            <Field label="Objetivo principal"><Select value={c.objective} options={tx.objectives} onChange={(objective) => u({ objective })} /></Field>
            <Field label="Fases do funil" className="full">
              <div className="seg" style={{ alignSelf: 'start' }}>{FUNNEL_ORDER.map((f) => <button type="button" key={f} className={c.funnel.includes(f) ? 'on' : ''}
                onClick={() => u({ funnel: c.funnel.includes(f) ? c.funnel.filter((x) => x !== f) : FUNNEL_ORDER.filter((x) => x === f || c.funnel.includes(x)) as FunnelStage[] })}>{f}</button>)}</div>
            </Field>
            <Field label="Temas / contextos editoriais" className="full"><TagInput value={c.themes} onChange={(themes) => u({ themes })} suggestions={tx.themes} /></Field>
          </div>
        </div>
        <div className="card tint-rationale">
          <div className="card-h"><h2>Racional do plano</h2><span className="sub">aparece no resumo executivo e no Excel</span></div>
          <div className="card-b">
            <textarea id="c-rationale" className="input" rows={7} value={c.rationale ?? ''} onChange={(e) => u({ rationale: e.target.value })}
              placeholder="Contexto, objetivos, estratégia de meios, papel de cada meio, distribuição do investimento e KPIs a acompanhar." />
          </div>
        </div>
        <div className="card tint-channels">
          <div className="card-h"><h2>Outros</h2><span className="sub">segmentações, audiências e canais escolhem-se dentro de cada meio</span></div>
          <div className="card-b form-grid">
            <Field label="URL de destino por defeito" hint="usado nos UTMs; cada inserção digital pode ter o seu" className="full"><input id="c-url" className="input mono" type="url" value={c.landingUrl ?? ''} placeholder="https://…" onChange={(e) => u({ landingUrl: e.target.value.trim() || undefined })} /></Field>
            <Field label="Notas" className="full"><textarea id="c-notes" className="input" rows={3} value={c.notes ?? ''} onChange={(e) => u({ notes: e.target.value })} /></Field>
          </div>
        </div>
      </div>
      <aside className="stack builder-side" style={{ gap: 16 }}>
        <PlanKpis campaign={c} lines={lines} tree={tree} />
        <div className="card">
          <div className="card-h"><h2>Naming da campanha</h2></div>
          <div className="card-b stack" style={{ gap: 8 }}>
            <NamingPattern c={c} />
            <span className="small muted">A negrito: campos já definidos. A azul: preenchidos por cada inserção (plataforma, funil, compra…). O nome final é gerado automaticamente.</span>
          </div>
        </div>
        <div className="card">
          <div className="card-b stack" style={{ gap: 10 }}>
            {missing.length > 0
              ? <span className="small" style={{ color: 'var(--warn)' }}>Falta preencher: {missing.join(', ')}.</span>
              : <span className="pill good" style={{ justifySelf: 'start' }}>Dados gerais completos</span>}
            <button className="btn primary" disabled={missing.length > 0} onClick={() => setTab('insertions')}>
              {lineCount ? `Ir para inserções (${lineCount})` : 'Continuar para inserções'}<ArrowRight size={15} />
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
