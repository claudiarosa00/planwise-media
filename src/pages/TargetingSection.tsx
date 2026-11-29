import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useStore } from '../store/store';
import { AGE_FROM, AGE_TO, AUDIENCE_TYPES, CLASSES, defaultTargeting, GENDERS, GEOS, targetingSegments } from '../domain/segmentation';
import { Field, TagInput } from '../ui/common';
import AudienceBuilder from './AudienceBuilder';
import type { AudienceType, PlanLine, Targeting } from '../domain/types';

/** Structured segmentation of a digital insertion; its ad groups are derived from it. */
export default function TargetingSection({ line, onChange }: { line: PlanLine; onChange: (patch: Partial<PlanLine>) => void }) {
  const clientId = useStore((s) => s.campaigns.find((c) => c.id === line.campaignId)?.clientId ?? '');
  const allAud = useStore((s) => s.audiences);
  const audiences = allAud.filter((a) => a.clientId === clientId);
  const [builder, setBuilder] = useState(false);
  const t: Targeting = line.targeting ?? defaultTargeting(line);
  const set = (p: Partial<Targeting>) => {
    const next = { ...t, ...p };
    onChange({ targeting: next, audienceType: next.audienceType, segments: targetingSegments(next, allAud) });
  };
  const usesAudiences = t.audienceType !== 'Broad';
  // audiences of the chosen type, plus any already selected (so nothing selected is ever hidden)
  const options = audiences.filter((a) => a.type === t.audienceType || t.audienceIds.includes(a.id));

  return (
    <section className="fsec sec-seg">
      <div className="section-t">Segmentação e audiências</div>
      <div className="form-grid">
        <Field label="Idade">
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <select className="select" aria-label="Idade mínima" value={t.ageMin} onChange={(e) => set({ ageMin: Number(e.target.value) })}>{AGE_FROM.map((a) => <option key={a} value={a}>{a}</option>)}</select>
            <span className="muted">a</span>
            <select className="select" aria-label="Idade máxima" value={t.ageMax} onChange={(e) => set({ ageMax: Number(e.target.value) })}>{AGE_TO.filter((a) => a > t.ageMin).map((a) => <option key={a} value={a}>{a >= 99 ? '65+' : a}</option>)}</select>
          </div>
        </Field>
        <Field label="Género">
          <div className="seg" style={{ alignSelf: 'start' }}>{GENDERS.map((g) => <button type="button" key={g} className={t.gender === g ? 'on' : ''} onClick={() => set({ gender: g })}>{g}</button>)}</div>
        </Field>
        <Field label="Classe social" hint="vazio = todas">
          <div className="seg" style={{ alignSelf: 'start' }}>{CLASSES.map((c) => (
            <button type="button" key={c} className={t.classes.includes(c) ? 'on' : ''} onClick={() => set({ classes: t.classes.includes(c) ? t.classes.filter((x) => x !== c) : CLASSES.filter((x) => x === c || t.classes.includes(x)) })}>{c}</button>
          ))}</div>
        </Field>
        <Field label="Geografia"><TagInput value={t.geo} onChange={(geo) => set({ geo })} suggestions={GEOS} placeholder="Escolher região…" /></Field>
        <Field label="Tipo de audiência" className="span2">
          <select className="select" value={t.audienceType} onChange={(e) => set({ audienceType: e.target.value as AudienceType, audienceIds: [] })}>
            {AUDIENCE_TYPES.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </Field>
        {usesAudiences && (
          <Field label={`Audiências do cliente · ${t.audienceType}`} hint="1 ad group por audiência" className="span2">
            <div className="aud-pick">
              {options.length === 0 && <span className="small muted">Este cliente ainda não tem audiências deste tipo.</span>}
              {options.map((a) => (
                <label key={a.id} className={'aud-opt' + (t.audienceIds.includes(a.id) ? ' on' : '')}>
                  <input type="checkbox" checked={t.audienceIds.includes(a.id)} onChange={() => set({ audienceIds: t.audienceIds.includes(a.id) ? t.audienceIds.filter((x) => x !== a.id) : [...t.audienceIds, a.id] })} />
                  <span className="mono">{a.name}</span>
                </label>
              ))}
              <button type="button" className="btn sm" onClick={() => setBuilder(true)}><Plus size={13} />Criar audiência</button>
            </div>
          </Field>
        )}
        <Field label="Ad groups gerados" hint="pode ajustar à mão" className="full">
          <TagInput value={line.segments} onChange={(segments) => onChange({ segments })} placeholder="Ad groups" />
        </Field>
        <Field label="Versões por criatividade"><input type="number" min={1} max={10} className="input" value={line.versions} onChange={(e) => onChange({ versions: Math.max(1, Math.min(10, Number(e.target.value) || 1)) })} /></Field>
        <Field label="Criatividades" hint="1 ad por criatividade × versão × tema" className="span3"><TagInput value={line.creatives} onChange={(creatives) => onChange({ creatives })} placeholder="Ex.: Hero15s" /></Field>
      </div>
      {builder && <AudienceBuilder clientId={clientId} initialType={t.audienceType} onClose={() => setBuilder(false)} onCreated={(id) => set({ audienceIds: [...t.audienceIds, id] })} />}
    </section>
  );
}
