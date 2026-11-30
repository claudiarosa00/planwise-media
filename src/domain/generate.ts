import type { BuyType, Campaign, CampaignStatus, Client, FunnelStage, MetricValues, PlanLine } from './types';
import { mk, sampleCampaigns, sampleLines, type LineSeed } from './sampleData';
import { suggestBreakPlan } from './audiences';
import { withBreakPlan } from './breakPlan';
import { ensureNumbers } from './numbering';

/**
 * Demo portfolio: 8 fictional clients with ~1,200 campaigns between 2024 and 2027,
 * generated with a seeded random generator so every first load looks the same.
 */

export const CLIENTS: Client[] = [
  { id: 'cli_vela', number: 0, name: 'Grupo Vela', code: 'GVL', sector: 'Telecomunicações', brands: ['Vela Mobile', 'Vela Fibra', 'Vela Empresas'] },
  { id: 'cli_nortiva', number: 0, name: 'Nortiva Seguros', code: 'NTV', sector: 'Seguros', brands: ['Nortiva Auto', 'Nortiva Saúde', 'Nortiva Casa'] },
  { id: 'cli_fresko', number: 0, name: 'Fresko Alimentar', code: 'FRK', sector: 'Alimentar', brands: ['Fresko', 'Fresko Bio'] },
];

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Arch = Omit<LineSeed, 'segments' | 'creatives' | 'start' | 'end' | 'v' | 'audienceType' | 'theme'> & {
  v: (r: () => number) => MetricValues; weight: { Branding: number; Performance: number }; audienceType: LineSeed['audienceType']; creatives: string[];
};

const between = (r: () => number, a: number, b: number) => a + (b - a) * r();
const ARCH: Arch[] = [
  { media: 'Digital', channel: 'Social', supplier: 'Meta', platform: 'Facebook & Instagram', format: 'Reels Video 15s', funnel: 'Awareness', objective: 'Alcance', buyType: 'CPM', audienceType: 'Broad', creatives: ['Hero15s', 'Cutdown6s'],
    v: (r) => ({ discountPct: 12, cpm: between(r, 2.5, 4), ctr: between(r, 0.4, 0.9), vtr: between(r, 18, 30), frequency: between(r, 2, 4) }), weight: { Branding: 5, Performance: 1 } },
  { media: 'Digital', channel: 'Social', supplier: 'Meta', platform: 'Facebook & Instagram', format: 'Feed Carrossel', funnel: 'Consideration', objective: 'Tráfego', buyType: 'CPC', audienceType: '3rd Party', creatives: ['Carrossel-A', 'Carrossel-B'],
    v: (r) => ({ discountPct: 12, cpc: between(r, 0.3, 0.6), ctr: between(r, 0.8, 1.5), cvr: between(r, 1.5, 4) }), weight: { Branding: 2, Performance: 3 } },
  { media: 'Digital', channel: 'Social', supplier: 'Meta', platform: 'Facebook & Instagram', format: 'Lead Ads', funnel: 'Conversion', objective: 'Geração de leads', buyType: 'CPL', campaignType: 'Performance', audienceType: '1st Party', creatives: ['Form-Lead'],
    v: (r) => ({ discountPct: 12, cpl: between(r, 5, 14), cvr: between(r, 6, 11), ctr: between(r, 0.8, 1.4) }), weight: { Branding: 0, Performance: 4 } },
  { media: 'Digital', channel: 'Social', supplier: 'TikTok', platform: 'TikTok', format: 'In-Feed Video', funnel: 'Consideration', objective: 'Visualizações de vídeo', buyType: 'CPV', audienceType: 'Broad', creatives: ['Creator-1', 'Creator-2'],
    v: (r) => ({ discountPct: 10, cpv: between(r, 0.012, 0.025), vtr: between(r, 12, 20), frequency: between(r, 1.8, 3) }), weight: { Branding: 3, Performance: 1 } },
  { media: 'Digital', channel: 'Online Video', supplier: 'Google', platform: 'YouTube', format: 'Bumper 6s', funnel: 'Awareness', objective: 'Alcance', buyType: 'CPM', audienceType: 'Contextual', creatives: ['Cutdown6s'],
    v: (r) => ({ discountPct: 15, cpm: between(r, 4.5, 7), ctr: between(r, 0.1, 0.2), vtr: between(r, 88, 96), frequency: between(r, 2.5, 4) }), weight: { Branding: 4, Performance: 0 } },
  { media: 'Digital', channel: 'Online Video', supplier: 'Google', platform: 'YouTube', format: 'In-Stream Skippable 20s', funnel: 'Consideration', objective: 'Visualizações de vídeo', buyType: 'CPV', audienceType: '3rd Party', creatives: ['Hero20s'],
    v: (r) => ({ discountPct: 15, cpv: between(r, 0.025, 0.045), vtr: between(r, 25, 38), frequency: between(r, 1.6, 2.6) }), weight: { Branding: 3, Performance: 1 } },
  { media: 'Digital', channel: 'Search', supplier: 'Google', platform: 'Google Search', format: 'Search Text Ads', funnel: 'Conversion', objective: 'Vendas', buyType: 'CPC', campaignType: 'Performance', audienceType: 'Broad', creatives: ['RSA-1', 'RSA-2'],
    v: (r) => ({ discountPct: 0, cpc: between(r, 0.3, 1.4), ctr: between(r, 4, 12), cvr: between(r, 2.5, 7) }), weight: { Branding: 1, Performance: 6 } },
  { media: 'Digital', channel: 'Search', supplier: 'Google', platform: 'Performance Max', format: 'Responsive Display', funnel: 'Conversion', objective: 'Vendas', buyType: 'CPA', campaignType: 'Performance', audienceType: '1st Party', creatives: ['PMax-Asset'],
    v: (r) => ({ discountPct: 0, cpa: between(r, 18, 60), cvr: between(r, 1.5, 4), ctr: between(r, 0.6, 1.4) }), weight: { Branding: 0, Performance: 3 } },
  { media: 'Digital', channel: 'Programmatic', supplier: 'Google', platform: 'DV360', format: 'Display Rich Media', funnel: 'Awareness', objective: 'Notoriedade', buyType: 'CPM', audienceType: '3rd Party', creatives: ['Rich-1', 'MPU-Static'],
    v: (r) => ({ discountPct: 8, cpm: between(r, 3.5, 5.5), ctr: between(r, 0.1, 0.25), frequency: between(r, 3, 5), techCost: Math.round(between(r, 400, 2000)) }), weight: { Branding: 3, Performance: 1 } },
  { media: 'Digital', channel: 'Programmatic', supplier: 'Google', platform: 'DV360', format: 'CTV Spot 20s', funnel: 'Awareness', objective: 'Alcance', buyType: 'CPM', audienceType: 'Broad', creatives: ['Hero20s'],
    v: (r) => ({ discountPct: 8, cpm: between(r, 18, 26), vtr: between(r, 90, 96), frequency: between(r, 2, 3.5) }), weight: { Branding: 2, Performance: 0 } },
  { media: 'Digital', channel: 'Publishers', supplier: 'Impresa', platform: 'Expresso', format: 'Branded Content', funnel: 'Consideration', objective: 'Interação', buyType: 'Flat Fee', audienceType: 'Contextual', creatives: ['Artigo'],
    v: (r) => ({ discountPct: 20, impressions: Math.round(between(r, 200000, 600000)), ctr: between(r, 0.5, 1), frequency: 1.5, otherCost: Math.round(between(r, 1000, 3000)) }), weight: { Branding: 1, Performance: 0 } },
  { media: 'Digital', channel: 'Publishers', supplier: 'MEO / Altice', platform: 'SAPO', format: 'Homepage Takeover', funnel: 'Awareness', objective: 'Notoriedade', buyType: 'Flat Fee', audienceType: 'Broad', creatives: ['HPTO'],
    v: (r) => ({ discountPct: 15, impressions: Math.round(between(r, 1500000, 3000000)), ctr: between(r, 0.15, 0.3), frequency: 1.6 }), weight: { Branding: 1, Performance: 0 } },
  { media: 'Digital', channel: 'Digital Audio', supplier: 'Spotify', platform: 'Spotify', format: 'Audio Ad 30s', funnel: 'Awareness', objective: 'Alcance', buyType: 'CPM', audienceType: 'Broad', creatives: ['Audio30'],
    v: (r) => ({ discountPct: 10, cpm: between(r, 10, 13), ctr: between(r, 0.08, 0.15), frequency: between(r, 2.5, 3.5) }), weight: { Branding: 1.5, Performance: 0 } },
  { media: 'Digital', channel: 'Social', supplier: 'LinkedIn', platform: 'LinkedIn', format: 'Feed Carrossel', funnel: 'Consideration', objective: 'Geração de leads', buyType: 'CPC', audienceType: '3rd Party', creatives: ['B2B-Carrossel'],
    v: (r) => ({ discountPct: 5, cpc: between(r, 2.5, 5), ctr: between(r, 0.4, 0.8), cvr: between(r, 5, 10) }), weight: { Branding: 0.5, Performance: 1 } },
  { media: 'Exterior', channel: 'DOOH', supplier: 'Dreammedia', platform: 'Rede DOOH Lisboa/Porto', format: 'DOOH Spot 10s', funnel: 'Awareness', objective: 'Notoriedade', buyType: 'CPM', audienceType: 'Contextual', creatives: ['DOOH10s'],
    v: (r) => ({ discountPct: 25, cpm: between(r, 6, 9), vtr: 100, frequency: between(r, 4, 6) }), weight: { Branding: 1.2, Performance: 0 } },
];

ARCH.push(
  { media: 'TV', channel: 'Generalista', supplier: 'Impresa', platform: 'SIC', format: 'Spot 30s', funnel: 'Awareness', objective: 'Notoriedade', buyType: 'CPP', audienceType: 'Broad', creatives: [],
    v: (r) => ({ discountPct: 78, cpp: between(r, 360, 460), reachPct: between(r, 40, 65) }), weight: { Branding: 1.5, Performance: 0 } },
  { media: 'Rádio', channel: 'Nacional', supplier: 'Grupo Renascença', platform: 'RFM', format: 'Spot 20s', funnel: 'Awareness', objective: 'Alcance', buyType: 'Por inserção', audienceType: 'Broad', creatives: [],
    v: (r) => ({ discountPct: 50, unitPrice: between(r, 140, 210) }), weight: { Branding: 1, Performance: 0.3 } },
  { media: 'Exterior', channel: 'Mupis', supplier: 'JCDecaux', platform: 'Rede Mupis Lisboa', format: 'Mupi 120x176', funnel: 'Awareness', objective: 'Notoriedade', buyType: 'Por inserção', audienceType: 'Broad', creatives: [],
    v: (r) => ({ discountPct: 35, unitPrice: between(r, 75, 100) }), weight: { Branding: 1, Performance: 0 } },
);

const SEGMENTS = ['Adultos 25-44', 'Adultos 18-34', 'Jovens 18-24', 'Famílias com filhos', 'Tech enthusiasts', 'Clientes atuais (CRM)', 'Lookalike CRM 3%', 'Retargeting site 30d', 'Lisboa & Porto', 'Nacional', 'Decisores PME'];
const THEMES = ['Tecnologia', 'Lifestyle', 'Desporto', 'Atualidade', 'Entretenimento', 'Música', 'Economia', 'Família'];



/**
 * Small demo portfolio: 3 clients and a handful of campaigns, each planned across all
 * media (Digital, TV, Rádio, Imprensa, Exterior, Cinema). TV and radio are planned by breaks.
 */
interface CampaignSpec {
  clientId: string; brand: string; name: string; code: string; objective: string; funnel: FunnelStage[]; budget: number;
  start: string; end: string; status: CampaignStatus; tv: string[]; radio: string[]; press: string; outdoor: string; cinema: boolean; digital: number; perf: boolean;
  /** Several spots per channel, two themes per format and extra press/outdoor insertions. */
  big?: boolean;
}

const SPECS: CampaignSpec[] = [
  // a large campaign running now: every medium, several spots, themes and formats (used to demo reporting)
  { clientId: 'cli_vela', brand: 'Vela Empresas', name: 'Vela Empresas Natal 2026', code: 'NAT26', objective: 'Notoriedade', funnel: ['Awareness', 'Consideration', 'Conversion'], budget: 720000,
    start: '2026-11-16', end: '2026-12-31', status: 'Em curso', tv: ['SIC', 'TVI', 'RTP1'], radio: ['TSF', 'RFM', 'Rádio Comercial'], press: 'JN', outdoor: 'Rede Mupis Porto', cinema: true, digital: 10, perf: true, big: true },
  { clientId: 'cli_nortiva', brand: 'Nortiva Auto', name: 'Seguro Auto Primavera 2027', code: 'AUTO27', objective: 'Geração de leads', funnel: ['Awareness', 'Consideration', 'Conversion'], budget: 380000,
    start: '2027-03-15', end: '2027-05-15', status: 'Aprovada', tv: ['TVI', 'SIC', 'CNN Portugal'], radio: ['Rádio Comercial', 'RFM'], press: 'Expresso', outdoor: 'Abrigos Nacional', cinema: true, digital: 5, perf: true },
  { clientId: 'cli_nortiva', brand: 'Nortiva Saúde', name: 'Nortiva Saúde Institucional 2026', code: 'SAUDE26', objective: 'Notoriedade', funnel: ['Awareness'], budget: 210000,
    start: '2026-09-21', end: '2026-11-15', status: 'Terminada', tv: ['RTP1', 'SIC'], radio: ['Renascença'], press: 'DN', outdoor: 'Rede Mupis Lisboa', cinema: false, digital: 3, perf: false },
  { clientId: 'cli_fresko', brand: 'Fresko', name: 'Fresko Verão 2027', code: 'VER27', objective: 'Alcance', funnel: ['Awareness', 'Consideration'], budget: 320000,
    start: '2027-06-01', end: '2027-07-31', status: 'Em aprovação', tv: ['SIC', 'TVI'], radio: ['RFM', 'Mega Hits'], press: 'JN', outdoor: 'Outdoors Nacional', cinema: true, digital: 4, perf: false },
  { clientId: 'cli_fresko', brand: 'Fresko Bio', name: 'Lançamento Fresko Bio', code: 'BIO27', objective: 'Notoriedade', funnel: ['Awareness', 'Consideration', 'Conversion'], budget: 180000,
    start: '2027-02-01', end: '2027-03-15', status: 'Rascunho', tv: ['TVI'], radio: ['Rádio Comercial'], press: 'Expresso', outdoor: 'Rede Mupis Lisboa', cinema: false, digital: 4, perf: true },
];

const SUPPLIER: Record<string, string> = {
  SIC: 'Impresa', 'SIC Notícias': 'Impresa', TVI: 'Media Capital', 'CNN Portugal': 'Media Capital', RTP1: 'RTP', RFM: 'Grupo Renascença', Renascença: 'Grupo Renascença', 'Mega Hits': 'Grupo Renascença',
  'Rádio Comercial': 'Media Capital', 'Antena 1': 'RTP', TSF: 'Global Media', JN: 'Global Media', DN: 'Global Media', Expresso: 'Impresa', 'Rede Mupis Lisboa': 'JCDecaux', 'Rede Mupis Porto': 'JCDecaux',
  'Abrigos Nacional': 'JCDecaux', 'Outdoors Nacional': 'Dreammedia', 'Rede DOOH Lisboa/Porto': 'Dreammedia',
};

export function generatePortfolio() {
  const r = mulberry32(20261129);
  const campaigns: Campaign[] = [...sampleCampaigns];
  const lines: PlanLine[] = [...sampleLines, ...extraVelaLines()];
  SPECS.forEach((sp, i) => {
    const client = CLIENTS.find((c) => c.id === sp.clientId)!;
    const id = `cmp_${client.code.toLowerCase()}_${i}`;
    const out: PlanLine[] = [];
    const share = (pct: number) => sp.budget * pct;
    // Digital
    const pool = ARCH.filter((a) => a.media === 'Digital' && (sp.perf || !a.campaignType));
    for (let k = 0; k < sp.digital; k++) {
      const a = pool[(k * 3 + i) % pool.length];
      const v = a.v(r);
      const gross = Math.round(share(0.3 / sp.digital) / (1 - (v.discountPct ?? 0) / 100) / 100) * 100;
      out.push(mk(id, { media: a.media, channel: a.channel, supplier: a.supplier, platform: a.platform, format: a.format, funnel: a.funnel, objective: a.objective,
        buyType: a.buyType as BuyType, campaignType: a.campaignType ?? 'Branding', theme: THEMES[(i + k) % THEMES.length], segments: sp.big ? [SEGMENTS[(i + k) % SEGMENTS.length], SEGMENTS[(i + k + 4) % SEGMENTS.length]] : [SEGMENTS[(i + k) % SEGMENTS.length]],
        audienceType: a.audienceType, creatives: sp.big ? [...a.creatives, ...a.creatives.map((c) => `${c}-Oferta`)] : a.creatives, start: sp.start, end: sp.end, v: { ...v, gross },
        ...(sp.big ? { themes: [THEMES[(i + k) % THEMES.length], THEMES[(i + k + 3) % THEMES.length]] } : {}) }));
    }
    // TV and radio: one insertion per channel, planned by breaks
    const broadcast = (media: 'TV' | 'Rádio', stations: string[], pct: number) => stations.forEach((st, k) => {
      const dur = media === 'TV' ? (k === 0 ? 30 : 20) : 20;
      const disc = media === 'TV' ? 78 : 50;
      const base = mk(id, { media, channel: media === 'TV' ? (/CNN|Notícias/.test(st) ? 'Cabo' : 'Generalista') : 'Nacional', supplier: SUPPLIER[st], platform: st, format: `Spot ${dur}s`,
        funnel: 'Awareness', objective: sp.objective, buyType: media === 'TV' ? 'CPP' : 'Por inserção', theme: THEMES[(i + k) % THEMES.length], segments: [], audienceType: 'Broad',
        creatives: [`Spot${dur}s`], start: sp.start, end: sp.end, v: media === 'TV' ? { gross: 100000, discountPct: disc, cpp: 300, reachPct: 50 } : { discountPct: disc, insertions: 100, unitPrice: 150 } });
      const net = share(pct / stations.length) * (k === 0 ? 1.2 : 0.8);
      const plan = { ...suggestBreakPlan(base, 'A25-54', net, disc), bonusPct: media === 'TV' ? 8 : 12 };
      if (sp.big) {
        // three spots of the campaign rotating over the breaks
        const copies = media === 'TV'
          ? [{ id: 's1', name: 'Natal Empresas · Hero', duration: 30 }, { id: 's2', name: 'Oferta 5G Empresas', duration: 20 }, { id: 's3', name: 'Lembrete fim de ano', duration: 10 }]
          : [{ id: 's1', name: 'Natal Empresas · Rádio', duration: 30 }, { id: 's2', name: 'Oferta Fibra Empresas', duration: 20 }, { id: 's3', name: 'Lembrete fim de ano', duration: 15 }];
        plan.spots = Object.fromEntries(Object.entries(plan.spots).map(([key, n], j) => [`${key}|${copies[j % 5 < 3 ? 0 : j % 5 === 3 ? 1 : 2].id}`, n]));
        Object.assign(plan, { copies });
      }
      out.push(withBreakPlan(base, plan, disc));
    });
    broadcast('TV', sp.tv, 0.38);
    broadcast('Rádio', sp.radio, 0.1);
    // press, outdoor, cinema
    const offline = (media: string, platform: string, format: string, unitPrice: number, disc: number, pct: number, creatives: string[]) => {
      const net = share(pct);
      out.push(mk(id, { media, channel: media === 'Imprensa' ? 'Diários' : media === 'Exterior' ? (platform.startsWith('Outdoors') ? 'Grandes formatos' : platform.includes('DOOH') ? 'DOOH' : 'Mupis') : 'Pré-sessão',
        supplier: media === 'Cinema' ? 'NOS Audiovisuais' : SUPPLIER[platform], platform, format, funnel: 'Awareness', objective: sp.objective, buyType: 'Por inserção',
        theme: THEMES[i % THEMES.length], segments: [], audienceType: 'Broad', creatives, start: sp.start, end: sp.end,
        v: { discountPct: disc, unitPrice, insertions: Math.max(1, Math.round(net / (unitPrice * (1 - disc / 100) || 1) * (1 - disc / 100))) } }));
    };
    offline('Imprensa', sp.press, 'Página inteira', 6800, 40, 0.06, ['Anuncio-Pagina']);
    offline('Exterior', sp.outdoor, sp.outdoor.startsWith('Outdoors') ? 'Outdoor 8x3' : 'Mupi 120x176', sp.outdoor.startsWith('Outdoors') ? 450 : 85, 35, 0.1, ['Cartaz-1']);
    if (sp.cinema) offline('Cinema', 'NOS Cinemas', 'Spot cinema 30s', 7500, 30, 0.04, ['Cinema30s']);
    if (sp.big) {
      offline('Imprensa', 'Expresso', 'Meia página', 4200, 40, 0.03, ['Anuncio-Meia-Pagina']);
      offline('Exterior', 'Rede DOOH Lisboa/Porto', 'DOOH Spot 10s', 95, 25, 0.05, ['DOOH10s', 'DOOH10s-Oferta']);
      offline('Exterior', 'Abrigos Nacional', 'Abrigo 120x176', 70, 35, 0.04, ['Cartaz-Natal']);
    }
    const platforms = [...new Set(out.map((l) => l.platform))];
    campaigns.push({
      id, number: 0, clientId: client.id, client: client.name, brand: sp.brand, name: sp.name, code: sp.code, year: Number(sp.start.slice(0, 4)),
      objective: sp.objective, funnel: sp.funnel, themes: [THEMES[i % THEMES.length]],
      segmentation: { geo: ['Portugal Continental'], demo: ['Adultos 25-54'], behavioral: [], interests: [] },
      audiences: { firstParty: sp.perf ? ['Clientes atuais (CRM)'] : [], thirdParty: [] },
      channels: [...new Set(out.map((l) => l.channel))], platforms, budget: sp.budget, start: sp.start, end: sp.end, status: sp.status,
      landingUrl: `https://www.${client.code.toLowerCase()}.example/${sp.code.toLowerCase()}`,
    });
    lines.push(...out);
  });
  const numbered = ensureNumbers({ clients: CLIENTS, campaigns });
  return { clients: numbered.clients, campaigns: numbered.campaigns, lines };
}

/** The Fibra always-on campaign also gets radio, TV, press and outdoor, so every example campaign covers all media. */
function extraVelaLines(): PlanLine[] {
  const id = 'cmp_velafibra';
  const tv = mk(id, { media: 'TV', channel: 'Generalista', supplier: 'RTP', platform: 'RTP1', format: 'Spot 20s', funnel: 'Awareness', objective: 'Alcance', buyType: 'CPP', theme: 'Família',
    segments: [], audienceType: 'Broad', creatives: ['Spot20s'], start: '2027-01-11', end: '2027-02-07', v: { gross: 80000, discountPct: 74, cpp: 280, reachPct: 40 } });
  const radio = mk(id, { media: 'Rádio', channel: 'Nacional', supplier: 'Media Capital', platform: 'Rádio Comercial', format: 'Spot 20s', funnel: 'Consideration', objective: 'Geração de leads', buyType: 'Por inserção',
    theme: 'Família', segments: [], audienceType: 'Broad', creatives: ['Jingle-Fibra20s'], start: '2027-01-11', end: '2027-02-28', v: { discountPct: 52, insertions: 90, unitPrice: 160 } });
  return [
    withBreakPlan(tv, { ...suggestBreakPlan(tv, 'A25-54', 18000, 74), bonusPct: 8 }, 74),
    withBreakPlan(radio, { ...suggestBreakPlan(radio, 'A25-54', 7000, 52), bonusPct: 12 }, 52),
    mk(id, { media: 'Imprensa', channel: 'Diários', supplier: 'Global Media', platform: 'JN', format: 'Meia página', funnel: 'Consideration', objective: 'Geração de leads', buyType: 'Por inserção',
      theme: 'Família', segments: [], audienceType: 'Broad', creatives: ['Anuncio-Fibra'], start: '2027-01-18', end: '2027-02-15', v: { discountPct: 40, insertions: 4, unitPrice: 3800 } }),
    mk(id, { media: 'Exterior', channel: 'Mupis', supplier: 'JCDecaux', platform: 'Rede Mupis Lisboa', format: 'Mupi 120x176', funnel: 'Awareness', objective: 'Alcance', buyType: 'Por inserção',
      theme: 'Família', segments: [], audienceType: 'Broad', creatives: ['Mupi-Fibra'], start: '2027-01-11', end: '2027-01-24', v: { discountPct: 35, insertions: 150, unitPrice: 85 } }),
    mk('cmp_vela5g', { media: 'Cinema', channel: 'Pré-sessão', supplier: 'NOS Audiovisuais', platform: 'NOS Cinemas', format: 'Spot cinema 30s', funnel: 'Awareness', objective: 'Notoriedade', buyType: 'Por inserção',
      theme: 'Entretenimento', segments: [], audienceType: 'Broad', creatives: ['Hero30s-Cinema'], start: '2027-03-04', end: '2027-03-31', v: { discountPct: 30, insertions: 2, unitPrice: 7500 } }),
    mk(id, { media: 'Cinema', channel: 'Pré-sessão', supplier: 'NOS Audiovisuais', platform: 'NOS Cinemas', format: 'Spot cinema 30s', funnel: 'Awareness', objective: 'Alcance', buyType: 'Por inserção',
      theme: 'Família', segments: [], audienceType: 'Broad', creatives: ['Cinema30s'], start: '2027-01-14', end: '2027-02-10', v: { discountPct: 30, insertions: 2, unitPrice: 7000 } }),
  ];
}
