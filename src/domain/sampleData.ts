import type { BuyType, Campaign, FunnelStage, MetricKey, MetricValues, NamingTemplate, PlanLine, Settings, Targeting, User } from './types';
import { MEDIA_PROFILES } from './media';
import { durationFromFormat, suggestBreakPlan } from './audiences';
import { withBreakPlan } from './breakPlan';
import { starterAudiences, targetingSegments } from './segmentation';
import { DEFAULT_INPUTS, recalc } from '../engine/calc';

// Example data. Client and brand are fictional.

let seq = 0;
export const uid = (p = 'id') => `${p}_${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const tok = (field: NamingTemplate['tokens'][number]['field'], abbreviate = true, text?: string) => ({ id: uid('t'), field, abbreviate, text });

const utmTpl = (tokens: NamingTemplate['tokens']): NamingTemplate => ({ level: 'ad', tokens, separator: '_', casing: 'lower', spaceReplacement: '-', maxLength: 150 });

export const defaultSettings: Settings = {
  agency: 'Agência de Meios',
  utm: {
    params: {
      utm_source: utmTpl([tok('utmSource', false)]),
      utm_medium: utmTpl([tok('utmMedium', false)]),
      utm_campaign: utmTpl([tok('campaignNumber', false), tok('campaign', false), tok('year', false)]),
      utm_content: utmTpl([tok('format'), tok('creative', false), tok('version', false), tok('theme')]),
      utm_term: utmTpl([tok('segment', false)]),
      utm_id: utmTpl([tok('campaignNumber', false)]),
    },
    sourceMap: {
      'Facebook & Instagram': 'meta', TikTok: 'tiktok', YouTube: 'youtube', 'Google Search': 'google', 'Performance Max': 'google', DV360: 'dv360',
      Spotify: 'spotify', LinkedIn: 'linkedin', Expresso: 'expresso', SAPO: 'sapo', 'Afiliação CPA': 'affiliates', 'SIC Notícias Online': 'sicnoticias',
    },
    mediumMap: {
      Social: 'paid_social', Search: 'cpc', 'Online Video': 'video', Programmatic: 'display', Publishers: 'display', 'Digital Audio': 'audio', Afiliação: 'affiliate',
    },
  },
  taxonomy: {
    media: ['Digital', 'Exterior', 'TV', 'Rádio', 'Imprensa', 'Cinema'],
    channels: {
      Digital: ['Social', 'Search', 'Online Video', 'Programmatic', 'Publishers', 'Digital Audio', 'Afiliação'],
      Exterior: ['DOOH', 'Mupis', 'Grandes formatos'],
      TV: ['Generalista', 'Cabo'],
      Rádio: ['Nacional', 'Regional'],
      Imprensa: ['Diários', 'Revistas'],
      Cinema: ['Pré-sessão'],
    },
    suppliers: ['Meta', 'Google', 'TikTok', 'Spotify', 'LinkedIn', 'Impresa', 'Global Media', 'MEO / Altice', 'Rede de Afiliados', 'Dreammedia', 'RTP', 'Media Capital', 'Grupo Renascença', 'JCDecaux', 'NOS Audiovisuais'],
    platforms: {
      Meta: ['Facebook & Instagram'],
      Google: ['Google Search', 'YouTube', 'DV360', 'Performance Max'],
      TikTok: ['TikTok'],
      Spotify: ['Spotify'],
      LinkedIn: ['LinkedIn'],
      Impresa: ['Expresso', 'SIC Notícias Online', 'SIC', 'SIC Notícias'],
      'Global Media': ['JN', 'DN', 'TSF Online', 'TSF'],
      'MEO / Altice': ['SAPO'],
      'Rede de Afiliados': ['Afiliação CPA'],
      Dreammedia: ['Rede DOOH Lisboa/Porto', 'Outdoors Nacional'],
      RTP: ['RTP1', 'Antena 1'],
      'Media Capital': ['TVI', 'CNN Portugal', 'Rádio Comercial'],
      'Grupo Renascença': ['RFM', 'Renascença', 'Mega Hits'],
      JCDecaux: ['Rede Mupis Lisboa', 'Rede Mupis Porto', 'Abrigos Nacional'],
      'NOS Audiovisuais': ['NOS Cinemas'],
    },
    formats: [
      'Reels Video 15s', 'Feed Carrossel', 'Lead Ads', 'TopView', 'In-Feed Video', 'Bumper 6s', 'In-Stream Skippable 20s',
      'Search Text Ads', 'Display Rich Media', 'CTV Spot 20s', 'Branded Content', 'Homepage Takeover', 'Audio Ad 30s',
      'Banner 300x250', 'DOOH Spot 10s', 'Responsive Display',
      'Spot 30s', 'Spot 20s', 'Spot 15s', 'Patrocínio de programa', 'Página inteira', 'Meia página', 'Rodapé', 'Mupi 120x176', 'Outdoor 8x3', 'Spot cinema 30s',
    ],
    objectives: ['Notoriedade', 'Alcance', 'Visualizações de vídeo', 'Tráfego', 'Interação', 'Geração de leads', 'Vendas', 'Retenção'],
    themes: ['Tecnologia', 'Lifestyle', 'Desporto', 'Atualidade', 'Entretenimento', 'Música', 'Economia', 'Família'],
    buyTypes: ['CPM', 'vCPM', 'CPC', 'CPV', 'CPCV', 'CPL', 'CPA', 'Flat Fee'] as BuyType[],
    segments: [
      'Adultos 25-44', 'Adultos 18-34', 'Jovens 18-24', 'Famílias com filhos', 'Tech enthusiasts', 'Gamers',
      'Clientes atuais (CRM)', 'Lookalike CRM 3%', 'Retargeting site 30d', 'Intenção compra smartphone', 'Lisboa & Porto', 'Nacional',
      'Keywords marca', 'Keywords genéricas 5G', 'Decisores PME',
    ],
  },
  abbreviations: {
    TV: 'TV', Rádio: 'RAD', Imprensa: 'IMP', Cinema: 'CIN', Generalista: 'GEN', Cabo: 'CABO', Diários: 'DIA', Revistas: 'REV', Mupis: 'MUPIS', 'Grandes formatos': 'GF', 'Pré-sessão': 'PRE', Regional: 'REG',
    SIC: 'SIC', RTP1: 'RTP1', TVI: 'TVI', RFM: 'RFM', JN: 'JN', 'NOS Cinemas': 'NOS', 'Rede Mupis Lisboa': 'MUPLX', CPP: 'CPP', 'Por inserção': 'INS',
    'Spot 30s': 'SPT30', 'Spot 20s': 'SPT20', 'Spot 15s': 'SPT15', 'Página inteira': 'PAG', 'Meia página': 'MPAG', 'Mupi 120x176': 'MUPI', 'Outdoor 8x3': 'OUT8X3', 'Spot cinema 30s': 'CIN30',
    'Grupo Vela': 'GVL', 'Vela Mobile': 'VELA', Digital: 'DIG', Exterior: 'OOH', Social: 'SOC', Search: 'SEA', 'Online Video': 'OLV',
    Programmatic: 'PRG', Publishers: 'PUB', 'Digital Audio': 'AUD', Afiliação: 'AFF', DOOH: 'DOOH',
    'Facebook & Instagram': 'META', 'Google Search': 'GSEARCH', YouTube: 'YT', DV360: 'DV360', TikTok: 'TT', Spotify: 'SPOT',
    Expresso: 'EXP', SAPO: 'SAPO', 'Afiliação CPA': 'AFFCPA', 'Rede DOOH Lisboa/Porto': 'DREAM', LinkedIn: 'LI',
    Awareness: 'AWR', Consideration: 'CON', Conversion: 'CNV', Loyalty: 'LOY', Branding: 'BR', Performance: 'PF',
    Notoriedade: 'NOT', Alcance: 'REACH', 'Visualizações de vídeo': 'VV', Tráfego: 'TRAF', Interação: 'ENG', 'Geração de leads': 'LEAD', Vendas: 'SALES', Retenção: 'RET',
    'Reels Video 15s': 'RLS15', 'Feed Carrossel': 'CAR', 'Lead Ads': 'LEADAD', TopView: 'TOPV', 'In-Feed Video': 'INFEED', 'Bumper 6s': 'BMP6',
    'In-Stream Skippable 20s': 'IS20', 'Search Text Ads': 'RSA', 'Display Rich Media': 'RICH', 'CTV Spot 20s': 'CTV20', 'Branded Content': 'BC',
    'Homepage Takeover': 'HPTO', 'Audio Ad 30s': 'AUD30', 'DOOH Spot 10s': 'DOOH10', 'Banner 300x250': 'MPU',
    'Adultos 25-44': 'A2544', 'Adultos 18-34': 'A1834', 'Jovens 18-24': 'J1824', 'Famílias com filhos': 'FAM', 'Tech enthusiasts': 'TECH', Gamers: 'GAM',
    'Clientes atuais (CRM)': 'CRM', 'Lookalike CRM 3%': 'LAL3', 'Retargeting site 30d': 'RT30', 'Intenção compra smartphone': 'INMKT-PHONE',
    'Lisboa & Porto': 'LXPRT', Nacional: 'PT', 'Keywords marca': 'KW-BRAND', 'Keywords genéricas 5G': 'KW-5G', 'Decisores PME': 'B2B-PME',
    '1st Party': '1P', '3rd Party': '3P', Contextual: 'CTX', Broad: 'BROAD',
    Tecnologia: 'TEC', Lifestyle: 'LIFE', Desporto: 'SPORT', Música: 'MUS', Atualidade: 'NEWS', Entretenimento: 'ENT', Economia: 'ECO', Família: 'FAM',
  },
  templates: {
    campaign: {
      level: 'campaign', separator: '_', casing: 'upper', spaceReplacement: '-', maxLength: 255,
      tokens: [tok('brand'), tok('campaign'), tok('year'), tok('platform'), tok('funnel'), tok('objective'), tok('buyType', false)],
    },
    adgroup: {
      level: 'adgroup', separator: '_', casing: 'upper', spaceReplacement: '-', maxLength: 255,
      tokens: [tok('funnel'), tok('segment'), tok('audienceType'), tok('format'), tok('startMonth', false)],
    },
    offline: {
      level: 'offline', separator: '_', casing: 'upper', spaceReplacement: '-', maxLength: 255,
      tokens: [tok('brand'), tok('campaign'), tok('year'), tok('media'), tok('platform'), tok('format'), tok('startMonth', false)],
    },
    offlinePiece: {
      level: 'offlinePiece', separator: '_', casing: 'upper', spaceReplacement: '-', maxLength: 255,
      tokens: [tok('brand'), tok('campaign'), tok('format'), tok('creative', false), tok('version', false)],
    },
    ad: {
      level: 'ad', separator: '_', casing: 'upper', spaceReplacement: '-', maxLength: 255,
      tokens: [tok('format'), tok('creative', false), tok('version', false), tok('theme')],
    },
  },
  benchmarks: [
    { platform: 'Facebook & Instagram', cpm: 3.2, ctr: 0.9, vtr: 22, cvr: 4 },
    { platform: 'TikTok', cpm: 4.5, ctr: 0.7, vtr: 18 },
    { platform: 'YouTube', cpm: 6.5, ctr: 0.3, vtr: 35 },
    { platform: 'Google Search', ctr: 6, cvr: 5 },
    { platform: 'DV360', cpm: 4.8, ctr: 0.15 },
    { platform: 'Spotify', cpm: 12, ctr: 0.2 },
    { platform: 'LinkedIn', cpm: 28, ctr: 0.5, cvr: 8 },
  ],
};

export const sampleCampaigns: Campaign[] = [
  {
    id: 'cmp_vela5g',
    number: 0, clientId: 'cli_vela', client: 'Grupo Vela', brand: 'Vela Mobile', name: 'Lançamento Vela 5G+', code: 'LANC5G', year: 2027,
    type: 'Branding', objective: 'Notoriedade', funnel: ['Awareness', 'Consideration', 'Conversion'],
    themes: ['Tecnologia', 'Lifestyle', 'Desporto', 'Música'],
    segmentation: {
      geo: ['Portugal Continental', 'Lisboa & Porto (reforço)'],
      demo: ['Adultos 18-44', 'Todos os géneros'],
      behavioral: ['Mudança de operador nos últimos 24 meses', 'Compra de smartphone recente'],
      interests: ['Tecnologia', 'Gaming', 'Streaming', 'Futebol'],
    },
    audiences: { firstParty: ['Clientes atuais (CRM)', 'Visitantes site 30d'], thirdParty: ['Intenção compra smartphone', 'Tech enthusiasts'] },
    channels: ['Social', 'Online Video', 'Search', 'Programmatic', 'Publishers', 'Digital Audio', 'DOOH'],
    platforms: ['Facebook & Instagram', 'TikTok', 'YouTube', 'Google Search', 'DV360', 'Expresso', 'SAPO', 'Spotify', 'Rede DOOH Lisboa/Porto'],
    budget: 540000, start: '2027-03-01', end: '2027-05-31', status: 'Em aprovação', landingUrl: 'https://www.vela-mobile.example/5g',
    rationale: 'O lançamento do 5G+ precisa de construir notoriedade rápida junto de adultos 18-44 nas primeiras três semanas e converter interesse em pedidos de portabilidade até ao fim de maio.\n\nTV e DOOH concentram a cobertura no arranque (março), com Rádio e Imprensa a reforçar a mensagem de preço. O Digital mantém pressão contínua: vídeo e social para frequência eficiente nos públicos mais jovens, Search e Lead Ads para capturar a procura gerada.\n\nCerca de 80% do investimento é Branding; os 20% de Performance ficam em Search e Lead Ads, otimizados a CPL.',
    notes: 'Lançamento do novo tarifário 5G+ com foco em jovens adultos. Pico de pressão nas primeiras 3 semanas.',
  },
  {
    id: 'cmp_velafibra',
    number: 0, clientId: 'cli_vela', client: 'Grupo Vela', brand: 'Vela Mobile', name: 'Fibra Always On Q1', code: 'FIBRA-AO', year: 2027,
    type: 'Performance', objective: 'Geração de leads', funnel: ['Consideration', 'Conversion'],
    themes: ['Família', 'Entretenimento'],
    segmentation: { geo: ['Portugal Continental'], demo: ['Adultos 30-55'], behavioral: ['Mudança de casa'], interests: ['Streaming', 'Teletrabalho'] },
    audiences: { firstParty: ['Clientes móvel sem fibra'], thirdParty: ['Mudança de casa recente'] },
    channels: ['Search', 'Social', 'Afiliação'],
    platforms: ['Google Search', 'Facebook & Instagram', 'Afiliação CPA'],
    budget: 95000, start: '2027-01-04', end: '2027-03-28', status: 'Aprovada',
  },
];

export interface LineSeed {
  media: string; channel: string; supplier: string; platform: string; format: string; funnel: FunnelStage; objective: string;
  buyType: BuyType; campaignType?: 'Branding' | 'Performance'; theme: string; segments: string[]; audienceType: PlanLine['audienceType'];
  creatives: string[]; versions?: number; start: string; end: string; notes?: string; v: MetricValues; manual?: MetricKey[]; themes?: string[];
}

export const mk = (campaignId: string, s: LineSeed): PlanLine => recalc({
  id: uid('ln'), campaignId, media: s.media, channel: s.channel, supplier: s.supplier, platform: s.platform, format: s.format,
  funnel: s.funnel, objective: s.objective, buyType: s.buyType, campaignType: s.campaignType ?? 'Branding', theme: s.theme,
  segments: s.segments, audienceType: s.audienceType, creatives: s.creatives, versions: s.versions ?? 1, themes: s.themes,
  start: s.start, end: s.end, notes: s.notes ?? '', values: { discountPct: 0, ...s.v },
  duration: s.media === 'Digital' ? undefined : durationFromFormat(s.format) ?? MEDIA_PROFILES[s.media]?.duration, placement: s.media === 'TV' ? 'Prime-time' : s.media === 'Rádio' ? 'Manhãs' : '',
  manual: s.manual ?? [...new Set([...DEFAULT_INPUTS[s.buyType], ...(Object.keys(s.v) as MetricKey[])])],
});

const C1 = 'cmp_vela5g';
const C2 = 'cmp_velafibra';

const rawSampleLines: PlanLine[] = [
  mk(C1, { media: 'Digital', channel: 'Social', supplier: 'Meta', platform: 'Facebook & Instagram', format: 'Reels Video 15s', funnel: 'Awareness', objective: 'Alcance', buyType: 'CPM', theme: 'Lifestyle',
    segments: ['Adultos 18-34', 'Adultos 25-44'], audienceType: 'Broad', creatives: ['Hero15s', 'Cutdown6s'], start: '2027-03-01', end: '2027-04-11', themes: ['Lifestyle', 'Música', 'Desporto'],
    v: { gross: 58000, discountPct: 12, cpm: 3.1, ctr: 0.6, vtr: 24, frequency: 3.2 }, notes: 'Reach & frequency, cap 3/semana.' }),
  mk(C1, { media: 'Digital', channel: 'Social', supplier: 'Meta', platform: 'Facebook & Instagram', format: 'Feed Carrossel', funnel: 'Consideration', objective: 'Tráfego', buyType: 'CPC', theme: 'Tecnologia',
    segments: ['Tech enthusiasts', 'Lookalike CRM 3%'], audienceType: '3rd Party', creatives: ['Carrossel-Tarifarios', 'Carrossel-Equipamentos'], start: '2027-03-15', end: '2027-05-31',
    v: { gross: 26000, discountPct: 12, cpc: 0.42, ctr: 1.1, cvr: 2.5 } }),
  mk(C1, { media: 'Digital', channel: 'Social', supplier: 'TikTok', platform: 'TikTok', format: 'TopView', funnel: 'Awareness', objective: 'Notoriedade', buyType: 'CPM', theme: 'Música',
    segments: ['Jovens 18-24'], audienceType: 'Broad', creatives: ['TopView-Launch'], start: '2027-03-01', end: '2027-03-01',
    v: { gross: 22000, discountPct: 10, cpm: 9.5, ctr: 1.4, vtr: 21, frequency: 1.3 }, notes: 'Dia de lançamento. Reserva antecipada.' }),
  mk(C1, { media: 'Digital', channel: 'Social', supplier: 'TikTok', platform: 'TikTok', format: 'In-Feed Video', funnel: 'Consideration', objective: 'Visualizações de vídeo', buyType: 'CPV', theme: 'Música',
    segments: ['Jovens 18-24', 'Gamers'], audienceType: 'Broad', creatives: ['Creator-Ana', 'Creator-Rui', 'Creator-Mia'], start: '2027-03-02', end: '2027-04-30',
    v: { gross: 30000, discountPct: 10, cpv: 0.018, vtr: 16, frequency: 2.4 } }),
  mk(C1, { media: 'Digital', channel: 'Online Video', supplier: 'Google', platform: 'YouTube', format: 'Bumper 6s', funnel: 'Awareness', objective: 'Alcance', buyType: 'CPM', theme: 'Desporto',
    segments: ['Adultos 18-34', 'Adultos 25-44'], audienceType: 'Contextual', creatives: ['Cutdown6s'], versions: 2, start: '2027-03-01', end: '2027-04-25',
    v: { gross: 34000, discountPct: 15, cpm: 5.2, ctr: 0.15, vtr: 92, frequency: 3.5 } }),
  mk(C1, { media: 'Digital', channel: 'Online Video', supplier: 'Google', platform: 'YouTube', format: 'In-Stream Skippable 20s', funnel: 'Consideration', objective: 'Visualizações de vídeo', buyType: 'CPV', theme: 'Tecnologia',
    segments: ['Intenção compra smartphone'], audienceType: '3rd Party', creatives: ['Hero20s'], start: '2027-03-08', end: '2027-05-16',
    v: { gross: 28000, discountPct: 15, cpv: 0.032, vtr: 31, frequency: 2.1 } }),
  mk(C1, { media: 'Digital', channel: 'Search', supplier: 'Google', platform: 'Google Search', format: 'Search Text Ads', funnel: 'Conversion', objective: 'Vendas', buyType: 'CPC', campaignType: 'Performance', theme: 'Tecnologia',
    segments: ['Keywords marca'], audienceType: '1st Party', creatives: ['RSA-Marca'], start: '2027-03-01', end: '2027-05-31',
    v: { gross: 18000, discountPct: 0, cpc: 0.28, ctr: 14, cvr: 6.5 } }),
  mk(C1, { media: 'Digital', channel: 'Search', supplier: 'Google', platform: 'Google Search', format: 'Search Text Ads', funnel: 'Conversion', objective: 'Vendas', buyType: 'CPC', campaignType: 'Performance', theme: 'Tecnologia',
    segments: ['Keywords genéricas 5G'], audienceType: 'Broad', creatives: ['RSA-5G', 'RSA-Tarifario'], start: '2027-03-01', end: '2027-05-31',
    v: { gross: 32000, discountPct: 0, cpc: 0.95, ctr: 5.8, cvr: 3.2 } }),
  mk(C1, { media: 'Digital', channel: 'Programmatic', supplier: 'Google', platform: 'DV360', format: 'Display Rich Media', funnel: 'Awareness', objective: 'Notoriedade', buyType: 'CPM', theme: 'Atualidade',
    segments: ['Adultos 25-44', 'Tech enthusiasts'], audienceType: '3rd Party', creatives: ['Rich-Interativo', 'MPU-Static'], start: '2027-03-01', end: '2027-04-30',
    v: { gross: 24000, discountPct: 8, cpm: 4.2, ctr: 0.18, frequency: 4, techCost: 1800 }, notes: 'Custo de ad serving + verificação incluído em tecnologia.' }),
  mk(C1, { media: 'Digital', channel: 'Programmatic', supplier: 'Google', platform: 'DV360', format: 'CTV Spot 20s', funnel: 'Awareness', objective: 'Alcance', buyType: 'CPM', theme: 'Entretenimento',
    segments: ['Famílias com filhos', 'Adultos 25-44'], audienceType: 'Broad', creatives: ['Hero20s'], start: '2027-03-01', end: '2027-04-18',
    v: { gross: 36000, discountPct: 8, cpm: 22, vtr: 94, frequency: 2.8, techCost: 1500 } }),
  mk(C1, { media: 'Digital', channel: 'Publishers', supplier: 'Impresa', platform: 'Expresso', format: 'Branded Content', funnel: 'Consideration', objective: 'Interação', buyType: 'Flat Fee', theme: 'Economia',
    segments: ['Adultos 25-44'], audienceType: 'Contextual', creatives: ['Artigo-5G-Futuro'], start: '2027-03-22', end: '2027-04-04',
    v: { gross: 15000, discountPct: 20, impressions: 450000, ctr: 0.8, frequency: 1.5, otherCost: 2500 }, notes: 'Produção de conteúdo incluída em outros custos.' }),
  mk(C1, { media: 'Digital', channel: 'Publishers', supplier: 'MEO / Altice', platform: 'SAPO', format: 'Homepage Takeover', funnel: 'Awareness', objective: 'Notoriedade', buyType: 'Flat Fee', theme: 'Atualidade',
    segments: ['Nacional'], audienceType: 'Broad', creatives: ['HPTO-Launch'], start: '2027-03-01', end: '2027-03-02',
    v: { gross: 12000, discountPct: 15, impressions: 2400000, ctr: 0.25, frequency: 1.6 } }),
  mk(C1, { media: 'Digital', channel: 'Digital Audio', supplier: 'Spotify', platform: 'Spotify', format: 'Audio Ad 30s', funnel: 'Awareness', objective: 'Alcance', buyType: 'CPM', theme: 'Música',
    segments: ['Adultos 18-34'], audienceType: 'Broad', creatives: ['Audio30-Jingle'], start: '2027-03-08', end: '2027-04-25',
    v: { gross: 16000, discountPct: 10, cpm: 11.5, ctr: 0.12, frequency: 3 } }),
  mk(C1, { media: 'Digital', channel: 'Social', supplier: 'Meta', platform: 'Facebook & Instagram', format: 'Lead Ads', funnel: 'Conversion', objective: 'Geração de leads', buyType: 'CPL', campaignType: 'Performance', theme: 'Tecnologia',
    segments: ['Retargeting site 30d', 'Clientes atuais (CRM)'], audienceType: '1st Party', creatives: ['Form-Portabilidade'], versions: 2, start: '2027-03-15', end: '2027-05-31',
    v: { gross: 22000, discountPct: 12, cpl: 6.5, cvr: 9, ctr: 1.2 } }),
  mk(C1, { media: 'Exterior', channel: 'DOOH', supplier: 'Dreammedia', platform: 'Rede DOOH Lisboa/Porto', format: 'DOOH Spot 10s', funnel: 'Awareness', objective: 'Notoriedade', buyType: 'CPM', theme: 'Lifestyle',
    segments: ['Lisboa & Porto'], audienceType: 'Contextual', creatives: ['DOOH-Launch10s'], start: '2027-03-01', end: '2027-03-28',
    v: { gross: 38000, discountPct: 25, cpm: 7.5, vtr: 100, frequency: 5 } }),

  mk(C1, { media: 'TV', channel: 'Generalista', supplier: 'Impresa', platform: 'SIC', format: 'Spot 30s', funnel: 'Awareness', objective: 'Notoriedade', buyType: 'CPP', theme: 'Entretenimento',
    segments: [], audienceType: 'Broad', creatives: ['Hero30s'], start: '2027-03-01', end: '2027-03-28',
    v: { gross: 240000, discountPct: 78, cpp: 410, reachPct: 62 }, notes: 'Target Adultos 25-54. Prime-time 60%.' }),
  mk(C1, { media: 'TV', channel: 'Generalista', supplier: 'Media Capital', platform: 'TVI', format: 'Spot 20s', funnel: 'Awareness', objective: 'Notoriedade', buyType: 'CPP', theme: 'Entretenimento',
    segments: [], audienceType: 'Broad', creatives: ['Hero20s'], start: '2027-03-08', end: '2027-04-04',
    v: { gross: 150000, discountPct: 78, cpp: 380, reachPct: 48 } }),
  mk(C1, { media: 'Rádio', channel: 'Nacional', supplier: 'Grupo Renascença', platform: 'RFM', format: 'Spot 20s', funnel: 'Awareness', objective: 'Alcance', buyType: 'Por inserção', theme: 'Música',
    segments: [], audienceType: 'Broad', creatives: ['Jingle20s'], versions: 2, start: '2027-03-01', end: '2027-03-21',
    v: { discountPct: 50, insertions: 140, unitPrice: 170 }, notes: 'Manhãs e drive-time.' }),
  mk(C1, { media: 'Imprensa', channel: 'Diários', supplier: 'Global Media', platform: 'JN', format: 'Página inteira', funnel: 'Consideration', objective: 'Notoriedade', buyType: 'Por inserção', theme: 'Atualidade',
    segments: [], audienceType: 'Broad', creatives: ['Anuncio-Tarifario'], start: '2027-03-02', end: '2027-03-16',
    v: { discountPct: 40, insertions: 3, unitPrice: 7200 } }),
  mk(C1, { media: 'Exterior', channel: 'Mupis', supplier: 'JCDecaux', platform: 'Rede Mupis Lisboa', format: 'Mupi 120x176', funnel: 'Awareness', objective: 'Notoriedade', buyType: 'Por inserção', theme: 'Lifestyle',
    segments: [], audienceType: 'Broad', creatives: ['Mupi-Launch'], start: '2027-03-01', end: '2027-03-14',
    v: { discountPct: 35, insertions: 250, unitPrice: 85 } }),

  // Campaign 2: performance always-on
  mk(C2, { media: 'Digital', channel: 'Search', supplier: 'Google', platform: 'Google Search', format: 'Search Text Ads', funnel: 'Conversion', objective: 'Geração de leads', buyType: 'CPC', campaignType: 'Performance', theme: 'Família',
    segments: ['Keywords marca', 'Keywords genéricas 5G'], audienceType: 'Broad', creatives: ['RSA-Fibra'], start: '2027-01-04', end: '2027-03-28',
    v: { gross: 38000, cpc: 0.85, ctr: 6.2, cvr: 4.5 } }),
  mk(C2, { media: 'Digital', channel: 'Social', supplier: 'Meta', platform: 'Facebook & Instagram', format: 'Lead Ads', funnel: 'Conversion', objective: 'Geração de leads', buyType: 'CPL', campaignType: 'Performance', theme: 'Família',
    segments: ['Lookalike CRM 3%', 'Famílias com filhos'], audienceType: '3rd Party', creatives: ['Form-Fibra-1Gb', 'Form-Fibra-TV'], start: '2027-01-04', end: '2027-03-28',
    v: { gross: 32000, discountPct: 12, cpl: 8.2, cvr: 7.5, ctr: 1 } }),
  mk(C2, { media: 'Digital', channel: 'Afiliação', supplier: 'Rede de Afiliados', platform: 'Afiliação CPA', format: 'Banner 300x250', funnel: 'Conversion', objective: 'Vendas', buyType: 'CPA', campaignType: 'Performance', theme: 'Economia',
    segments: ['Nacional'], audienceType: '3rd Party', creatives: ['MPU-Fibra'], start: '2027-01-11', end: '2027-03-28',
    v: { gross: 21000, cpa: 35, cvr: 1.8, ctr: 0.4 } }),
];

// Sensible defaults when an insertion starts on a given platform.
const PLATFORM_DEFAULTS: Record<string, { media: string; channel: string; format: string; buyType?: BuyType }> = {
  'Facebook & Instagram': { media: 'Digital', channel: 'Social', format: 'Reels Video 15s' },
  TikTok: { media: 'Digital', channel: 'Social', format: 'In-Feed Video' },
  LinkedIn: { media: 'Digital', channel: 'Social', format: 'Feed Carrossel', buyType: 'CPC' },
  YouTube: { media: 'Digital', channel: 'Online Video', format: 'Bumper 6s' },
  'Google Search': { media: 'Digital', channel: 'Search', format: 'Search Text Ads', buyType: 'CPC' },
  'Performance Max': { media: 'Digital', channel: 'Search', format: 'Responsive Display', buyType: 'CPA' },
  DV360: { media: 'Digital', channel: 'Programmatic', format: 'Display Rich Media' },
  Spotify: { media: 'Digital', channel: 'Digital Audio', format: 'Audio Ad 30s' },
  Expresso: { media: 'Digital', channel: 'Publishers', format: 'Branded Content' },
  SAPO: { media: 'Digital', channel: 'Publishers', format: 'Homepage Takeover' },
  'Rede DOOH Lisboa/Porto': { media: 'Exterior', channel: 'DOOH', format: 'DOOH Spot 10s' },
};

/** New insertion in an offline medium, pre-filled from its media profile. */
// TV and radio insertions of the launch campaign are planned break by break.
const VELA_AUD = starterAudiences('cli_vela');
const SEG_TO_AUD: Record<string, string> = { 'Retargeting site 30d': 'cli_vela_rmk30', 'Clientes atuais (CRM)': 'cli_vela_crm', 'Lookalike CRM 3%': 'cli_vela_lal3', 'Tech enthusiasts': 'cli_vela_int' };
const AGE: Record<string, [number, number]> = { 'Adultos 18-34': [18, 34], 'Adultos 25-44': [25, 44], 'Jovens 18-24': [18, 24] };

/** Structured targeting for the example digital lines (audiences from the client's library). */
function withTargeting(l: PlanLine): PlanLine {
  if (l.media !== 'Digital') return l;
  const ids = l.segments.map((s) => SEG_TO_AUD[s]).filter(Boolean);
  const age = l.segments.map((s) => AGE[s]).find(Boolean) ?? [18, 64];
  const audienceType = ids.length ? VELA_AUD.find((a) => a.id === ids[0])!.type : 'Broad';
  const t: Targeting = { ageMin: age[0], ageMax: age[1], gender: 'Todos', classes: [], geo: l.segments.includes('Lisboa & Porto') ? ['Grande Lisboa', 'Grande Porto'] : ['Portugal Continental'], audienceType, audienceIds: ids };
  if (!ids.length && l.segments.length > 1 && !l.segments.some((s) => s.startsWith('Keywords'))) return { ...l, targeting: t, audienceType };
  return l.segments.some((s) => s.startsWith('Keywords')) ? l : { ...l, targeting: t, audienceType, segments: targetingSegments(t, VELA_AUD) };
}

export const sampleLines: PlanLine[] = rawSampleLines.map(withTargeting).map((l) => {
  if (l.campaignId !== C1 || (l.media !== 'TV' && l.media !== 'Rádio')) return l;
  const d = l.values.discountPct ?? 0;
  return withBreakPlan(l, suggestBreakPlan(l, 'A25-54', l.values.net ?? 0, d), d);
});

export function newOfflineLine(campaign: Campaign, media: string): PlanLine {
  const p = MEDIA_PROFILES[media];
  return recalc({
    id: uid('ln'), campaignId: campaign.id, media, channel: p.channel, supplier: p.supplier, platform: p.platform, format: p.format,
    funnel: 'Awareness', objective: campaign.objective, buyType: p.buyType, campaignType: 'Branding', theme: campaign.themes[0] ?? '',
    segments: [], audienceType: 'Broad', creatives: ['Peca1'], versions: 1, start: campaign.start, end: campaign.end, notes: '',
    duration: p.duration, placement: '', values: { ...p.values }, manual: DEFAULT_INPUTS[p.buyType],
  });
}

export const sampleUsers: User[] = [
  { id: 'usr_ana', name: 'Ana Martins', initials: 'AM', role: 'Media planner', media: ['Digital'] },
  { id: 'usr_rui', name: 'Rui Costa', initials: 'RC', role: 'Media planner', media: ['TV', 'Rádio'] },
  { id: 'usr_marta', name: 'Marta Silva', initials: 'MS', role: 'Account', media: [] },
  { id: 'usr_joao', name: 'João Pereira', initials: 'JP', role: 'Negociação', media: ['TV', 'Rádio'] },
  { id: 'usr_ines', name: 'Inês Ferreira', initials: 'IF', role: 'Financeiro', media: [] },
  { id: 'usr_pedro', name: 'Pedro Almeida', initials: 'PA', role: 'Research', media: [] },
  { id: 'usr_sara', name: 'Sara Nunes', initials: 'SN', role: 'Team Leader', media: ['Digital', 'TV', 'Rádio'] },
  { id: 'usr_bruno', name: 'Bruno Lima', initials: 'BL', role: 'Programmatic & AdOps', media: ['Digital'] },
  { id: 'usr_carla', name: 'Carla Dias', initials: 'CD', role: 'Programmatic & AdOps', media: ['Digital'] },
  { id: 'usr_it', name: 'Equipa IT', initials: 'IT', role: 'Equipa IT', access: 'admin', media: [] },
];

export function newLine(campaign: Campaign, s: Settings, media = 'Digital'): PlanLine {
  if (media !== 'Digital' && MEDIA_PROFILES[media]) return newOfflineLine(campaign, media);
  const platform = campaign.platforms[0] ?? 'Facebook & Instagram';
  const supplier = Object.entries(s.taxonomy.platforms).find(([, ps]) => ps.includes(platform))?.[0] ?? '';
  const bm = s.benchmarks.find((b) => b.platform === platform);
  const base = recalc({
    id: uid('ln'), campaignId: campaign.id, media: PLATFORM_DEFAULTS[platform]?.media ?? 'Digital',
    channel: PLATFORM_DEFAULTS[platform]?.channel ?? campaign.channels[0] ?? 'Social', supplier, platform,
    format: PLATFORM_DEFAULTS[platform]?.format ?? s.taxonomy.formats[0], funnel: campaign.funnel[0] ?? 'Awareness', objective: campaign.objective, buyType: 'CPM',
    campaignType: (campaign.funnel[0] ?? 'Awareness') === 'Conversion' ? 'Performance' : 'Branding', theme: campaign.themes[0] ?? '', segments: [s.taxonomy.segments[0]], audienceType: 'Broad',
    creatives: ['Criativo1'], versions: 1, start: campaign.start, end: campaign.end, notes: '',
    values: { gross: 10000, discountPct: 0, cpm: bm?.cpm ?? 5, ctr: bm?.ctr ?? 0.5, frequency: 2.5 },
    manual: DEFAULT_INPUTS.CPM,
  });
  const bt = PLATFORM_DEFAULTS[platform]?.buyType;
  if (!bt) return base;
  return recalc({ ...base, buyType: bt, manual: DEFAULT_INPUTS[bt], values: { gross: 10000, discountPct: 0, ctr: bm?.ctr ?? 3, cvr: bm?.cvr ?? 3, cpc: 0.8, cpa: 30 } });
}
