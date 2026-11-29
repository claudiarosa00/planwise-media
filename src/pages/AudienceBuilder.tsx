import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useStore } from '../store/store';
import { uid } from '../domain/sampleData';
import { AUDIENCE_TYPES, audienceName, audienceProblems, LAL_PCTS, SOURCES, WINDOWS } from '../domain/segmentation';
import type { Audience, AudienceType } from '../domain/types';
import { Field } from '../ui/common';

const HINTS: Record<AudienceType, string> = {
  Broad: 'Sem segmentação por audiência; apenas idade, género, geografia e classe.',
  Interesses: 'Interesses ou afinidades disponibilizados pela plataforma.',
  Contextual: 'Contexto do conteúdo: keywords, categorias ou placements.',
  Remarketing: 'Pessoas que já interagiram com a marca, dentro de uma janela de dias.',
  Lookalike: 'Pessoas semelhantes a uma audiência semente deste cliente.',
  'CRM / 1st party': 'Listas próprias do cliente (CRM, emails, telefones, app).',
  '3rd party data': 'Segmentos de fornecedores de dados externos.',
};

/** Standard audience builder: structured fields in, standard name out. */
export default function AudienceBuilder({ clientId, initialType = 'Remarketing', onClose, onCreated }: {
  clientId: string; initialType?: AudienceType; onClose: () => void; onCreated?: (id: string) => void;
}) {
  const all = useStore((s) => s.audiences);
  const upsert = useStore((s) => s.upsertAudience);
  const notify = useStore((s) => s.notify);
  const clientAud = all.filter((a) => a.clientId === clientId);
  const [type, setType] = useState<AudienceType>(initialType === 'Broad' ? 'Remarketing' : initialType);
  const [source, setSource] = useState('');
  const [detail, setDetail] = useState('');
  const [windowDays, setWindow] = useState<number | undefined>(30);
  const [pct, setPct] = useState<number | undefined>(3);
  const [seedId, setSeed] = useState<string | undefined>(undefined);
  useEffect(() => { setSource(SOURCES[type][0]?.label ?? ''); }, [type]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);

  const draft = { type, source, detail, windowDays: type === 'Remarketing' ? windowDays : undefined, lookalikePct: type === 'Lookalike' ? pct : undefined, seedId: type === 'Lookalike' ? seedId : undefined };
  const name = audienceName(draft, clientAud);
  const problems = audienceProblems(draft, clientAud, name);

  const save = () => {
    if (problems.length) return;
    const a: Audience = { ...draft, id: uid('aud'), clientId, name };
    upsert(a);
    notify(`Audiência ${name} criada`);
    onCreated?.(a.id);
    onClose();
  };

  return (
    <>
      <div className="scrim" onClick={onClose} style={{ zIndex: 90 }} />
      <div className="modal" role="dialog" aria-label="Criar audiência">
        <div className="drawer-h">
          <div><div className="small muted">Nova audiência do cliente · segue a regra de nomenclatura</div><h3>Criar audiência</h3></div>
          <button className="btn icon ghost" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="drawer-b">
          <div className="form-grid">
            <Field label="Tipo de audiência" className="full">
              <div className="seg" style={{ flexWrap: 'wrap' }}>
                {AUDIENCE_TYPES.filter((t) => t !== 'Broad').map((t) => <button type="button" key={t} className={type === t ? 'on' : ''} onClick={() => setType(t)}>{t}</button>)}
              </div>
              <span className="hint">{HINTS[type]}</span>
            </Field>
            {type === 'Lookalike' ? (
              <>
                <Field label="Audiência semente">
                  <select className="select" value={seedId ?? ''} onChange={(e) => setSeed(e.target.value || undefined)}>
                    <option value="">Escolher…</option>
                    {clientAud.filter((a) => a.type !== 'Lookalike' && a.type !== 'Broad').map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </Field>
                <Field label="Semelhança (%)">
                  <div className="seg">{LAL_PCTS.map((p) => <button type="button" key={p} className={pct === p ? 'on' : ''} onClick={() => setPct(p)}>{p}%</button>)}</div>
                </Field>
              </>
            ) : (
              <>
                <Field label="Fonte">
                  <select className="select" value={source} onChange={(e) => setSource(e.target.value)}>
                    {SOURCES[type].map((s) => <option key={s.code} value={s.label}>{s.label}</option>)}
                  </select>
                </Field>
                <Field label="Regra / descrição" hint="ex.: Visitantes página 5G">
                  <input className="input" value={detail} onChange={(e) => setDetail(e.target.value)} maxLength={40} autoFocus />
                </Field>
                {type === 'Remarketing' && (
                  <Field label="Janela de recência" className="full">
                    <div className="seg">{WINDOWS.map((w) => <button type="button" key={w} className={windowDays === w ? 'on' : ''} onClick={() => setWindow(w)}>{w} dias</button>)}</div>
                  </Field>
                )}
              </>
            )}
          </div>
          <div className="aud-preview">
            <span className="small muted">Nome gerado</span>
            <code className="mono">{name}</code>
            {problems.length > 0 && <span className="small" style={{ color: 'var(--warn)' }}>Falta: {problems.join(' · ')}</span>}
          </div>
        </div>
        <div className="drawer-f">
          <button className="btn" style={{ marginLeft: 'auto' }} onClick={onClose}>Cancelar</button>
          <button className="btn primary" disabled={problems.length > 0} onClick={save}>Criar audiência</button>
        </div>
      </div>
    </>
  );
}
