import type { Campaign, Client, PlanLine, POStatus, PurchaseOrder, Team, TrafficInfo, TrafficStatus, User } from './types';

/** Teams, spaces and what each team can do. */

export type Space = 'clients' | 'campaigns' | 'media' | 'adops' | 'value' | 'finance' | 'miner' | 'it' | 'csbuilder' | 'workflow' | 'programmatic';

export const SPACES: { id: Space; label: string; teams: Team[] }[] = [
  { id: 'clients', label: 'Clientes', teams: ['Media', 'AdOps', 'Value', 'Finance', 'IT', 'Direção'] },
  { id: 'campaigns', label: 'Campanhas', teams: ['Media', 'AdOps', 'Value', 'Finance', 'IT', 'Direção'] },
  { id: 'media', label: 'Media', teams: ['Media', 'Direção', 'IT'] },
  { id: 'adops', label: 'Programmatic & AdOps', teams: ['AdOps', 'Media', 'Direção', 'IT'] },
  { id: 'value', label: 'Value', teams: ['Value', 'Finance', 'Direção', 'IT'] },
  { id: 'finance', label: 'Finance', teams: ['Finance', 'Direção', 'IT'] },
  { id: 'miner', label: 'Miner', teams: ['Media', 'AdOps', 'Value', 'Finance', 'Direção', 'IT'] },
  { id: 'it', label: 'IT', teams: ['IT', 'Direção'] },
  { id: 'csbuilder', label: 'CSBuilder', teams: ['Media', 'AdOps', 'Value', 'Finance', 'Direção', 'IT'] },
  { id: 'programmatic', label: 'Programmatic', teams: ['AdOps', 'Media', 'Direção', 'IT'] },
  { id: 'workflow', label: 'Workflow', teams: ['Media', 'AdOps', 'Value', 'Finance', 'Direção', 'IT'] },
];

export function teamOf(u?: User): Team {
  if (!u) return 'Media';
  if (u.access === 'admin' || u.role === 'Equipa IT') return 'IT';
  switch (u.role) {
    case 'Financeiro': return 'Finance';
    case 'Value': case 'Negociação': return 'Value';
    case 'Programmatic & AdOps': return 'AdOps';
    case 'Direção': return 'Direção';
    default: return 'Media';
  }
}

export const spacesFor = (u?: User) => SPACES.filter((s) => s.teams.includes(teamOf(u)));

// ---------- tools ----------

/**
 * Planwise is a set of tools in one program. The home menu opens each tool; the Clientes tool
 * holds the client view and the team spaces (Media, IT); Workflow holds the tasks and the Programmatic & AdOps trafficking.
 */
export type Tool = 'clients' | 'campaigns' | 'workflow' | 'value' | 'finance' | 'miner' | 'csbuilder';
export const TOOLS: { id: Tool; label: string; space: Space; desc: string }[] = [
  { id: 'clients', label: 'Clientes', space: 'clients', desc: 'A informação de cada cliente: visão geral, ficha de cliente com fees e contactos, faturação e negociações.' },
  { id: 'campaigns', label: 'Campanhas', space: 'campaigns', desc: 'Campanhas de cada cliente: dashboard, briefing, plano, namings, OPs, exportações e reporting.' },
  { id: 'workflow', label: 'Workflow', space: 'workflow', desc: 'Tarefas de todos os clientes e as áreas das equipas: Media, Programmatic e AdOps.' },
  { id: 'value', label: 'Value', space: 'value', desc: 'Valor gerado pela negociação, todas as negociações e compromissos com os meios e volume por fornecedor.' },
  { id: 'finance', label: 'Finance', space: 'finance', desc: 'Faturação de todos os clientes, pedidos de compra e centros de custo, e o resumo financeiro por cliente.' },
  { id: 'miner', label: 'Miner', space: 'miner', desc: 'Todos os investimentos da agência numa tabela: agrupar, filtrar e exportar.' },
  { id: 'csbuilder', label: 'CSBuilder', space: 'csbuilder', desc: 'Pedidos de materiais para as agências criativas, com ou sem plano, e a biblioteca de especificações técnicas.' },
];
export const CLIENT_SPACES: Space[] = ['clients', 'it'];
export const CAMPAIGN_SPACES: Space[] = ['campaigns'];
export const toolOf = (s: Space): Tool => (s === 'campaigns' ? 'campaigns' : s === 'workflow' || s === 'adops' || s === 'media' || s === 'programmatic' ? 'workflow' : s === 'value' ? 'value' : s === 'finance' ? 'finance' : s === 'miner' ? 'miner' : s === 'csbuilder' ? 'csbuilder' : 'clients');
export const toolsFor = (u?: User) => TOOLS.filter((t) => spacesFor(u).some((s) => s.id === t.space));
export const canSeeBilling = (u?: User) => ['Finance', 'Direção', 'IT'].includes(teamOf(u));
/** Media teams create purchase orders for their clients; finance and management too. */
export const canCreatePO = (u?: User) => ['Media', 'Finance', 'Direção', 'IT'].includes(teamOf(u));
export const canTraffic = (u?: User) => ['AdOps', 'Direção', 'IT'].includes(teamOf(u));

// ---------- purchase orders ----------

export const PO_STATUSES: POStatus[] = ['Pedida ao cliente', 'Recebida', 'Fechada', 'Anulada'];

const clean = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '');
const MEDIA_CODE: Record<string, string> = { Digital: 'DIG', TV: 'TV', Rádio: 'RAD', Imprensa: 'IMP', Exterior: 'EXT', Cinema: 'CIN' };

/** Internal reference: PO-{CLIENT}-{YEAR}-{NNN}, sequential per client and year. */
export function nextPoRef(client: Client, pos: PurchaseOrder[], year: number) {
  const prefix = `PO-${client.code}-${year}-`;
  const n = pos.filter((p) => p.ref.startsWith(prefix)).reduce((m, p) => Math.max(m, Number(p.ref.slice(prefix.length)) || 0), 0);
  return `${prefix}${String(n + 1).padStart(3, '0')}`;
}

/** Name built by rule: CLIENT_CAMPAIGN_MEDIA_PERIOD[_COSTCENTRE], e.g. GVL_NAT26_DIG-TV_202611-202612_CC01. */
export function poName(client: Client, campaign: Campaign | undefined, media: string[], from: string, to: string, costCenterCode?: string) {
  const m = media.length && media.length < 6 ? media.map((x) => MEDIA_CODE[x] ?? clean(x)).join('-') : 'TODOS';
  const period = `${from.slice(0, 7).replace('-', '')}${to && to.slice(0, 7) !== from.slice(0, 7) ? '-' + to.slice(0, 7).replace('-', '') : ''}`;
  return [client.code, campaign ? clean(campaign.code) : 'GERAL', m, period, costCenterCode ? clean(costCenterCode) : ''].filter(Boolean).join('_');
}

/** What is missing for a PO to be valid. */
export function poProblems(p: PurchaseOrder, client: Client, all: PurchaseOrder[]): string[] {
  const out: string[] = [];
  if (!(p.amount > 0)) out.push('valor');
  if (!p.validFrom || !p.validTo || p.validTo < p.validFrom) out.push('validade');
  if (client.costCenters?.length && !p.costCenterId) out.push('centro de custo');
  if ((p.status === 'Recebida' || p.status === 'Fechada') && !p.clientPoNumber?.trim()) out.push('nº da PO do cliente');
  if (p.clientPoNumber && all.some((x) => x.id !== p.id && x.clientId === p.clientId && x.clientPoNumber?.trim() === p.clientPoNumber?.trim())) out.push('nº da PO do cliente repetido');
  return out;
}

export function samplePOs(clients: Client[], campaigns: Campaign[], lines: PlanLine[]): PurchaseOrder[] {
  const out: PurchaseOrder[] = [];
  for (const c of clients) {
    for (const cm of campaigns.filter((x) => x.clientId === c.id)) {
      const media = [...new Set(lines.filter((l) => l.campaignId === cm.id).map((l) => l.media))];
      const net = lines.filter((l) => l.campaignId === cm.id).reduce((a, l) => a + (l.values.total ?? 0), 0);
      const cc = c.costCenters?.find((x) => x.name.includes(cm.brand)) ?? c.costCenters?.[0];
      const received = cm.status === 'Em curso' || cm.status === 'Terminada' || cm.status === 'Aprovada';
      const year = Number(cm.start.slice(0, 4));
      const p: PurchaseOrder = {
        id: `po_${cm.id}`, clientId: c.id, ref: nextPoRef(c, out, year), name: poName(c, cm, media, cm.start, cm.end, cc?.code), clientPoNumber: received ? `${c.code === 'GVL' ? '45' : c.code === 'NTV' ? 'NT' : 'FK'}${String(700000 + out.length * 137).padStart(8, '0')}` : undefined,
        campaignId: cm.id, media, costCenterId: cc?.id, amount: Math.round(net * 1.12 / 100) * 100, validFrom: cm.start.slice(0, 8) + '01', validTo: cm.end, status: received ? 'Recebida' : 'Pedida ao cliente',
        createdBy: 'usr_marta', createdAt: cm.start + 'T09:00:00Z',
      };
      out.push(p);
    }
  }
  return out;
}

export const sampleCostCenters: Record<string, { id: string; code: string; name: string }[]> = {
  cli_vela: [{ id: 'cc_vela_mob', code: 'CC-110', name: 'Marketing Vela Mobile' }, { id: 'cc_vela_fib', code: 'CC-120', name: 'Marketing Vela Fibra' }, { id: 'cc_vela_emp', code: 'CC-130', name: 'Marketing Vela Empresas' }],
  cli_nortiva: [{ id: 'cc_nor_auto', code: '2100', name: 'Nortiva Auto' }, { id: 'cc_nor_saude', code: '2200', name: 'Nortiva Saúde' }],
};

// ---------- trafficking ----------

export const TRAFFIC_STATUSES: TrafficStatus[] = ['Em planeamento', 'Para trafficar', 'Em trafficking', 'Live', 'Terminada'];
export const TRAFFIC_CLS: Record<TrafficStatus, string> = { 'Em planeamento': '', 'Para trafficar': 'warn', 'Em trafficking': 'brand', Live: 'good', Terminada: '' };

export const trafficOf = (c: Campaign): TrafficInfo => c.traffic ?? { status: 'Em planeamento', log: [] };

/** Demo trafficking: campaigns that already started are live, the next one is waiting for AdOps. */
export function sampleTraffic(c: Campaign, lines: PlanLine[], today: string, adops?: User): TrafficInfo | undefined {
  const dig = lines.filter((l) => l.campaignId === c.id && l.media === 'Digital');
  if (!dig.length) return undefined;
  if (c.end < today) return { status: 'Terminada', assigneeId: adops?.id, materialsReceived: true, doneLineIds: dig.map((l) => l.id), liveAt: c.start, log: [] };
  if (c.start <= today) return { status: 'Live', assigneeId: adops?.id, materialsReceived: true, doneLineIds: dig.map((l) => l.id), requestedAt: c.start, liveAt: c.start, log: [{ at: c.start + 'T10:00:00Z', by: adops?.id ?? '', text: 'Campanha live em todas as plataformas.' }] };
  if (c.status === 'Aprovada' || c.status === 'Em aprovação') return { status: 'Para trafficar', materialsReceived: true, requestedBy: 'usr_ana', requestedAt: today + 'T09:00:00Z', log: [{ at: today + 'T09:00:00Z', by: 'usr_ana', text: 'Materiais recebidos. Enviado para trafficking.' }] };
  return { status: 'Em planeamento', log: [] };
}
