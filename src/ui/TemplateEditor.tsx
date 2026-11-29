import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useStore } from '../store/store';
import { FIELD_LABELS, LEVEL_FIELDS } from '../engine/naming';
import type { NamingField, NamingLevel, NamingTemplate } from '../domain/types';
import { uid } from '../domain/sampleData';

export function TemplateEditor({ level }: { level: NamingLevel }) {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const t = settings.templates[level];
  return <TokenTemplateEditor template={t} fields={LEVEL_FIELDS[level]} onChange={(p) => setSettings({ ...settings, templates: { ...settings.templates, [level]: { ...t, ...p } } })} />;
}

/** Edits any token template (namings or UTM parameters). */
export function TokenTemplateEditor({ template: t, fields, onChange: set, compact = false }: { template: NamingTemplate; fields: NamingField[]; onChange: (p: Partial<NamingTemplate>) => void; compact?: boolean }) {
  const move = (i: number, d: number) => {
    const tokens = [...t.tokens];
    const j = i + d;
    if (j < 0 || j >= tokens.length) return;
    [tokens[i], tokens[j]] = [tokens[j], tokens[i]];
    set({ tokens });
  };
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="tpl-row">
        {t.tokens.map((tok, i) => (
          <span key={tok.id} style={{ display: 'contents' }}>
            {i > 0 && <span className="tpl-sep">{t.separator || '·'}</span>}
            <span className="tpl-tok">
              {tok.field === 'free'
                ? <input aria-label="Texto livre" className="mono" value={tok.text ?? ''} onChange={(e) => set({ tokens: t.tokens.map((x) => (x.id === tok.id ? { ...x, text: e.target.value } : x)) })} style={{ width: 70, border: 0, background: 'none', outline: 'none' }} placeholder="texto" />
                : FIELD_LABELS[tok.field]}
              {tok.field !== 'free' && (
                <button title={tok.abbreviate ? 'Usa abreviatura do dicionário (clique para valor completo)' : 'Usa valor completo (clique para abreviar)'}
                  onClick={() => set({ tokens: t.tokens.map((x) => (x.id === tok.id ? { ...x, abbreviate: !x.abbreviate } : x)) })}
                  style={{ font: '700 10px var(--f-mono)', color: tok.abbreviate ? 'var(--accent)' : 'var(--ink-3)' }}>{tok.abbreviate ? 'ABR' : 'FULL'}</button>
              )}
              <button aria-label="Mover para a esquerda" onClick={() => move(i, -1)}><ChevronLeft size={12} /></button>
              <button aria-label="Mover para a direita" onClick={() => move(i, 1)}><ChevronRight size={12} /></button>
              <button aria-label="Remover campo" onClick={() => set({ tokens: t.tokens.filter((x) => x.id !== tok.id) })}><X size={12} /></button>
            </span>
          </span>
        ))}
        <select className="select" style={{ width: 'auto', height: 28, fontSize: 12 }} value="" aria-label="Adicionar campo"
          onChange={(e) => e.target.value && set({ tokens: [...t.tokens, { id: uid('t'), field: e.target.value as NamingField, abbreviate: true, text: '' }] })}>
          <option value="">+ Campo</option>
          {fields.map((f) => <option key={f} value={f}>{FIELD_LABELS[f]}</option>)}
        </select>
      </div>
      {!compact && <div className="row small">
        <label className="row" style={{ gap: 6 }}>Separador
          <select className="select" style={{ width: 70, height: 28 }} value={t.separator} onChange={(e) => set({ separator: e.target.value })}>
            {['_', '|', '-', '.', '/'].map((s) => <option key={s} value={s}>{s}</option>)}
          </select></label>
        <label className="row" style={{ gap: 6 }}>Espaços →
          <select className="select" style={{ width: 70, height: 28 }} value={t.spaceReplacement} onChange={(e) => set({ spaceReplacement: e.target.value })}>
            {['-', '', '.', '+'].map((s) => <option key={s} value={s}>{s === '' ? '(nada)' : s}</option>)}
          </select></label>
        <div className="seg">{(['upper', 'lower', 'asis'] as const).map((c) => <button key={c} className={t.casing === c ? 'on' : ''} style={{ height: 28 }} onClick={() => set({ casing: c })}>{c === 'upper' ? 'MAIÚSC.' : c === 'lower' ? 'minúsc.' : 'Original'}</button>)}</div>
        <label className="row" style={{ gap: 6 }}>Máx.
          <input type="number" className="input" style={{ width: 70, height: 28 }} value={t.maxLength} onChange={(e) => set({ maxLength: Number(e.target.value) || 255 })} /></label>
      </div>}
    </div>
  );
}

