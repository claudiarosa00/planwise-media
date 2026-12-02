// Canonical data model. Every integration (Digital2020, 360, Yumi, file import/export)
// maps to and from these types, so the UI never depends on an external system's shape.

export type FunnelStage = 'Awareness' | 'Consideration' | 'Conversion' | 'Loyalty';
export type CampaignType = 'Branding' | 'Performance';
export type BuyType = 'CPM' | 'vCPM' | 'CPC' | 'CPV' | 'CPCV' | 'CPL' | 'CPA' | 'CPP' | 'Por inserção' | 'Flat Fee';
export type CampaignStatus = 'Rascunho' | 'Em aprovação' | 'Aprovada' | 'Em curso' | 'Terminada';

/** Metrics and cost fields handled by the calculation engine. */
export type MetricKey =
  | 'gross' | 'discountPct' | 'net' | 'techCost' | 'otherCost' | 'total'
  | 'impressions' | 'reach' | 'frequency' | 'clicks' | 'views' | 'leads' | 'conversions'
  | 'ctr' | 'vtr' | 'cvr' | 'cpm' | 'cpc' | 'cpv' | 'cpl' | 'cpa'
  // offline media (TV, Rádio, Imprensa, Exterior, Cinema)
  | 'grp' | 'cpp' | 'reachPct' | 'insertions' | 'unitPrice';

export type MetricValues = Partial<Record<MetricKey, number>>;

export interface Segmentation {
  geo: string[];
  demo: string[];
  behavioral: string[];
  interests: string[];
}

export interface Client {
  id: string;
  /** Client number (unique, sequential). */
  number: number;
  name: string;
  code: string; // short code used in namings
  sector: string;
  brands: string[];
  // ---- client file (ficha de cliente): billing data, contacts and fees ----
  legalName?: string;
  nif?: string;
  billingAddress?: string;
  billingEmail?: string;
  /** Payment terms in days. */
  paymentDays?: number;
  /** Invoices need the client's purchase order number. */
  poRequired?: boolean;
  /** Agency person responsible for the client. */
  accountOwnerId?: string;
  contractStart?: string;
  contractEnd?: string;
  contacts?: ClientContact[];
  costCenters?: CostCenter[];
  fees?: FeeRule[];
  clientNotes?: string;
  /** Last change to the client file. */
  fileUpdatedAt?: string;
  fileUpdatedBy?: string;
}

export interface ClientContact { id: string; name: string; role: string; email: string; phone?: string }

/**
 * How the agency is paid by the client.
 * - commission: % of the net media of the chosen media (all media when empty), billed monthly with the media
 * - techPct: % of the technology / other costs (ad serving, verification…)
 * - retainer: fixed amount per month while the fee is valid
 * - campaign: fixed amount per campaign, billed in the month the campaign starts
 */
export type FeeKind = 'commission' | 'techPct' | 'retainer' | 'campaign';

export interface FeeRule {
  id: string;
  kind: FeeKind;
  label: string;
  pct?: number;
  amount?: number;
  media?: string[];
  start?: string;
  end?: string;
}

/** Delivered (real) figures of an insertion, entered while the campaign runs. */
export type ProgStatus = 'Por configurar' | 'Deal pedido' | 'Em configuração' | 'Live' | 'Pausado' | 'Terminado';
export interface ProgrammaticInfo { dealType?: 'Open auction' | 'PMP' | 'PG'; dealId?: string; seat?: string; status?: ProgStatus; note?: string }

export interface LineActuals {
  spend?: number;
  impressions?: number;
  clicks?: number;
  views?: number;
  leads?: number;
  conversions?: number;
  grp?: number;
  insertions?: number;
  updatedAt?: string;
  updatedBy?: string;
}

export type BillingStatus = 'Por faturar' | 'Faturado' | 'Pago';

/** Status of one billing item (items themselves are computed from the plan and the client's fees). */
export interface BillingRecord { status: Exclude<BillingStatus, 'Por faturar'>; invoice?: string; date?: string; by?: string; /** Purchase order the item is invoiced against. */ poId?: string }

/** Cost centre of a client (some clients split invoices by cost centre). */
export interface CostCenter { id: string; code: string; name: string }

export type POStatus = 'Pedida ao cliente' | 'Recebida' | 'Fechada' | 'Anulada';

/**
 * Purchase order (pedido de compra). The client sends its own PO number; on our side every PO
 * follows one rule: a sequential reference (PO-CLIENTE-ANO-NNN) and a name built from the client,
 * campaign, media and period, so everyone creates them the same way.
 */
export interface PurchaseOrder {
  id: string;
  clientId: string;
  ref: string;
  name: string;
  clientPoNumber?: string;
  campaignId?: string;
  media: string[];
  costCenterId?: string;
  amount: number;
  validFrom: string;
  validTo: string;
  status: POStatus;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

/** Trafficking of the digital part of a campaign by the Programmatic & AdOps team. */
export type TrafficStatus = 'Em planeamento' | 'Para trafficar' | 'Em trafficking' | 'Live' | 'Terminada';
export interface TrafficInfo {
  status: TrafficStatus;
  assigneeId?: string;
  requestedAt?: string;
  requestedBy?: string;
  liveAt?: string;
  materialsReceived?: boolean;
  notes?: string;
  /** Digital insertions already implemented in the platforms. */
  doneLineIds?: string[];
  log: { at: string; by: string; text: string }[];
}

export interface Campaign {
  id: string;
  clientId: string;
  client: string; // client display name (kept in sync with Client.name)
  /** Campaign number (unique across the agency, sequential). */
  number: number;
  brand: string;
  name: string;
  code: string; // short code used in namings
  year: number;
  /** @deprecated Branding/Performance is chosen per insertion (PlanLine.campaignType). Kept only for imported legacy data. */
  type?: CampaignType;
  objective: string;
  funnel: FunnelStage[];
  themes: string[];
  segmentation: Segmentation;
  audiences: { firstParty: string[]; thirdParty: string[] };
  channels: string[];
  platforms: string[];
  budget: number;
  start: string; // ISO date
  end: string;
  status: CampaignStatus;
  notes?: string;
  /** Written rationale of the plan (shown in the executive view and the Excel export). */
  rationale?: string;
  /** TV / radio plan setup (name, target, channels, negotiations, spots). */
  broadcast?: Partial<Record<'TV' | 'Rádio', BroadcastPlanMeta>>;
  /** Default landing page used to build UTMs. */
  landingUrl?: string;
  /** Free-text insights on the campaign's performance (reporting), overall and per medium. */
  insights?: ReportInsights;
  /** Digital trafficking by Programmatic & AdOps. */
  traffic?: TrafficInfo;
  /** 1 · Briefing received from the client. */
  brief?: CampaignBrief;
  /** 2 · Debrief: the agency's answer to the briefing, approved by the client. */
  debrief?: CampaignDebrief;
}

export interface BriefFile { id: string; name: string; size: number; type: string; at: string; by?: string }
/** The client's briefing: the documents received and the standard fields every brief must answer. */
export interface CampaignBrief {
  receivedAt?: string; from?: string;
  /** Context and business challenge. */
  text?: string;
  objectives?: string; kpis?: string; target?: string; message?: string; geography?: string;
  periodStart?: string; periodEnd?: string; budget?: number;
  mediaIn?: string; mediaOut?: string; mandatories?: string; competitors?: string; assets?: string;
  /** Date the client expects the plan. */
  deadline?: string; approver?: string;
  files?: BriefFile[];
}
export interface CampaignDebrief { text?: string; sentAt?: string; approvedAt?: string; by?: string }

export interface ReportInsights { general?: string; media?: Record<string, string>; updatedAt?: string; updatedBy?: string }

export type AudienceType = 'Broad' | 'Interesses' | 'Contextual' | 'Remarketing' | 'Lookalike' | 'CRM / 1st party' | '3rd party data';

/** A saved, client-specific audience. Its name is generated by domain/segmentation.ts. */
export interface Audience {
  id: string;
  clientId: string;
  type: AudienceType;
  source: string;
  detail: string;
  windowDays?: number;
  lookalikePct?: number;
  seedId?: string;
  name: string;
  createdBy?: string;
  createdAt?: string;
}

/** Structured segmentation of a digital insertion. */
export interface Targeting {
  ageMin: number;
  ageMax: number;
  gender: 'Todos' | 'Homens' | 'Mulheres';
  classes: string[];
  geo: string[];
  audienceType: AudienceType;
  audienceIds: string[];
}

/** A spot (copy) of the campaign: name and length. */
export interface SpotCopy { id: string; name: string; duration: number }

/** Setup of a campaign's TV or radio plan, made before choosing breaks. */
export interface BroadcastPlanMeta {
  name: string;
  target: string;
  stations: string[];
  /** channel/station → negotiation id chosen for this plan */
  negotiationIds: Record<string, string>;
  copies: SpotCopy[];
  start: string;
  end: string;
  /** Breaks chosen in the ranking (rows of the calendar). */
  shortlist?: string[];
}

export interface BreakPlan {
  target: string;
  /** Key: `${breakId}|${YYYY-MM-DD}|${copyId}` (older plans: without copy) → number of spots. */
  spots: Record<string, number>;
  copies?: SpotCopy[];
  /** Negotiated bonus GRPs, as % of paid GRPs. */
  bonusPct?: number;
  /** Share of spots bought in preferred positions (first/last in break), and the surcharge charged for them. */
  prefPct?: number;
  prefSurcharge?: number;
  /** Negotiation applied when the plan was made. */
  negotiationId?: string;
}

export type NegotiationStatus = 'Em negociação' | 'Proposta enviada' | 'Fechado';

/** Annual agreement for one TV channel or one radio station (per client and year). */
export interface Negotiation {
  id: string;
  clientId: string;
  year: number;
  media: 'TV' | 'Rádio';
  /** TV channel or radio station the agreement is for (e.g. SIC, RFM). */
  station: string;
  /** Group that sells the channel/station (e.g. Impresa), derived from the station. */
  supplier: string;
  status: NegotiationStatus;
  baseDiscount: number; // % off rate card (default when no daypart value is set)
  /** Discount per daypart for this channel/station, keyed by station then daypart. */
  discountMatrix?: Record<string, Record<string, number>>;
  tiers: { minGross: number; extraDiscount: number }[]; // extra discount when annual gross reaches a level
  bonusPct: number; // free GRPs as % of paid GRPs
  cppGuaranteed?: number; // € per GRP, net
  target: string;
  commitment: number; // annual net investment committed (€)
  minSharePct?: number; // minimum share of the client's investment in that medium
  positionSurchargePct: number; // surcharge for preferred positions
  notes: string;
  log: { at: string; by?: string; text: string }[];
}

export interface PlanLine {
  id: string;
  campaignId: string;
  media: string;
  channel: string;
  supplier: string;
  platform: string;
  format: string;
  funnel: FunnelStage;
  objective: string;
  buyType: BuyType;
  campaignType: CampaignType;
  theme: string;
  /** Editorial themes of this format; each theme becomes its own ad and UTM (utm_content). */
  themes?: string[];
  /** Landing page for this insertion (falls back to the campaign's). */
  landingUrl?: string;
  segments: string[]; // each segment becomes an Ad Group / Ad Set
  audienceType: string;
  targeting?: Targeting;
  creatives: string[]; // each creative × version becomes an Ad
  versions: number;
  start: string;
  end: string;
  notes: string;
  /** Offline media: spot length in seconds (TV, Rádio, Cinema). */
  duration?: number;
  /** Offline media: programme/daypart, section/position, location/circuit… */
  placement?: string;
  /** TV/Radio: spots placed break by break (Yumi-style). Key: `${breakId}|${YYYY-MM-DD}` → number of spots. */
  breakPlan?: BreakPlan;
  /** Delivered figures (acompanhamento). */
  actual?: LineActuals;
  /** Programmatic buying (DSP): deal and setup. */
  prog?: ProgrammaticInfo;
  /** Collaboration: who changed this insertion last. */
  updatedBy?: string;
  updatedAt?: string;
  /** Stored values. Fields listed in `manual` are user inputs; the rest are recalculated. */
  values: MetricValues;
  manual: MetricKey[];
}

// ---------- Naming ----------

/** Digital: campaign › ad group › ad. Offline media: insertion (order) › piece (spot / creative). */
export type NamingLevel = 'campaign' | 'adgroup' | 'ad' | 'offline' | 'offlinePiece';

export type NamingField =
  | 'client' | 'brand' | 'campaign' | 'campaignNumber' | 'year' | 'quarter' | 'media' | 'channel' | 'supplier'
  | 'platform' | 'objective' | 'funnel' | 'buyType' | 'campaignType' | 'theme' | 'segment'
  | 'audienceType' | 'format' | 'creative' | 'version' | 'startMonth' | 'endMonth' | 'placement' | 'duration' | 'utmSource' | 'utmMedium' | 'free';

export interface NamingToken {
  id: string;
  field: NamingField;
  /** For `free` tokens: the literal text. */
  text?: string;
  /** Use the abbreviation dictionary for this token. */
  abbreviate: boolean;
}

export interface NamingTemplate {
  level: NamingLevel;
  tokens: NamingToken[];
  separator: string;
  casing: 'upper' | 'lower' | 'asis';
  spaceReplacement: string;
  maxLength: number;
}

export interface NamingNode {
  id: string; // stable id
  level: NamingLevel;
  parentId?: string;
  lineIds: string[];
  generated: string;
  context: Partial<Record<NamingField, string>>;
}

export interface NamingIssue {
  nodeId: string;
  severity: 'error' | 'warning';
  message: string;
}

// ---------- Settings ----------

export interface Taxonomy {
  media: string[];
  channels: Record<string, string[]>; // media -> channels
  suppliers: string[];
  platforms: Record<string, string[]>; // supplier -> platforms/publishers
  formats: string[];
  objectives: string[];
  themes: string[];
  buyTypes: BuyType[];
  segments: string[];
}

export interface Benchmark {
  platform: string;
  cpm?: number;
  ctr?: number;
  vtr?: number;
  cvr?: number;
}

export type UserRole = 'Media planner' | 'Account' | 'Team Leader' | 'Value' | 'Negociação' | 'Research' | 'Programmatic & AdOps' | 'Financeiro' | 'Direção' | 'Equipa IT';

/** Agency teams; each has its own space in the platform. */
export type Team = 'Media' | 'AdOps' | 'Value' | 'Finance' | 'IT' | 'Direção';

/** admin: the IT team, who own the platform structure (clients, naming/UTM rules, lists, formulas, team). user: everyone else (campaigns, insertions, negotiations, audiences). */
export type AccessLevel = 'admin' | 'user';

export interface User {
  id: string;
  name: string;
  role?: UserRole;
  access?: AccessLevel;
  initials: string;
  /** Media this person usually plans (informative; everyone can edit every medium). */
  media: string[];
}

export type UtmParam = 'utm_source' | 'utm_medium' | 'utm_campaign' | 'utm_content' | 'utm_term' | 'utm_id';

export interface UtmConfig {
  params: Record<UtmParam, NamingTemplate>;
  /** platform → utm_source value */
  sourceMap: Record<string, string>;
  /** channel → utm_medium value */
  mediumMap: Record<string, string>;
}

export interface Settings {
  agency: string;
  utm: UtmConfig;
  taxonomy: Taxonomy;
  abbreviations: Record<string, string>;
  templates: Record<NamingLevel, NamingTemplate>;
  benchmarks: Benchmark[];
  /** External tools linked inside the platform (set by IT). */
  integrations?: { csbuilderUrl?: string; csbuilderName?: string };
}

export interface Filters {
  year: string[];
  status: string[];
  media: string[];
  channel: string[];
  platform: string[];
  campaignType: CampaignType[];
}

// ---------- Campaign management (tasks) ----------

export type TaskStatus = 'A fazer' | 'Em curso' | 'Em revisão' | 'Concluído';
export type TaskPriority = 'Baixa' | 'Média' | 'Alta' | 'Urgente';
export type TaskType = 'Briefing' | 'Planeamento' | 'Aprovação' | 'Negociação' | 'Criatividades' | 'Implementação' | 'Otimização' | 'Reporting' | 'Faturação' | 'Outro';

export interface TaskComment { id: string; by: string; at: string; text: string }
export interface ChecklistItem { id: string; text: string; done: boolean }

export interface Task {
  id: string;
  /** Sequential key shown like Jira (e.g. GVL-12). */
  key: string;
  clientId: string;
  campaignId?: string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  type: TaskType;
  media?: string;
  assigneeId?: string;
  start?: string;
  due?: string;
  checklist: ChecklistItem[];
  comments: TaskComment[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  /** Order inside its status column. */
  order: number;
}
