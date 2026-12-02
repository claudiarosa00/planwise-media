import { Check, Send } from 'lucide-react';
import { useStore } from '../store/store';
import { Field } from '../ui/common';
import type { Campaign, CampaignBrief, CampaignDebrief } from '../domain/types';

const todayIso = () => new Date().toISOString().slice(0, 10);

/**
 * Fases 1 e 2 da campanha: o briefing recebido do cliente e o debrief da agência (o que
 * percebemos, a abordagem proposta e o que precisamos), enviado e aprovado pelo cliente.
 * Os dados da campanha (marca, datas, budget, objetivo, audiências) estão logo abaixo.
 */
export default function BriefDebrief({ campaign }: { campaign: Campaign }) {
  const update = useStore((s) => s.updateCampaign);
  const me = useStore((s) => s.currentUserId);
  const users = useStore((s) => s.users);
  const contacts = useStore((s) => s.clients.find((c) => c.id === campaign.clientId)?.contacts ?? []);
  const b = campaign.brief ?? {};
  const d = campaign.debrief ?? {};
  const ub = (p: Partial<CampaignBrief>) => update(campaign.id, { brief: { ...b, ...p } });
  const ud = (p: Partial<CampaignDebrief>) => update(campaign.id, { debrief: { ...d, ...p, by: d.by ?? me } });
  return (
    <div className="grid" style={{ marginBottom: 16 }}>
      <section className="card span-6">
        <div className="card-h"><h2>1 · Briefing do cliente</h2>{b.receivedAt ? <span className="pill good" style={{ marginLeft: 'auto' }}><Check size={11} /> recebido a {b.receivedAt.split('-').reverse().join('/')}</span> : <button className="btn sm" style={{ marginLeft: 'auto' }} onClick={() => ub({ receivedAt: todayIso() })}>Briefing recebido hoje</button>}</div>
        <div className="card-b form-grid">
          <Field label="Recebido a"><input className="input" type="date" value={b.receivedAt ?? ''} onChange={(e) => ub({ receivedAt: e.target.value || undefined })} /></Field>
          <Field label="Enviado por">
            <input className="input" list={`contacts-${campaign.id}`} value={b.from ?? ''} placeholder="Contacto do cliente" onChange={(e) => ub({ from: e.target.value || undefined })} />
            <datalist id={`contacts-${campaign.id}`}>{contacts.map((c) => <option key={c.id} value={c.name}>{c.role}</option>)}</datalist>
          </Field>
          <Field label="O que o cliente pede" className="full"><textarea className="input" rows={4} value={b.text ?? ''} placeholder="Contexto, objetivo de negócio, mensagem, público, período, budget indicado…" onChange={(e) => ub({ text: e.target.value || undefined })} /></Field>
          <Field label="KPIs pedidos"><input className="input" value={b.kpis ?? ''} placeholder="Ex.: cobertura 1+ 70% A25-54; CPL < 25 €" onChange={(e) => ub({ kpis: e.target.value || undefined })} /></Field>
          <Field label="Obrigatórios"><input className="input" value={b.mandatories ?? ''} placeholder="Ex.: estar em prime-time na semana de lançamento" onChange={(e) => ub({ mandatories: e.target.value || undefined })} /></Field>
        </div>
      </section>
      <section className="card span-6">
        <div className="card-h"><h2>2 · Debrief</h2>
          <span className="row" style={{ marginLeft: 'auto', gap: 6 }}>
            {d.approvedAt ? <span className="pill good"><Check size={11} /> aprovado a {d.approvedAt.split('-').reverse().join('/')}</span> : <>
              {d.sentAt ? <span className="pill warn">enviado a {d.sentAt.split('-').reverse().join('/')}</span> : <button className="btn sm" disabled={!d.text?.trim()} title={d.text?.trim() ? undefined : 'Escreva o debrief primeiro'} onClick={() => ud({ sentAt: todayIso() })}><Send size={12} />Marcar como enviado</button>}
              <button className="btn sm primary" disabled={!d.sentAt} title={d.sentAt ? undefined : 'Envie o debrief ao cliente primeiro'} onClick={() => ud({ approvedAt: todayIso() })}><Check size={12} />Aprovado pelo cliente</button>
            </>}
          </span>
        </div>
        <div className="card-b form-grid">
          <Field label="Resposta da agência" className="full"><textarea className="input" rows={6} value={d.text ?? ''} placeholder="O que percebemos do briefing, a abordagem proposta (meios, fases, audiências), os KPIs que vamos medir e o que precisamos do cliente." onChange={(e) => ud({ text: e.target.value || undefined })} /></Field>
          <Field label="Enviado a"><input className="input" type="date" value={d.sentAt ?? ''} onChange={(e) => ud({ sentAt: e.target.value || undefined })} /></Field>
          <Field label="Aprovado a"><input className="input" type="date" value={d.approvedAt ?? ''} min={d.sentAt} onChange={(e) => ud({ approvedAt: e.target.value || undefined })} /></Field>
          {d.by && <div className="small muted full">Debrief de {users.find((u) => u.id === d.by)?.name ?? '—'}</div>}
        </div>
      </section>
    </div>
  );
}
