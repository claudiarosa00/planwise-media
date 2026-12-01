import type { InsertionOrder } from '../domain/orders';
import type { MaterialRequest } from '../domain/specs';
import type { PurchaseOrder, Task, Audience, BillingRecord, Campaign, Client, Negotiation, PlanLine, Settings, User } from '../domain/types';
import { buildNamingTree, finalName } from '../engine/naming';
import { buildUtms } from '../engine/utm';

/**
 * Integration layer (not connected in this prototype).
 *
 * Each external system gets an adapter that translates between the canonical model
 * (domain/types.ts) and that system's API or file format. Adapters can be swapped
 * from file-based (CSV/JSON exchange) to API-based without touching the UI.
 */
export interface IntegrationAdapter {
  id: 'digital2020' | 'bill360' | 'yumi' | 'json';
  name: string;
  description: string;
  direction: 'export' | 'import' | 'both';
  status: 'available' | 'planned';
  /** Canonical plan -> payload for the external system. */
  toPayload?: (ctx: ExportContext) => { filename: string; mime: string; content: string };
}

export interface ExportContext {
  campaign: Campaign;
  lines: PlanLine[];
  settings: Settings;
}

const csv = (rows: (string | number)[][]) =>
  rows.map((r) => r.map((v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(';')).join('\n');

export const ADAPTERS: IntegrationAdapter[] = [
  {
    id: 'json', name: 'Ficheiro de plano (JSON)', direction: 'both', status: 'available',
    description: 'Formato canónico da plataforma. Serve de backup e de base para qualquer integração futura.',
  },
  {
    id: 'digital2020', name: 'Digital2020', direction: 'export', status: 'planned',
    description: 'Envio da estrutura Campaign › Ad Group › Ad com namings, substituindo a clonagem manual de campanhas.',
    toPayload: ({ campaign, lines, settings }) => {
      const tree = buildNamingTree(campaign, lines, settings);
      const utm = new Map(buildUtms(campaign, lines, tree, settings).map((u) => [u.adId, u]));
      const payload = {
        schema: 'digital2020.naming.v0',
        campaign: { code: campaign.code, client: campaign.client, brand: campaign.brand, year: campaign.year },
        campaigns: tree.byLevel.campaign.map((c) => ({
          name: finalName(c),
          lineRefs: c.lineIds,
          adGroups: (tree.children.get(c.id) ?? []).map((g) => ({
            name: finalName(g),
            ads: (tree.children.get(g.id) ?? []).map((a) => ({ name: finalName(a), utm: utm.get(a.id)?.params, url: utm.get(a.id)?.url })),
          })),
        })),
      };
      return { filename: `${campaign.code}_digital2020.json`, mime: 'application/json', content: JSON.stringify(payload, null, 2) };
    },
  },
  {
    id: 'bill360', name: '360 (faturação)', direction: 'export', status: 'planned',
    description: 'Linhas de faturação por fornecedor e período, a partir do investimento líquido e custos adicionais.',
    toPayload: ({ campaign, lines }) => ({
      filename: `${campaign.code}_360.csv`, mime: 'text/csv',
      content: csv([
        ['Cliente', 'Campanha', 'Fornecedor', 'Plataforma', 'Formato', 'Início', 'Fim', 'Bruto', 'Desconto %', 'Líquido', 'Tecnologia', 'Outros', 'Total'],
        ...lines.map((l) => [campaign.client, campaign.code, l.supplier, l.platform, l.format, l.start, l.end,
          (l.values.gross ?? 0).toFixed(2), (l.values.discountPct ?? 0).toFixed(2), (l.values.net ?? 0).toFixed(2),
          (l.values.techCost ?? 0).toFixed(2), (l.values.otherCost ?? 0).toFixed(2), (l.values.total ?? 0).toFixed(2)]),
      ]),
    }),
  },
  {
    id: 'yumi', name: 'Yumi (Marktest)', direction: 'import', status: 'planned',
    description: 'Importação dos planos de TV e Rádio (GRPs, inserções, investimento) para uma visão 360º do plano.',
  },
];

export interface PlanBackup {
  campaigns: Campaign[]; lines: PlanLine[]; settings: Settings;
  clients?: Client[]; negotiations?: Negotiation[]; audiences?: Audience[]; users?: User[];
  billing?: Record<string, BillingRecord>;
  tasks?: Task[];
  pos?: PurchaseOrder[];
  pms?: MaterialRequest[];
  orders?: InsertionOrder[];
  adopsValidated?: Record<string, { by: string; at: string }>;
}

/** Full backup: clients, campaigns, insertions, negotiations, audiences, team, settings and edited namings. */
export function exportPlanJSON(state: PlanBackup) {
  return JSON.stringify({ schema: 'planwise.plan.v1', exportedAt: new Date().toISOString(), ...state }, null, 2);
}

export function parsePlanJSON(text: string) {
  const d = JSON.parse(text);
  if (d?.schema !== 'planwise.plan.v1' || !Array.isArray(d.campaigns) || !Array.isArray(d.lines) || !d.settings) {
    throw new Error('Ficheiro não reconhecido: esperava um plano exportado desta plataforma (schema planwise.plan.v1).');
  }
  const arr = <T,>(v: unknown) => (Array.isArray(v) ? (v as T[]) : undefined);
  const backup: PlanBackup = {
    campaigns: d.campaigns as Campaign[], lines: d.lines as PlanLine[], settings: d.settings as Settings,
    clients: arr<Client>(d.clients), negotiations: arr<Negotiation>(d.negotiations), audiences: arr<Audience>(d.audiences), users: arr<User>(d.users),
    tasks: arr<Task>(d.tasks), pos: arr<PurchaseOrder>(d.pos), pms: arr<MaterialRequest>(d.pms), orders: arr<InsertionOrder>(d.orders),
    adopsValidated: d.adopsValidated && typeof d.adopsValidated === 'object' && !Array.isArray(d.adopsValidated) ? d.adopsValidated : undefined,
    billing: d.billing && typeof d.billing === 'object' && !Array.isArray(d.billing) ? (d.billing as Record<string, BillingRecord>) : undefined,
  };
  const lineless = backup.lines.filter((l) => !backup.campaigns.some((c) => c.id === l.campaignId)).length;
  if (lineless) throw new Error(`Ficheiro inconsistente: ${lineless} inserção(ões) sem campanha correspondente.`);
  return backup;
}
