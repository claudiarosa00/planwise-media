import type { BillingRecord, Campaign, CampaignBrief, Client, PlanLine } from './types';
import type { MaterialRequest } from './specs';
import type { InsertionOrder } from './orders';
import { orderOfLine } from './orders';
import { billingItems, today } from './billing';
import { trafficOf } from './teams';

/**
 * The life of a campaign, in the order the agency works it:
 * Briefing › Debrief › Plano › Pedido de materiais › Enviar OPs › Implementação › Acompanhamento/Reporting › Faturação.
 * Each stage's state comes from what is already recorded in the platform.
 */
export type StageId = 'briefing' | 'debrief' | 'plan' | 'materials' | 'orders' | 'implementation' | 'reporting' | 'billing';
export type StageState = 'done' | 'doing' | 'todo';
export interface Stage { id: StageId; label: string; state: StageState; detail: string }

export const STAGE_LABEL: Record<StageId, string> = {
  briefing: 'Briefing', debrief: 'Debrief', plan: 'Plano', materials: 'Pedido de materiais', orders: 'Enviar OPs',
  implementation: 'Implementação', reporting: 'Acompanhamento', billing: 'Faturação',
};

/** What every brief must have before planning starts. */
export const BRIEF_REQUIRED: { label: string; ok: (b: CampaignBrief) => boolean }[] = [
  { label: 'data de receção', ok: (b) => !!b.receivedAt },
  { label: 'documento ou contexto', ok: (b) => !!b.files?.length || !!b.text?.trim() },
  { label: 'objetivos', ok: (b) => !!b.objectives?.trim() },
  { label: 'público-alvo', ok: (b) => !!b.target?.trim() },
  { label: 'KPIs', ok: (b) => !!b.kpis?.trim() },
  { label: 'budget', ok: (b) => (b.budget ?? 0) > 0 },
  { label: 'período', ok: (b) => !!b.periodStart && !!b.periodEnd },
  { label: 'data de entrega do plano', ok: (b) => !!b.deadline },
];
export const briefMissing = (b: CampaignBrief = {}) => BRIEF_REQUIRED.filter((r) => !r.ok(b)).map((r) => r.label);

interface Ctx { client?: Client; lines: PlanLine[]; pms: MaterialRequest[]; orders: InsertionOrder[]; billing: Record<string, BillingRecord>; day?: string }

const approved = (c: Campaign) => c.status === 'Aprovada' || c.status === 'Em curso' || c.status === 'Terminada';

export function campaignStages(c: Campaign, x: Ctx): Stage[] {
  const day = x.day ?? today();
  const lines = x.lines.filter((l) => l.campaignId === c.id);
  const st = (done: boolean, doing: boolean): StageState => (done ? 'done' : doing ? 'doing' : 'todo');
  // campaigns created before the briefing/debrief steps existed count them as done once the plan is in approval
  const legacy = !c.brief && !c.debrief && c.status !== 'Rascunho';

  const missingBrief = briefMissing(c.brief);
  const briefDone = legacy || (!!c.brief && missingBrief.length === 0);
  const debriefDone = !!c.debrief?.approvedAt || (legacy && approved(c));
  const planDone = lines.length > 0 && approved(c);

  const pms = x.pms.filter((p) => p.campaignId === c.id);
  const received = pms.some((p) => p.status === 'Materiais recebidos' || p.status === 'Fechado') || !!c.traffic?.materialsReceived;

  const covered = lines.map((l) => orderOfLine(x.orders, l.id));
  const sent = covered.filter((o) => o && (o.status === 'Enviada' || o.status === 'Confirmada')).length;
  const confirmed = covered.filter((o) => o?.status === 'Confirmada').length;
  const anyOrder = covered.some(Boolean);

  const digital = lines.some((l) => l.media === 'Digital');
  const traffic = trafficOf(c).status;
  const live = !digital || traffic === 'Live' || traffic === 'Terminada';
  const offline = lines.filter((l) => l.media !== 'Digital');
  const offlineOk = offline.every((l) => orderOfLine(x.orders, l.id)?.status === 'Confirmada');

  const withActual = lines.filter((l) => l.actual?.spend !== undefined).length;
  const started = c.start <= day;
  const ended = c.end < day;

  const items = x.client ? billingItems(x.client, [c], lines, x.billing).filter((i) => i.campaignId === c.id) : [];
  const billed = items.filter((i) => i.status !== 'Por faturar').length;

  return [
    { id: 'briefing', label: STAGE_LABEL.briefing, state: st(briefDone, !!c.brief), detail: briefDone ? (c.brief?.receivedAt ? `recebido a ${fmt(c.brief.receivedAt)}` : 'recebido') : c.brief ? `falta: ${missingBrief.slice(0, 2).join(', ')}${missingBrief.length > 2 ? '…' : ''}` : 'por registar' },
    { id: 'debrief', label: STAGE_LABEL.debrief, state: st(debriefDone, !!c.debrief?.sentAt || !!c.debrief?.text), detail: c.debrief?.approvedAt ? `aprovado a ${fmt(c.debrief.approvedAt)}` : c.debrief?.sentAt ? `enviado a ${fmt(c.debrief.sentAt)}` : debriefDone ? 'aprovado' : 'por fazer' },
    { id: 'plan', label: STAGE_LABEL.plan, state: st(planDone, lines.length > 0), detail: lines.length ? `${lines.length} inserções · ${c.status.toLowerCase()}` : 'sem inserções' },
    { id: 'materials', label: STAGE_LABEL.materials, state: st(received, pms.length > 0), detail: received ? 'materiais recebidos' : pms.length ? pms.map((p) => p.status.toLowerCase()).join(', ') : 'por pedir' },
    { id: 'orders', label: STAGE_LABEL.orders, state: st(lines.length > 0 && sent === lines.length, anyOrder), detail: lines.length ? `${sent} de ${lines.length} formatos com OP enviada` : '—' },
    { id: 'implementation', label: STAGE_LABEL.implementation, state: st(lines.length > 0 && live && offlineOk, traffic !== 'Em planeamento' || confirmed > 0), detail: [digital ? `digital: ${traffic.toLowerCase()}` : '', offline.length ? `offline: ${offline.filter((l) => orderOfLine(x.orders, l.id)?.status === 'Confirmada').length}/${offline.length} confirmados` : ''].filter(Boolean).join(' · ') || '—' },
    { id: 'reporting', label: STAGE_LABEL.reporting, state: st(ended && withActual === lines.length && lines.length > 0 && !!c.insights?.general, started || withActual > 0), detail: started ? `${withActual} de ${lines.length} inserções com valores reais` : `começa a ${fmt(c.start)}` },
    { id: 'billing', label: STAGE_LABEL.billing, state: st(items.length > 0 && billed === items.length && ended, billed > 0), detail: items.length ? `${billed} de ${items.length} itens faturados` : '—' },
  ];
}

/** The stage the campaign is in: the first one that is not done. */
export const currentStage = (stages: Stage[]) => stages.find((s) => s.state !== 'done') ?? stages[stages.length - 1];

function fmt(iso: string) { return iso.slice(0, 10).split('-').reverse().join('/'); }
