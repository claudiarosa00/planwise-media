import { useRef, useState } from 'react';
import { Check, Download, FileText, Send, Trash2, Upload } from 'lucide-react';
import { useStore } from '../store/store';
import { deleteFile, getFile, putFile } from '../store/files';
import { BRIEF_REQUIRED, briefMissing } from '../domain/lifecycle';
import { uid } from '../domain/sampleData';
import { Field } from '../ui/common';
import { eur } from '../ui/format';
import type { BriefFile, Campaign, CampaignBrief, CampaignDebrief } from '../domain/types';

const todayIso = () => new Date().toISOString().slice(0, 10);
const MAX = 25 * 1024 * 1024;
const ACCEPT = '.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.key,.txt,.png,.jpg,.jpeg,.zip';
const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * Fases 1 e 2 da campanha: o briefing do cliente (os documentos recebidos e os campos que
 * qualquer brief tem de responder) e o debrief da agência, enviado e aprovado pelo cliente.
 */
export default function BriefDebrief({ campaign }: { campaign: Campaign }) {
  const update = useStore((s) => s.updateCampaign);
  const notify = useStore((s) => s.notify);
  const me = useStore((s) => s.currentUserId);
  const users = useStore((s) => s.users);
  const contacts = useStore((s) => s.clients.find((c) => c.id === campaign.clientId)?.contacts ?? []);
  const b = campaign.brief ?? {};
  const d = campaign.debrief ?? {};
  const ub = (p: Partial<CampaignBrief>) => update(campaign.id, { brief: { ...(useStore.getState().campaigns.find((c) => c.id === campaign.id)?.brief ?? {}), ...p } });
  const ud = (p: Partial<CampaignDebrief>) => update(campaign.id, { debrief: { ...d, ...p, by: d.by ?? me } });
  const missing = briefMissing(b);
  const done = BRIEF_REQUIRED.length - missing.length;
  const fileRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);

  const upload = async (list: FileList | File[]) => {
    const files = [...list];
    const big = files.filter((f) => f.size > MAX);
    setBusy(true);
    const added: BriefFile[] = [];
    for (const f of files.filter((x) => x.size <= MAX)) {
      const id = uid('brf');
      if (await putFile(id, f)) added.push({ id, name: f.name, size: f.size, type: f.type, at: new Date().toISOString(), by: me });
    }
    setBusy(false);
    if (added.length) ub({ files: [...(b.files ?? []), ...added], receivedAt: b.receivedAt ?? todayIso() });
    notify(big.length ? `${big.length} ficheiro(s) acima de 25 MB não foram carregados` : `${added.length} ${added.length === 1 ? 'documento carregado' : 'documentos carregados'}`);
  };
  const open = async (f: BriefFile) => {
    const blob = await getFile(f.id);
    if (!blob) { notify('O ficheiro não está neste computador (foi carregado noutro browser)'); return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const remove = (f: BriefFile) => { void deleteFile(f.id); ub({ files: (b.files ?? []).filter((x) => x.id !== f.id) }); };
  const applyToCampaign = () => {
    const p: Partial<Campaign> = {};
    if (b.budget) p.budget = b.budget;
    if (b.periodStart) p.start = b.periodStart;
    if (b.periodEnd) p.end = b.periodEnd;
    update(campaign.id, p);
    notify('Budget e datas do brief aplicados à campanha');
  };
  const t = (k: keyof CampaignBrief, label: string, ph: string, rows = 2, full = false, req = false) => (
    <Field label={label + (req ? ' *' : '')} className={full ? 'full' : undefined}>
      <textarea className="input" rows={rows} value={(b[k] as string | undefined) ?? ''} placeholder={ph} onChange={(e) => ub({ [k]: e.target.value || undefined })} />
    </Field>
  );

  return (
    <div className="stack" style={{ gap: 16, marginBottom: 16 }}>
      <section className="card">
        <div className="card-h">
          <h2>1 · Briefing do cliente</h2>
          <span className={'pill ' + (missing.length ? 'warn' : 'good')} style={{ marginLeft: 8 }} title={missing.length ? `Falta: ${missing.join(', ')}` : 'Brief completo'}>{missing.length ? `${done} de ${BRIEF_REQUIRED.length} campos obrigatórios` : <><Check size={11} /> completo</>}</span>
          {(b.budget || b.periodStart) && <button className="btn sm" style={{ marginLeft: 'auto' }} onClick={applyToCampaign} title="Copia o budget e o período do brief para os dados da campanha">Aplicar budget e datas à campanha</button>}
        </div>
        <div className="card-b stack" style={{ gap: 14 }}>
          <div className={'brief-drop' + (drag ? ' over' : '')} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) void upload(e.dataTransfer.files); }}>
            <Upload size={18} />
            <div><b>Documentos do brief</b><div className="small muted">Arraste para aqui ou escolha os ficheiros (PDF, Word, PowerPoint, Excel, imagens; até 25 MB cada)</div></div>
            <button className="btn sm" disabled={busy} onClick={() => fileRef.current?.click()}>{busy ? 'A carregar…' : 'Escolher ficheiros'}</button>
            <input ref={fileRef} type="file" multiple accept={ACCEPT} hidden onChange={(e) => { if (e.target.files?.length) void upload(e.target.files); e.target.value = ''; }} />
          </div>
          {!!b.files?.length && (
            <ul className="brief-files">
              {b.files.map((f) => (
                <li key={f.id}>
                  <FileText size={15} />
                  <button className="link" onClick={() => open(f)} title="Descarregar">{f.name}</button>
                  <span className="small muted">{size(f.size)} · {f.at.slice(0, 10).split('-').reverse().join('/')}{f.by ? ` · ${users.find((u) => u.id === f.by)?.name ?? ''}` : ''}</span>
                  <button className="btn icon ghost" aria-label={`Descarregar ${f.name}`} onClick={() => open(f)}><Download size={14} /></button>
                  <button className="btn icon ghost" aria-label={`Remover ${f.name}`} onClick={() => remove(f)}><Trash2 size={14} /></button>
                </li>
              ))}
            </ul>
          )}
          <div className="form-grid three">
            <Field label="Recebido a *"><input className="input" type="date" value={b.receivedAt ?? ''} onChange={(e) => ub({ receivedAt: e.target.value || undefined })} /></Field>
            <Field label="Enviado por">
              <input className="input" list={`contacts-${campaign.id}`} value={b.from ?? ''} placeholder="Contacto do cliente" onChange={(e) => ub({ from: e.target.value || undefined })} />
              <datalist id={`contacts-${campaign.id}`}>{contacts.map((c) => <option key={c.id} value={c.name}>{c.role}</option>)}</datalist>
            </Field>
            <Field label="Aprovador do lado do cliente"><input className="input" list={`contacts-${campaign.id}`} value={b.approver ?? ''} placeholder="Quem aprova o plano" onChange={(e) => ub({ approver: e.target.value || undefined })} /></Field>
            {t('text', 'Contexto e desafio de negócio', 'Situação da marca, lançamento, problema a resolver…', 3, true)}
            {t('objectives', 'Objetivos de comunicação', 'Ex.: notoriedade do lançamento; leads para test drive', 2, false, true)}
            {t('target', 'Público-alvo', 'Ex.: adultos 25-54, classe ABC1, interessados em tecnologia', 2, false, true)}
            {t('kpis', 'KPIs', 'Ex.: cobertura 1+ 70%; CPL < 25 €; 5 000 leads', 2, false, true)}
            {t('message', 'Mensagem / proposta', 'O que queremos que o público retenha', 2)}
            {t('geography', 'Mercados e geografia', 'Ex.: nacional; Lisboa e Porto', 2)}
            {t('competitors', 'Concorrência', 'Marcas e o que estão a fazer em media', 2)}
            <Field label="Início pretendido *"><input className="input" type="date" value={b.periodStart ?? ''} onChange={(e) => ub({ periodStart: e.target.value || undefined })} /></Field>
            <Field label="Fim pretendido *"><input className="input" type="date" value={b.periodEnd ?? ''} min={b.periodStart} onChange={(e) => ub({ periodEnd: e.target.value || undefined })} /></Field>
            <Field label="Budget indicado (€) *" hint={b.budget ? eur(b.budget) : undefined}><input className="input num" type="number" min={0} step={1000} value={b.budget ?? ''} onChange={(e) => ub({ budget: e.target.value === '' ? undefined : Number(e.target.value) })} /></Field>
            {t('mediaIn', 'Meios obrigatórios ou preferidos', 'Ex.: TV na semana de lançamento; social', 2)}
            {t('mediaOut', 'Meios excluídos', 'Ex.: sem exterior', 2)}
            {t('mandatories', 'Obrigatórios e restrições', 'Ex.: prime-time na 1.ª semana; brand safety', 2)}
            {t('assets', 'Materiais disponíveis', 'Ex.: spot 30" e 15", key visual, cutdowns 6"', 2)}
            <Field label="Entrega do plano *"><input className="input" type="date" value={b.deadline ?? ''} onChange={(e) => ub({ deadline: e.target.value || undefined })} /></Field>
          </div>
          {missing.length > 0 && <div className="small muted">* obrigatório. Falta: {missing.join(', ')}.</div>}
        </div>
      </section>

      <section className="card">
        <div className="card-h"><h2>2 · Debrief</h2>
          <span className="row" style={{ marginLeft: 'auto', gap: 6 }}>
            {d.approvedAt ? <span className="pill good"><Check size={11} /> aprovado a {d.approvedAt.split('-').reverse().join('/')}</span> : <>
              {d.sentAt ? <span className="pill warn">enviado a {d.sentAt.split('-').reverse().join('/')}</span> : <button className="btn sm" disabled={!d.text?.trim()} title={d.text?.trim() ? undefined : 'Escreva o debrief primeiro'} onClick={() => ud({ sentAt: todayIso() })}><Send size={12} />Marcar como enviado</button>}
              <button className="btn sm primary" disabled={!d.sentAt} title={d.sentAt ? undefined : 'Envie o debrief ao cliente primeiro'} onClick={() => ud({ approvedAt: todayIso() })}><Check size={12} />Aprovado pelo cliente</button>
            </>}
          </span>
        </div>
        <div className="card-b form-grid three">
          <Field label="Resposta da agência" className="full"><textarea className="input" rows={5} value={d.text ?? ''} placeholder="O que percebemos do briefing, a abordagem proposta (meios, fases, audiências), os KPIs que vamos medir e o que precisamos do cliente." onChange={(e) => ud({ text: e.target.value || undefined })} /></Field>
          <Field label="Enviado a"><input className="input" type="date" value={d.sentAt ?? ''} onChange={(e) => ud({ sentAt: e.target.value || undefined })} /></Field>
          <Field label="Aprovado a"><input className="input" type="date" value={d.approvedAt ?? ''} min={d.sentAt} onChange={(e) => ud({ approvedAt: e.target.value || undefined })} /></Field>
          {d.by && <div className="small muted" style={{ alignSelf: 'end' }}>Debrief de {users.find((u) => u.id === d.by)?.name ?? '—'}</div>}
        </div>
      </section>
    </div>
  );
}
