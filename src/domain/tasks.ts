import type { Campaign, Client, PlanLine, Task, TaskPriority, TaskStatus, TaskType, User } from './types';

/** Campaign management: statuses, task workflow templates and helpers. */

export const STATUSES: TaskStatus[] = ['A fazer', 'Em curso', 'Em revisão', 'Concluído'];
export const PRIORITIES: TaskPriority[] = ['Baixa', 'Média', 'Alta', 'Urgente'];
export const TYPES: TaskType[] = ['Briefing', 'Planeamento', 'Aprovação', 'Negociação', 'Criatividades', 'Implementação', 'Otimização', 'Reporting', 'Faturação', 'Outro'];

export const PRIORITY_CLS: Record<TaskPriority, string> = { Baixa: '', Média: 'brand', Alta: 'warn', Urgente: 'bad' };
export const STATUS_COLOR: Record<TaskStatus, string> = { 'A fazer': 'var(--ink-3)', 'Em curso': 'var(--accent)', 'Em revisão': 'var(--warn)', Concluído: 'var(--good)' };

const DAY = 86400000;
const addDays = (iso: string, n: number) => new Date(Date.parse(iso + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);

export const isOverdue = (t: Task, today: string) => !!t.due && t.status !== 'Concluído' && t.due < today;
export const isDueSoon = (t: Task, today: string) => !!t.due && t.status !== 'Concluído' && t.due >= today && t.due <= addDays(today, 7);

/** Next Jira-like key for a client (CODE-n). */
export function nextKey(client: Client, tasks: Task[]) {
  const n = tasks.filter((t) => t.clientId === client.id).reduce((m, t) => Math.max(m, Number(t.key.split('-')[1]) || 0), 0);
  return `${client.code}-${n + 1}`;
}

/** Who usually does each kind of task, by role. */
function pick(users: User[], type: TaskType, media?: string) {
  const byRole = (r: string) => users.find((u) => u.role === r);
  const planner = media ? users.find((u) => u.role === 'Media planner' && u.media.includes(media)) : undefined;
  switch (type) {
    case 'Briefing': case 'Aprovação': return byRole('Account');
    case 'Negociação': return byRole('Value') ?? byRole('Negociação');
    case 'Faturação': return byRole('Financeiro');
    case 'Reporting': return byRole('Research') ?? planner ?? byRole('Media planner');
    default: return planner ?? byRole('Media planner');
  }
}

/**
 * Standard workflow of a campaign, with due dates relative to its start date: from the brief
 * to the final report and invoicing. Media-specific tasks appear only for the media in the plan.
 */
export function campaignWorkflow(c: Campaign, lines: PlanLine[], users: User[]): Omit<Task, 'id' | 'key' | 'createdBy' | 'createdAt' | 'updatedAt' | 'order'>[] {
  const media = [...new Set(lines.filter((l) => l.campaignId === c.id).map((l) => l.media))];
  const has = (m: string) => media.includes(m);
  const T = (title: string, type: TaskType, startOff: number, dueOff: number, opts: { media?: string; priority?: TaskPriority; checklist?: string[]; description?: string; from?: 'start' | 'end' } = {}) => {
    const base = opts.from === 'end' ? c.end : c.start;
    return {
      clientId: c.clientId, campaignId: c.id, title, type, media: opts.media, priority: opts.priority ?? 'Média', status: 'A fazer' as TaskStatus,
      description: opts.description, start: addDays(base, startOff), due: addDays(base, dueOff), assigneeId: pick(users, type, opts.media)?.id,
      checklist: (opts.checklist ?? []).map((text, i) => ({ id: `ck${i}`, text, done: false })), comments: [],
    };
  };
  const out = [
    T('Receber e validar o briefing', 'Briefing', -45, -40, { priority: 'Alta', checklist: ['Objetivos e KPIs', 'Público-alvo', 'Budget e período', 'Materiais disponíveis'] }),
    T('Construir o plano de meios', 'Planeamento', -40, -30, { priority: 'Alta', checklist: ['Dados gerais', 'Inserções por meio', 'Racional do plano', 'Namings sem erros'] }),
    T('Apresentar e aprovar o plano com o cliente', 'Aprovação', -30, -24, { priority: 'Alta', checklist: ['Exportar apresentação (PowerPoint)', 'Enviar Excel do plano', 'Registar aprovação'] }),
  ];
  if (has('TV')) out.push(T('Negociar e reservar espaço de TV', 'Negociação', -24, -14, { media: 'TV', priority: 'Alta', checklist: ['Confirmar acordo do canal', 'Plano de breaks', 'Reserva confirmada'] }));
  if (has('Rádio')) out.push(T('Reservar espaço de rádio', 'Negociação', -24, -14, { media: 'Rádio', checklist: ['Confirmar acordo da estação', 'Plano de breaks', 'Reserva confirmada'] }));
  if (has('Imprensa') || has('Exterior') || has('Cinema')) out.push(T('Reservar imprensa, exterior e cinema', 'Negociação', -24, -12, { media: has('Exterior') ? 'Exterior' : has('Imprensa') ? 'Imprensa' : 'Cinema', checklist: ['Ordens enviadas', 'Datas de entrega de materiais'] }));
  out.push(T('Receber e validar criatividades', 'Criatividades', -14, -5, { priority: 'Alta', checklist: ['Especificações por formato', 'Spots com duração certa', 'Aprovação do cliente'] }));
  if (has('Digital')) out.push(T('Implementar campanhas digitais (namings e UTMs)', 'Implementação', -5, -1, { media: 'Digital', priority: 'Alta', checklist: ['Campaigns, ad groups e ads com os namings', 'UTMs nos URLs', 'Pixels e conversões a funcionar'] }));
  out.push(T('Arranque da campanha', 'Implementação', 0, 0, { priority: 'Urgente', checklist: ['Confirmar que todos os meios estão no ar'] }));
  if (has('Digital')) out.push(T('Otimização semanal do digital', 'Otimização', 3, 21, { media: 'Digital', checklist: ['Rever CPM, CTR e CPL', 'Realocar budget entre plataformas'] }));
  out.push(T('Atualizar valores reais e reporting intermédio', 'Reporting', 7, 14, { checklist: ['Valores reais no Reporting', 'Exportar reporting (PowerPoint)'] }));
  out.push(T('Reporting final ao cliente', 'Reporting', 3, 10, { from: 'end', priority: 'Alta', checklist: ['Valores reais finais', 'Exportar reporting Excel e PowerPoint', 'Reunião de resultados'] }));
  out.push(T('Faturar campanha', 'Faturação', 1, 15, { from: 'end', checklist: ['Confirmar itens na Faturação', 'Emitir faturas', 'Conciliar com fornecedores'] }));
  return out;
}

/** Demo tasks: the workflow of every example campaign, with progress up to `today`. */
export function seedTasks(clients: Client[], campaigns: Campaign[], lines: PlanLine[], users: User[], today: string): Task[] {
  const out: Task[] = [];
  for (const cl of clients) {
    let n = 0;
    for (const c of campaigns.filter((x) => x.clientId === cl.id).sort((a, b) => a.start.localeCompare(b.start))) {
      campaignWorkflow(c, lines, users).forEach((t, i) => {
        n++;
        // a couple of past-due tasks stay open so the demo shows overdue work
        const status: TaskStatus = t.due! < today ? (i % 6 === 5 ? 'Em revisão' : 'Concluído') : t.start! <= today ? (i % 3 === 0 ? 'Em revisão' : 'Em curso') : 'A fazer';
        out.push({
          ...t, id: `tsk_${c.id}_${i}`, key: `${cl.code}-${n}`, status, order: i,
          checklist: t.checklist.map((x, j) => ({ ...x, done: status === 'Concluído' || (status !== 'A fazer' && j === 0) })),
          comments: status === 'Concluído' && i === 2 ? [{ id: 'c1', by: users.find((u) => u.role === 'Account')?.id ?? users[0].id, at: t.due + 'T16:00:00Z', text: 'Plano aprovado pelo cliente por email.' }] : [],
          createdBy: users[0].id, createdAt: t.start + 'T09:00:00Z', updatedAt: (t.due! < today ? t.due : today) + 'T09:00:00Z',
        });
      });
    }
  }
  return out;
}
