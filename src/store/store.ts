import { CAMPAIGN_SPACES } from '../domain/teams';
import { lineStamp, nextOrderRef, orderGroups, poFor, sameOrder, type InsertionOrder, type OrderGrouping, type OrderStatus } from '../domain/orders';
import { useMemo } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { PurchaseOrder, TrafficInfo, Task, Audience, BillingRecord, BreakPlan, BroadcastPlanMeta, BuyType, Campaign, Negotiation, Client, Filters, LineActuals, MetricKey, PlanLine, Settings, User } from '../domain/types';
import { sampleClientFile, sampleFees, seedActuals, seedBillingRecords, today as todayIso } from '../domain/billing';
import { campaignWorkflow, nextKey, seedTasks } from '../domain/tasks';
import { sampleCostCenters, samplePOs, sampleTraffic, spacesFor, type Space } from '../domain/teams';
import { DEFAULT_SPECS, type FormatSpec, type MaterialRequest } from '../domain/specs';
import { pmFromPlan } from '../domain/pmBuild';
import { defaultSettings, newLine, sampleUsers, uid } from '../domain/sampleData';
import { generatePortfolio } from '../domain/generate';
import { changeBuyType, editValue, recalc, toggleManual } from '../engine/calc';
import { idbStorage } from './idbStorage';
import { deleteFile } from './files';
import { withBreakPlan } from '../domain/breakPlan';
import { starterAudiences } from '../domain/segmentation';
import { migrateNegotiations, seedNegotiations } from '../domain/negotiations';
import { RADIO_STATIONS, TV_STATIONS } from '../domain/audiences';
import { ensureNumbers, nextNumber, CAMPAIGN_NUMBER_START, CLIENT_NUMBER_START } from '../domain/numbering';

export type Page = 'home' | 'specs' | 'csbuilder-ext' | 'team-programmatic' | 'team-media' | 'team-adops' | 'team-value' | 'team-finance' | 'team-it' | 'miner' | 'materials' | 'orders' | 'client-dashboard' | 'client-campaigns' | 'tasks' | 'client-file' | 'billing' | 'negotiations' | 'campaign' | 'settings';
export type CampaignTab = 'dashboard' | 'general' | 'insertions' | 'namings' | 'summary' | 'tracking';

// Only plain #names are used in the URL; "settings" is reserved by some hosts, so it routes as #config.
const HASH: Record<Page, string> = { home: 'inicio', specs: 'especificacoes', 'csbuilder-ext': 'csbuilder', 'team-programmatic': 'programmatic', 'client-dashboard': 'dashboard', 'client-campaigns': 'campanhas', 'client-file': 'ficha', billing: 'faturacao', tasks: 'tarefas', 'team-media': 'equipa-media', 'team-adops': 'adops', 'team-value': 'value', 'team-finance': 'finance', 'team-it': 'it', miner: 'miner', materials: 'materiais', orders: 'ops', negotiations: 'negociacoes', campaign: 'campanha', settings: 'config' };
/** The space (and so the tool) a page belongs to; client pages keep the current team space. */
export function spaceForPage(page: Page, current: Space): Space {
  if (page === 'materials' || page === 'specs' || page === 'csbuilder-ext') return 'csbuilder';
  if (page === 'tasks') return 'workflow';
  if (page === 'team-programmatic') return 'programmatic';
  if (page === 'team-value') return 'value';
  if (page === 'miner') return 'miner';
  if (page === 'team-media') return 'media';
  if (page === 'team-adops') return 'adops';
  if (page === 'team-finance') return 'finance';
  if (page === 'team-it') return 'it';
  if (page === 'home' || page === 'settings') return current;
  if (page === 'client-campaigns' || page === 'campaign' || page === 'orders') return 'campaigns';
  return 'clients';
}
export const hashToPage = (h: string) => (Object.entries(HASH).find(([, v]) => v === h)?.[0] as Page | undefined);

interface State {
  negotiations: Negotiation[];
  audiences: Audience[];
  users: User[];
  currentUserId: string;
  clients: Client[];
  campaigns: Campaign[];
  lines: PlanLine[];
  settings: Settings;
  /** Billing status per billing item key (items are computed by domain/billing.ts). */
  billing: Record<string, BillingRecord>;
  tasks: Task[];
  pos: PurchaseOrder[];
  /** Material requests to creative agencies (pedidos de materiais). */
  pms: MaterialRequest[];
  /** Insertion orders sent to publishers (ordens de publicidade). */
  orders: InsertionOrder[];
  /** Technical specifications library of the formats (edited by IT). */
  specs: FormatSpec[];
  /** Material request open in the editor ('' = list). */
  pmOpen: string;
  /** Digital billing items validated by Programmatic & AdOps (key → who/when). */
  adopsValidated: Record<string, { by: string; at: string }>;
  /** Space (team area) shown in the sidebar. */
  space: Space;
  /** Campaign the tasks page is filtered to ('' = all the client's tasks). */
  taskCampaignFilter: string;
  /** Plano: insertions as cards, as a quick-edit grid, or the OPs. */
  insView: 'form' | 'grid' | 'structure' | 'orders';
  /** Plano: compact density (more rows and columns on screen). */
  dense: boolean;
  /** Workflow: client filter ('' = every client). */
  taskClientFilter: string;
  activeClientId: string;
  activeCampaignId: string;
  filters: Filters;
  page: Page;
  campaignTab: CampaignTab;
  toast?: { id: number; text: string };

  upsertNegotiation: (n: Negotiation, logText?: string) => void;
  deleteNegotiation: (id: string) => void;
  upsertAudience: (a: Audience) => void;
  deleteAudience: (id: string) => void;
  setCurrentUser: (id: string) => void;
  upsertUser: (u: User) => void;
  go: (p: Page) => void;
  setActiveClient: (id: string) => void;
  openCampaign: (id: string, tab?: CampaignTab) => void;
  setCampaignTab: (t: CampaignTab) => void;
  setFilters: (f: Partial<Filters>) => void;
  clearFilters: () => void;
  notify: (text: string) => void;

  upsertClient: (c: Client) => void;
  /** Client file: billing data, contacts and fees (accounts, finance and management). */
  updateClientFile: (id: string, patch: Partial<Client>) => void;
  setActual: (lineId: string, patch: Partial<LineActuals>) => void;
  setBilling: (keys: string[], rec: BillingRecord | undefined) => void;
  upsertTask: (t: Task) => void;
  deleteTask: (id: string) => void;
  moveTask: (id: string, status: Task['status'], beforeId?: string) => void;
  addTaskComment: (id: string, text: string) => void;
  /** Creates the standard workflow tasks of a campaign; returns how many were created. */
  createWorkflow: (campaignId: string) => number;
  openTasks: (campaignId?: string) => void;
  setSpace: (s: Space) => void;
  upsertPM: (pm: MaterialRequest) => void;
  deletePM: (id: string) => void;
  /** Creates a material request from a campaign plan and opens it; returns its id. */
  createPMFromPlan: (campaignId: string, media?: string[]) => string;
  openPM: (id: string) => void;
  /** Issues (or re-issues as a new version) the OPs for these lines; returns them. */
  issueOrders: (campaignId: string, lineIds: string[], grouping: OrderGrouping) => InsertionOrder[];
  setOrderStatus: (id: string, status: OrderStatus) => void;
  setSpecs: (specs: FormatSpec[]) => void;
  upsertPO: (p: PurchaseOrder) => void;
  deletePO: (id: string) => void;
  setTraffic: (campaignId: string, patch: Partial<TrafficInfo>, logText?: string) => void;
  toggleTrafficLine: (campaignId: string, lineId: string) => void;
  setAdopsValidation: (keys: string[], on: boolean) => void;
  createCampaign: () => string;
  updateCampaign: (id: string, patch: Partial<Campaign>) => void;
  deleteCampaign: (id: string) => void;
  duplicateCampaign: (id: string) => string;

  addLine: (campaignId: string, media?: string) => string;
  updateLine: (id: string, patch: Partial<PlanLine>) => void;
  setMetric: (id: string, field: MetricKey, value: number | undefined) => void;
  toggleMetricMode: (id: string, field: MetricKey) => void;
  setBuyType: (id: string, b: BuyType) => void;
  applyBreakPlan: (id: string, plan: BreakPlan | undefined, duration?: number, discountPct?: number) => void;
  applyBroadcastPlan: (campaignId: string, media: 'TV' | 'Rádio', plans: { station: string; supplier: string; discount: number; plan: BreakPlan }[], opts: { duration: number; start: string; end: string; meta?: BroadcastPlanMeta }) => { created: number; updated: number };
  duplicateLine: (id: string) => string;
  deleteLines: (ids: string[]) => void;

  setSettings: (s: Settings) => void;
  importState: (data: Pick<State, 'campaigns' | 'lines' | 'settings'> & Partial<Pick<State, 'clients' | 'negotiations' | 'audiences' | 'users' | 'billing' | 'tasks' | 'pos' | 'adopsValidated' | 'pms' | 'orders'>>) => void;
  resetDemo: () => void;
}

/** Structure (clients, rules, lists, formulas, team, data) can only be changed by admins (the IT team). */
export const isAdmin = (s: Pick<State, 'users' | 'currentUserId'>) => s.users.find((u) => u.id === s.currentUserId)?.access === 'admin';
export const useIsAdmin = () => useStore((s) => isAdmin(s));
const denied = (s: State) => {
  if (isAdmin(s)) return false;
  s.notify('Só a equipa de IT (administradores) pode alterar a estrutura da plataforma.');
  return true;
};

// Data saved before access levels existed: make sure the IT admin account exists.
const withAdmin = (users: User[]) => (users.some((u) => u.access === 'admin') ? users : [...users, ...sampleUsers.filter((u) => u.access === 'admin')]);

/** Client file (billing data, contacts, fees): accounts, finance, management and IT. */
/**
 * Client file (ficha de cliente): only the account responsible for that client, Finance,
 * management and IT can change it; everyone else consults it.
 */
export const canManageClient = (s: Pick<State, 'users' | 'currentUserId' | 'clients'>, clientId?: string) => {
  const u = s.users.find((x) => x.id === s.currentUserId);
  if (u?.access === 'admin' || ['Financeiro', 'Direção', 'Equipa IT'].includes(u?.role ?? '')) return true;
  const c = s.clients.find((x) => x.id === clientId);
  return !!u && !!c && c.accountOwnerId === u.id;
};
/** Invoicing (mark items invoiced / paid): finance, management and IT. */
export const canBill = (s: Pick<State, 'users' | 'currentUserId'>) => {
  const u = s.users.find((x) => x.id === s.currentUserId);
  return u?.access === 'admin' || ['Financeiro', 'Direção', 'Equipa IT'].includes(u?.role ?? '');
};
export const useCanManageClient = (clientId?: string) => useStore((s) => canManageClient(s, clientId));
export const useCanBill = () => useStore((s) => canBill(s));

// Example client files and fees for the demo clients; saved clients without a file get them too.
const withClientFile = (cs: Client[]) => cs.map((c) => ({ ...(sampleClientFile[c.id] ?? {}), fees: c.fees ?? sampleFees(c.id), costCenters: c.costCenters ?? sampleCostCenters[c.id], ...Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined)) } as Client));

/** Demo: the running campaign already has its material request sent to the creative agency. */
const demoPMs = (st: Pick<State, 'clients' | 'campaigns' | 'lines' | 'settings' | 'specs'>): MaterialRequest[] => {
  const c = st.campaigns.find((x) => x.status === 'Em curso');
  const client = st.clients.find((x) => x.id === c?.clientId);
  if (!c || !client) return [];
  const pm = pmFromPlan(client, c, st.lines, st.settings, st.specs, [], 'usr_ana');
  return [{ ...pm, id: 'pm_demo', agency: 'Estúdio Criativo Norte', agencyContact: 'producao@estudionorte.example', status: 'Materiais recebidos', items: pm.items.map((i) => ({ ...i, received: true })), createdAt: c.start + 'T09:00:00Z' }];
};

// Data saved before the team spaces: add the team leader and AdOps people of the demo.
const withSampleTeam = (users: User[]) => [...users, ...sampleUsers.filter((u) => ['usr_sara', 'usr_bruno', 'usr_carla'].includes(u.id) && !users.some((x) => x.id === u.id))];
const withTraffic = (cs: Campaign[], ls: PlanLine[], users: User[]) => cs.map((c) => (c.traffic ? c : { ...c, traffic: sampleTraffic(c, ls, todayIso(), users.find((u) => u.role === 'Programmatic & AdOps')) }));

export const emptyFilters: Filters = { year: [], status: [], media: [], channel: [], platform: [], campaignType: [] };

const EXTRA_ABBR: Record<string, string> = {
  'Vela Fibra': 'VFIB', 'Vela Empresas': 'VEMP', 'Brisamar Resorts': 'BRMR', 'Brisamar City': 'BRMC', 'Lince Reserva': 'LRES', 'Lince Rosé': 'LROSE',
  'Lince Verde': 'LVERDE', 'Nortiva Auto': 'NAUTO', 'Nortiva Saúde': 'NSAUDE', 'Nortiva Casa': 'NCASA', Pixa: 'PIXA', 'Pixa Online': 'PIXAON',
  'Sólis Casa': 'SCASA', 'Sólis Solar': 'SSOLAR', Bancoro: 'BCR', 'Bancoro Jovem': 'BCRJ', Fresko: 'FRESKO', 'Fresko Bio': 'FRBIO',
  'Performance Max': 'PMAX', 'Responsive Display': 'RDA',
  'Rádio Comercial': 'COM', Renascença: 'RR', 'Mega Hits': 'MEGA', TSF: 'TSF', 'CNN Portugal': 'CNN', DN: 'DN', 'SIC Notícias': 'SICN', 'Antena 1': 'A1',
  'Rede Mupis Porto': 'MUPPRT', 'Abrigos Nacional': 'ABRIGOS', 'Outdoors Nacional': 'OUTNAC',
};

function initialData() {
  const d = baseData();
  return { ...d, pms: demoPMs(d) };
}

function baseData() {
  const p = generatePortfolio();
  const abbreviations = { ...defaultSettings.abbreviations, ...EXTRA_ABBR };
  p.clients.forEach((c) => { abbreviations[c.name] = c.code; });
  return {
    users: sampleUsers, currentUserId: sampleUsers[0].id,
    audiences: p.clients.flatMap((c) => starterAudiences(c.id)),
    negotiations: seedNegotiations(p.clients.map((c) => c.id)),
    clients: withClientFile(p.clients), campaigns: withTraffic(p.campaigns, p.lines, sampleUsers), lines: seedActuals(p.lines),
    billing: seedBillingRecords(withClientFile(p.clients), p.campaigns, seedActuals(p.lines)),
    tasks: seedTasks(p.clients, p.campaigns, p.lines, sampleUsers, todayIso()), taskCampaignFilter: '', taskClientFilter: '', insView: 'form' as const, dense: false,
    pos: samplePOs(withClientFile(p.clients), p.campaigns, p.lines), adopsValidated: {}, space: 'clients' as Space,
    specs: DEFAULT_SPECS, pmOpen: '',
    pms: [] as MaterialRequest[],
    orders: [] as InsertionOrder[],
    settings: { ...structuredClone(defaultSettings), abbreviations },
    activeClientId: p.clients[0].id, activeCampaignId: 'cmp_vela5g',
  };
}

const setHash = (p: Page) => { try { history.replaceState(null, '', '#' + HASH[p]); } catch { /* sandboxed */ } };
// Merge reference lists added in newer versions into settings saved earlier.
function mergeSettings(saved: Settings | undefined): Settings {
  if (!saved) return structuredClone(defaultSettings);
  const d = defaultSettings;
  const u = <T,>(a: T[] = [], b: T[] = []) => [...new Set([...a, ...b])];
  const rec = (a: Record<string, string[]> = {}, b: Record<string, string[]> = {}) => {
    const out: Record<string, string[]> = { ...a };
    for (const [k, v] of Object.entries(b)) out[k] = u(a[k], v);
    return out;
  };
  return {
    ...saved,
    utm: saved.utm ?? structuredClone(d.utm),
    templates: { ...d.templates, ...saved.templates, ad: saved.templates.ad.tokens.some((t) => t.field === 'theme') ? saved.templates.ad : { ...saved.templates.ad, tokens: [...saved.templates.ad.tokens, { id: 'tok_theme', field: 'theme', abbreviate: true }] } },
    abbreviations: { ...d.abbreviations, ...saved.abbreviations },
    taxonomy: {
      ...saved.taxonomy,
      media: u(saved.taxonomy.media, d.taxonomy.media), suppliers: u(saved.taxonomy.suppliers, d.taxonomy.suppliers),
      formats: u(saved.taxonomy.formats, d.taxonomy.formats), buyTypes: u(saved.taxonomy.buyTypes, d.taxonomy.buyTypes),
      channels: rec(saved.taxonomy.channels, d.taxonomy.channels), platforms: rec(saved.taxonomy.platforms, d.taxonomy.platforms),
    },
  };
}

const stamp = (l: PlanLine, by: string): PlanLine => ({ ...l, updatedBy: by, updatedAt: new Date().toISOString() });
const mapLines = (lines: PlanLine[], id: string, f: (l: PlanLine) => PlanLine) => lines.map((l) => (l.id === id ? f(l) : l));

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      ...initialData(),
      filters: emptyFilters,
      page: 'home',
      campaignTab: 'dashboard',

      upsertNegotiation: (n, logText) => set((s) => {
        const entry = logText ? [{ at: new Date().toISOString(), by: s.currentUserId, text: logText }] : [];
        const next = { ...n, log: [...n.log, ...entry] };
        return { negotiations: s.negotiations.some((x) => x.id === n.id) ? s.negotiations.map((x) => (x.id === n.id ? next : x)) : [...s.negotiations, next] };
      }),
      deleteNegotiation: (id) => set((s) => ({ negotiations: s.negotiations.filter((n) => n.id !== id) })),
      upsertAudience: (a) => set((s) => ({
        audiences: s.audiences.some((x) => x.id === a.id) ? s.audiences.map((x) => (x.id === a.id ? a : x)) : [...s.audiences, { ...a, createdBy: a.createdBy ?? s.currentUserId, createdAt: a.createdAt ?? new Date().toISOString() }],
      })),
      deleteAudience: (id) => set((s) => ({
        audiences: s.audiences.filter((a) => a.id !== id),
        lines: s.lines.map((l) => (l.targeting?.audienceIds.includes(id) ? { ...l, targeting: { ...l.targeting, audienceIds: l.targeting.audienceIds.filter((x) => x !== id) } } : l)),
      })),
      setCurrentUser: (currentUserId) => set((s) => {
        // a person only sees the spaces of their team: fall back to the client view
        const ok = spacesFor(s.users.find((u) => u.id === currentUserId)).some((x) => x.id === s.space);
        return ok ? { currentUserId } : { currentUserId, space: 'clients', page: 'client-dashboard' };
      }),
      upsertUser: (u) => { if (denied(get())) return; set((s) => ({ users: s.users.some((x) => x.id === u.id) ? s.users.map((x) => (x.id === u.id ? u : x)) : [...s.users, u] })); },
      go: (page) => { set((s) => ({ page, space: spaceForPage(page, s.space) })); setHash(page); },
      setActiveClient: (activeClientId) => {
        // in Campanhas, changing client shows that client's campaigns; in Clientes, its overview
        const page: Page = CAMPAIGN_SPACES.includes(get().space) ? 'client-campaigns' : 'client-dashboard';
        set({ activeClientId, activeCampaignId: '', page, filters: emptyFilters }); setHash(page);
      },
      openCampaign: (id, tab) => {
        const c = get().campaigns.find((x) => x.id === id);
        if (!c) return;
        set({ activeCampaignId: id, activeClientId: c.clientId, page: 'campaign', campaignTab: tab ?? get().campaignTab, filters: emptyFilters });
        setHash('campaign');
      },
      setCampaignTab: (campaignTab) => set({ campaignTab }),
      setFilters: (f) => set({ filters: { ...get().filters, ...f } }),
      clearFilters: () => set({ filters: emptyFilters }),
      notify: (text) => set({ toast: { id: Date.now(), text } }),

      updateClientFile: (id, patch) => {
        if (!canManageClient(get(), id)) { get().notify('A ficha deste cliente só pode ser alterada pelo account responsável, Finance, direção e IT.'); return; }
        set((s) => ({ clients: s.clients.map((c) => (c.id === id ? { ...c, ...patch, fileUpdatedAt: new Date().toISOString(), fileUpdatedBy: s.currentUserId } : c)) }));
      },
      upsertTask: (t) => set((s) => {
        const now = new Date().toISOString();
        const exists = s.tasks.some((x) => x.id === t.id);
        const next = { ...t, updatedAt: now, createdAt: t.createdAt || now, createdBy: t.createdBy || s.currentUserId };
        return { tasks: exists ? s.tasks.map((x) => (x.id === t.id ? next : x)) : [...s.tasks, next] };
      }),
      deleteTask: (id) => set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) })),
      moveTask: (id, status, beforeId) => set((s) => {
        const t = s.tasks.find((x) => x.id === id);
        if (!t) return {};
        const col = s.tasks.filter((x) => x.status === status && x.id !== id && x.clientId === t.clientId).sort((a, b) => a.order - b.order);
        const at = beforeId ? Math.max(0, col.findIndex((x) => x.id === beforeId)) : col.length;
        col.splice(at, 0, { ...t, status });
        const order = new Map(col.map((x, i) => [x.id, i]));
        const now = new Date().toISOString();
        return { tasks: s.tasks.map((x) => (x.id === id ? { ...x, status, order: order.get(x.id)!, updatedAt: now } : order.has(x.id) ? { ...x, order: order.get(x.id)! } : x)) };
      }),
      addTaskComment: (id, text) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, comments: [...t.comments, { id: uid('cm'), by: s.currentUserId, at: new Date().toISOString(), text }], updatedAt: new Date().toISOString() } : t)) })),
      createWorkflow: (campaignId) => {
        const s = get();
        const c = s.campaigns.find((x) => x.id === campaignId);
        const client = s.clients.find((x) => x.id === c?.clientId);
        if (!c || !client) return 0;
        const existing = new Set(s.tasks.filter((t) => t.campaignId === campaignId).map((t) => t.title));
        const now = new Date().toISOString();
        const created: Task[] = [];
        let all = s.tasks;
        for (const t of campaignWorkflow(c, s.lines, s.users)) {
          if (existing.has(t.title)) continue;
          const task: Task = { ...t, id: uid('tsk'), key: nextKey(client, all), order: all.filter((x) => x.status === 'A fazer').length, createdBy: s.currentUserId, createdAt: now, updatedAt: now };
          created.push(task); all = [...all, task];
        }
        set({ tasks: all });
        return created.length;
      },
      setSpace: (space) => {
        const page: Page = space === 'media' ? 'team-media' : space === 'adops' ? 'team-adops' : space === 'value' ? 'team-value' : space === 'finance' ? 'team-finance' : space === 'miner' ? 'miner' : space === 'csbuilder' ? 'materials' : space === 'programmatic' ? 'team-programmatic' : space === 'campaigns' ? 'client-campaigns' : space === 'workflow' ? 'tasks' : space === 'it' ? 'team-it' : 'client-dashboard';
        set({ space, page }); setHash(page);
      },
      upsertPM: (pm) => set((s) => ({ pms: s.pms.some((x) => x.id === pm.id) ? s.pms.map((x) => (x.id === pm.id ? pm : x)) : [...s.pms, pm] })),
      deletePM: (id) => set((s) => ({ pms: s.pms.filter((x) => x.id !== id), pmOpen: s.pmOpen === id ? '' : s.pmOpen })),
      createPMFromPlan: (campaignId, media) => {
        const s = get();
        const c = s.campaigns.find((x) => x.id === campaignId);
        const client = s.clients.find((x) => x.id === c?.clientId);
        if (!c || !client) return '';
        const pm = pmFromPlan(client, c, s.lines, s.settings, s.specs, s.pms, s.currentUserId, media);
        set({ pms: [...s.pms, pm], pmOpen: pm.id, page: 'materials', space: 'csbuilder' });
        setHash('materials');
        return pm.id;
      },
      openPM: (id) => { set({ pmOpen: id, page: 'materials', space: 'csbuilder' }); setHash('materials'); },
      setSpecs: (specs) => { if (denied(get())) return; set({ specs }); },
      upsertPO: (po) => set((s) => ({ pos: s.pos.some((x) => x.id === po.id) ? s.pos.map((x) => (x.id === po.id ? po : x)) : [...s.pos, po] })),
      deletePO: (id) => set((s) => ({ pos: s.pos.filter((x) => x.id !== id) })),
      setTraffic: (campaignId, patch, logText) => set((s) => ({
        campaigns: s.campaigns.map((c) => {
          if (c.id !== campaignId) return c;
          const cur = c.traffic ?? { status: 'Em planeamento' as const, log: [] };
          const log = logText ? [...cur.log, { at: new Date().toISOString(), by: s.currentUserId, text: logText }] : cur.log;
          return { ...c, traffic: { ...cur, ...patch, log } };
        }),
      })),
      toggleTrafficLine: (campaignId, lineId) => set((s) => ({
        campaigns: s.campaigns.map((c) => {
          if (c.id !== campaignId) return c;
          const cur = c.traffic ?? { status: 'Em planeamento' as const, log: [] };
          const done = new Set(cur.doneLineIds ?? []);
          if (done.has(lineId)) done.delete(lineId); else done.add(lineId);
          return { ...c, traffic: { ...cur, doneLineIds: [...done] } };
        }),
      })),
      setAdopsValidation: (keys, on) => set((s) => {
        const v = { ...s.adopsValidated };
        for (const k of keys) { if (on) v[k] = { by: s.currentUserId, at: new Date().toISOString() }; else delete v[k]; }
        return { adopsValidated: v };
      }),
      openTasks: (campaignId) => { const c = get().campaigns.find((x) => x.id === campaignId); set({ page: 'tasks', space: 'workflow', taskCampaignFilter: campaignId ?? '', taskClientFilter: c?.clientId ?? get().taskClientFilter }); setHash('tasks'); },
      setActual: (lineId, patch) => set((s) => ({
        lines: s.lines.map((l) => (l.id === lineId ? { ...l, actual: { ...(l.actual ?? {}), ...patch, updatedAt: new Date().toISOString(), updatedBy: s.currentUserId } } : l)),
      })),
      setBilling: (keys, rec) => {
        if (!canBill(get())) { get().notify('Só o financeiro e a direção podem faturar.'); return; }
        set((s) => {
          const billing = { ...s.billing };
          for (const k of keys) { if (rec) billing[k] = { ...rec, by: s.currentUserId }; else delete billing[k]; }
          return { billing };
        });
      },
      upsertClient: (c0) => denied(get()) ? undefined : set((s) => {
        const isNew = !s.clients.some((x) => x.id === c0.id);
        const exists = s.clients.some((x) => x.id === c0.id);
        const c = c0.number ? c0 : { ...c0, number: nextNumber(s.clients, CLIENT_NUMBER_START) };
        return {
          clients: exists ? s.clients.map((x) => (x.id === c.id ? c : x)) : [...s.clients, c],
          campaigns: s.campaigns.map((x) => (x.clientId === c.id ? { ...x, client: c.name } : x)),
          settings: { ...s.settings, abbreviations: { ...s.settings.abbreviations, [c.name]: c.code } },
          audiences: isNew ? [...s.audiences, ...starterAudiences(c.id)] : s.audiences,
        };
      }),
      createCampaign: () => {
        const s = get();
        const client = s.clients.find((c) => c.id === s.activeClientId) ?? s.clients[0];
        const y = 2027;
        const c: Campaign = {
          id: uid('cmp'), number: nextNumber(s.campaigns, CAMPAIGN_NUMBER_START), clientId: client.id, client: client.name, brand: client.brands[0] ?? '', name: '', code: '', year: y,
          objective: 'Notoriedade', funnel: ['Awareness'], themes: [],
          segmentation: { geo: ['Portugal Continental'], demo: [], behavioral: [], interests: [] }, audiences: { firstParty: [], thirdParty: [] },
          channels: [], platforms: [], budget: 0, start: `${y}-01-04`, end: `${y}-02-28`, status: 'Rascunho',
        };
        set({ campaigns: [...s.campaigns, c], activeCampaignId: c.id, page: 'campaign', campaignTab: 'general', filters: emptyFilters });
        setHash('campaign');
        return c.id;
      },
      updateCampaign: (id, patch) => set((s) => ({ campaigns: s.campaigns.map((c) => (c.id === id ? { ...c, ...patch } : c)) })),
      deleteCampaign: (id) => set((s) => {
        // the briefing documents of the campaign go too
        for (const f of s.campaigns.find((c) => c.id === id)?.brief?.files ?? []) void deleteFile(f.id);
        return {
        campaigns: s.campaigns.filter((c) => c.id !== id),
        lines: s.lines.filter((l) => l.campaignId !== id),
        activeCampaignId: s.activeCampaignId === id ? '' : s.activeCampaignId,
        page: s.activeCampaignId === id ? 'client-campaigns' : s.page,
      };
      }),
      duplicateCampaign: (id) => {
        const s = get();
        const src = s.campaigns.find((c) => c.id === id);
        if (!src) return '';
        const nid = uid('cmp');
        const copy: Campaign = { ...structuredClone(src), id: nid, number: nextNumber(s.campaigns, CAMPAIGN_NUMBER_START), name: src.name + ' (cópia)', code: src.code + '-C', status: 'Rascunho', brief: undefined, debrief: undefined, traffic: undefined, insights: undefined };
        // a copy is a new campaign: it gets its own briefing, debrief, trafficking and reporting
        const lines = s.lines.filter((l) => l.campaignId === id).map((l) => ({ ...structuredClone(l), id: uid('ln'), campaignId: nid, actual: undefined, prog: undefined }));
        set({ campaigns: [...s.campaigns, copy], lines: [...s.lines, ...lines] });
        return nid;
      },

      addLine: (campaignId, media = 'Digital') => {
        const c = get().campaigns.find((x) => x.id === campaignId);
        if (!c) return '';
        const s0 = get();
        const existing = s0.lines.filter((x) => x.campaignId === campaignId);
        // rotate through the campaign's planned platforms so each new insertion starts on the next one
        const nextPlatform = c.platforms.find((p) => !existing.some((x) => x.platform === p)) ?? c.platforms[existing.length % Math.max(1, c.platforms.length)];
        const l = stamp(newLine({ ...c, platforms: nextPlatform ? [nextPlatform] : c.platforms }, s0.settings, media), s0.currentUserId);
        set((s) => ({ lines: [...s.lines, l] }));
        return l.id;
      },
      // every edit is stamped with the user who made it
      updateLine: (id, patch) => set((s) => ({ lines: mapLines(s.lines, id, (l) => stamp(recalc({ ...l, ...patch }), s.currentUserId)) })),
      setMetric: (id, field, value) => set((s) => ({ lines: mapLines(s.lines, id, (l) => stamp(editValue(l, field, value), s.currentUserId)) })),
      toggleMetricMode: (id, field) => set((s) => ({ lines: mapLines(s.lines, id, (l) => stamp(toggleManual(l, field), s.currentUserId)) })),
      setBuyType: (id, b) => set((s) => ({ lines: mapLines(s.lines, id, (l) => stamp(changeBuyType(l, b), s.currentUserId)) })),
      applyBreakPlan: (id, plan, duration, discountPct) => set((s) => ({ lines: mapLines(s.lines, id, (l) => stamp(withBreakPlan({ ...l, duration: duration ?? l.duration }, plan, discountPct ?? l.values.discountPct ?? 0), s.currentUserId)) })),
      applyBroadcastPlan: (campaignId, media, plans, opts) => {
        const s = get();
        const c = s.campaigns.find((x) => x.id === campaignId);
        if (!c) return { created: 0, updated: 0 };
        let lines = [...s.lines];
        let created = 0, updated = 0;
        for (const p of plans) {
          const count = Object.values(p.plan.spots).reduce((a, n) => a + n, 0);
          const idx = lines.findIndex((l) => l.campaignId === campaignId && l.media === media && l.platform === p.station);
          if (idx < 0 && !count) continue;
          let base: PlanLine;
          if (idx >= 0) base = lines[idx];
          else {
            // a channel planned for the first time becomes a new insertion of the campaign
            const fresh = newLine(c, s.settings, media);
            const fmt = s.settings.taxonomy.formats.find((f) => f === `Spot ${opts.duration}s`) ?? fresh.format;
            const channel = media === 'TV' ? (/Notícias|CNN/.test(p.station) ? 'Cabo' : 'Generalista') : 'Nacional';
            base = { ...fresh, platform: p.station, supplier: p.supplier, channel, format: fmt, creatives: p.plan.copies?.map((c) => c.name) ?? [`Spot${opts.duration}s`] };
          }
          const next = stamp(withBreakPlan({ ...base, duration: opts.duration, start: opts.start, end: opts.end, creatives: p.plan.copies?.map((c) => c.name) ?? base.creatives }, count ? p.plan : { ...p.plan, spots: {} }, p.discount), s.currentUserId);
          if (idx >= 0) { lines[idx] = next; updated++; } else { lines = [...lines, next]; created++; }
        }
        const campaigns = opts.meta ? s.campaigns.map((x) => (x.id === campaignId ? { ...x, broadcast: { ...(x.broadcast ?? {}), [media]: opts.meta } } : x)) : s.campaigns;
        set({ lines, campaigns });
        return { created, updated };
      },
      duplicateLine: (id) => {
        const s = get();
        const i = s.lines.findIndex((l) => l.id === id);
        if (i < 0) return '';
        const copy = stamp({ ...structuredClone(s.lines[i]), id: uid('ln') }, s.currentUserId);
        const lines = [...s.lines];
        lines.splice(i + 1, 0, copy);
        set({ lines });
        return copy.id;
      },
      deleteLines: (ids) => set((s) => ({ lines: s.lines.filter((l) => !ids.includes(l.id)) })),

      issueOrders: (campaignId, lineIds, grouping) => {
        const s = get();
        const c = s.campaigns.find((x) => x.id === campaignId);
        const client = s.clients.find((x) => x.id === c?.clientId);
        if (!c || !client) return [];
        const ls = s.lines.filter((l) => l.campaignId === campaignId && lineIds.includes(l.id));
        const now = new Date().toISOString();
        const by = s.users.find((u) => u.id === s.currentUserId)?.name ?? '';
        let all = [...s.orders];
        const out: InsertionOrder[] = [];
        for (const g of orderGroups(ls, grouping)) {
          const net = g.reduce((a, l) => a + (l.values.net ?? 0), 0);
          const prev = sameOrder(all, campaignId, g);
          let o: InsertionOrder;
          if (prev) {
            const changed = prev.stamp !== lineStamp(g);
            o = changed
              ? { ...prev, version: prev.version + 1, net, stamp: lineStamp(g), status: 'Emitida', issuedAt: now, issuedBy: s.currentUserId, history: [...prev.history, { at: now, by, text: `Versão ${prev.version + 1} emitida (plano alterado)` }] }
              : { ...prev, history: [...prev.history, { at: now, by, text: `Exportada de novo (versão ${prev.version})` }] };
            all = all.map((x) => (x.id === prev.id ? o : x));
          } else {
            o = { id: 'op_' + Math.random().toString(36).slice(2, 10), ref: nextOrderRef(client, all, c.year), version: 1, clientId: client.id, campaignId, supplier: g[0].supplier, media: g[0].media, lineIds: g.map((l) => l.id), net, stamp: lineStamp(g), status: 'Emitida', poId: poFor(s.pos, c, g[0].media)?.id, issuedAt: now, issuedBy: s.currentUserId, history: [{ at: now, by, text: 'Emitida' }] };
            all = [...all, o];
          }
          out.push(o);
          // a format is only ever in one active OP: older OPs that held these formats are cancelled
          // (when fully replaced) or re-issued without them, so nothing is bought twice
          for (const other of all.filter((x) => x.id !== o.id && x.campaignId === campaignId && x.status !== 'Anulada' && x.lineIds.some((id) => o.lineIds.includes(id)))) {
            const rest = other.lineIds.filter((id) => !o.lineIds.includes(id));
            const restLines = rest.map((id) => s.lines.find((l) => l.id === id)).filter((l): l is PlanLine => !!l);
            const upd: InsertionOrder = rest.length
              ? { ...other, lineIds: rest, version: other.version + 1, net: restLines.reduce((a, l) => a + (l.values.net ?? 0), 0), stamp: lineStamp(restLines), status: 'Emitida', issuedAt: now, issuedBy: s.currentUserId, history: [...other.history, { at: now, by, text: `Versão ${other.version + 1}: ${other.lineIds.length - rest.length} formato(s) passaram para a ${o.ref}` }] }
              : { ...other, status: 'Anulada', history: [...other.history, { at: now, by, text: `Anulada: substituída pela ${o.ref}` }] };
            all = all.map((x) => (x.id === other.id ? upd : x));
            if (rest.length) out.push(upd);
          }
        }
        set({ orders: all });
        return out;
      },
      setOrderStatus: (id, status) => set((s) => {
        const by = s.users.find((u) => u.id === s.currentUserId)?.name ?? '';
        return { orders: s.orders.map((o) => (o.id === id ? { ...o, status, history: [...o.history, { at: new Date().toISOString(), by, text: status }] } : o)) };
      }),
      setSettings: (settings) => { if (denied(get())) return; set({ settings }); },
      importState: (d) => denied(get()) ? undefined : set((s) => {
        const n = ensureNumbers({ clients: d.clients ?? s.clients, campaigns: d.campaigns });
        const clients = n.clients;
        return {
          clients, campaigns: n.campaigns, lines: d.lines.map(recalc), settings: mergeSettings(d.settings),
          billing: d.billing ?? s.billing, tasks: d.tasks ?? s.tasks, pos: d.pos ?? s.pos, adopsValidated: d.adopsValidated ?? s.adopsValidated, pms: d.pms ?? s.pms, orders: d.orders ?? s.orders,
          negotiations: d.negotiations ? migrateNegotiations(d.negotiations, mergeSettings(d.settings).taxonomy.platforms, (m) => (m === 'TV' ? TV_STATIONS : RADIO_STATIONS)) : s.negotiations, audiences: d.audiences ?? s.audiences,
          users: d.users?.length ? d.users : s.users, currentUserId: d.users?.some((u) => u.id === s.currentUserId) || !d.users?.length ? s.currentUserId : d.users[0].id,
          activeClientId: d.campaigns[0]?.clientId ?? clients[0]?.id ?? '', activeCampaignId: '', page: 'client-dashboard', filters: emptyFilters,
        };
      }),
      resetDemo: () => { if (denied(get())) return; set({ ...initialData(), filters: emptyFilters, page: 'client-dashboard' }); },
    }),
    {
      // v3: smaller demo portfolio (3 clients, all-media campaigns)
      name: 'planwise-media-v3',
      storage: idbStorage(),
      // save the migrated/completed data once it has been read, so older data is upgraded on disk
      onRehydrateStorage: () => () => { setTimeout(() => useStore.setState({}), 0); },
      // data saved before numbering existed gets numbers on load
      merge: (persisted, current) => {
        // manual naming edits from older versions are discarded: namings are always generated
        const { overrides: _legacy, ...p } = (persisted ?? {}) as Partial<State> & { overrides?: unknown };
        const merged = ensureNumbers({ ...current, ...p } as State);
        // data saved before the 360º features: add the client files, fees and delivered figures
        merged.clients = withClientFile(merged.clients);
        if (p.lines?.length && !p.lines.some((l) => l.actual)) merged.lines = seedActuals(merged.lines);
        if (!p.billing) merged.billing = seedBillingRecords(merged.clients, merged.campaigns, merged.lines);
        if (!p.tasks) merged.tasks = seedTasks(merged.clients, merged.campaigns, merged.lines, merged.users, todayIso());
        merged.users = withSampleTeam(merged.users);
        if (!p.pos) merged.pos = samplePOs(merged.clients, merged.campaigns, merged.lines);
        if (!p.adopsValidated) merged.adopsValidated = {};
        if (!p.specs?.length) merged.specs = DEFAULT_SPECS;
        if (!p.pms) merged.pms = demoPMs(merged);
        if (!Array.isArray(p.orders)) merged.orders = [];
        merged.pmOpen = '';
        if (!merged.campaigns.some((c) => c.traffic)) merged.campaigns = withTraffic(merged.campaigns, merged.lines, merged.users);
        if (!spacesFor(merged.users.find((u) => u.id === merged.currentUserId)).some((x) => x.id === merged.space)) merged.space = 'clients';
        return { ...merged, negotiations: p.negotiations?.length ? migrateNegotiations(p.negotiations, mergeSettings(p.settings).taxonomy.platforms, (m) => (m === 'TV' ? TV_STATIONS : RADIO_STATIONS)) : current.negotiations, audiences: p.audiences?.length ? p.audiences : current.audiences, users: withSampleTeam(withAdmin(p.users?.length ? p.users : current.users)).map((u) => (u.role === 'Negociação' ? { ...u, role: 'Value' as const } : u)), currentUserId: p.currentUserId ?? current.currentUserId, settings: mergeSettings(p.settings) };
      },
      partialize: (s) => ({
        negotiations: s.negotiations, audiences: s.audiences, users: s.users, currentUserId: s.currentUserId,
        clients: s.clients, campaigns: s.campaigns, lines: s.lines, settings: s.settings, billing: s.billing, tasks: s.tasks, pos: s.pos, adopsValidated: s.adopsValidated, space: s.space, pms: s.pms, orders: s.orders, specs: s.specs,
        activeClientId: s.activeClientId, activeCampaignId: s.activeCampaignId,
      }) as unknown as State,
    },
  ),
);

export const applyFilters = (lines: PlanLine[], f: Filters) => lines.filter((l) =>
  (!f.media.length || f.media.includes(l.media)) &&
  (!f.channel.length || f.channel.includes(l.channel)) &&
  (!f.platform.length || f.platform.includes(l.platform)) &&
  (!f.campaignType.length || f.campaignType.includes(l.campaignType)));

/** Active campaign and its insertions. */
export function useActive() {
  const campaigns = useStore((s) => s.campaigns);
  const id = useStore((s) => s.activeCampaignId);
  const allLines = useStore((s) => s.lines);
  const filters = useStore((s) => s.filters);
  const campaign = campaigns.find((c) => c.id === id);
  const lines = useMemo(() => allLines.filter((l) => l.campaignId === id), [allLines, id]);
  const filtered = useMemo(() => applyFilters(lines, filters), [lines, filters]);
  return { campaign, lines, filtered, filters };
}

/** Active client, its campaigns and every insertion in them. */
export function useClient() {
  const clients = useStore((s) => s.clients);
  const id = useStore((s) => s.activeClientId);
  const allCampaigns = useStore((s) => s.campaigns);
  const allLines = useStore((s) => s.lines);
  const client = clients.find((c) => c.id === id) ?? clients[0];
  const campaigns = useMemo(() => allCampaigns.filter((c) => c.clientId === client?.id), [allCampaigns, client]);
  const lines = useMemo(() => {
    const ids = new Set(campaigns.map((c) => c.id));
    return allLines.filter((l) => ids.has(l.campaignId));
  }, [campaigns, allLines]);
  return { client, campaigns, lines };
}

// Every page belongs to a tool: whatever opens a page (a link, the search, a button) also moves to its tool.
useStore.subscribe((s, prev) => {
  if (s.page === prev.page) return;
  const space = spaceForPage(s.page, s.space);
  if (space !== s.space) useStore.setState({ space });
});
