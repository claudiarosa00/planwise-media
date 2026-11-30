import type { Campaign, Client, PlanLine } from './types';

/**
 * Technical specifications of the formats (for material requests to creative agencies).
 * Values are reference specs; each supplier's latest spec sheet prevails, and the IT team can
 * edit the library in Settings. A spec matches a format by medium + format, optionally by vehicle.
 */
export interface FormatSpec {
  id: string;
  media: string;
  /** Empty = any vehicle of the medium. */
  vehicle?: string;
  format: string;
  dimensions: string;
  fileType: string;
  maxWeight?: string;
  duration?: string;
  ratio?: string;
  copy?: string;
  audio?: string;
  notes?: string;
  /** Working days before the start date the material must be delivered. */
  leadDays: number;
  deliverTo?: string;
}

const S = (id: string, x: Omit<FormatSpec, 'id'>): FormatSpec => ({ id, ...x });

export const DEFAULT_SPECS: FormatSpec[] = [
  // Digital
  S('meta-reels', { media: 'Digital', vehicle: 'Facebook & Instagram', format: 'Reels Video 15s', dimensions: '1080 × 1920 px', ratio: '9:16', fileType: 'MP4 ou MOV (H.264), AAC', maxWeight: '4 GB', duration: 'até 15 s (recomendado 6–15 s)', copy: 'Texto principal até 125 caracteres', notes: 'Zona segura: deixar livres 14% em cima e 35% em baixo. Legendas recomendadas.', leadDays: 5, deliverTo: 'AdOps (gestor de anúncios Meta)' }),
  S('meta-carousel', { media: 'Digital', format: 'Feed Carrossel', dimensions: '1080 × 1080 px por cartão', ratio: '1:1', fileType: 'JPG/PNG ou MP4', maxWeight: '30 MB (imagem) · 4 GB (vídeo)', copy: '2 a 10 cartões · título até 40 car. · texto até 125 car. · URL por cartão', notes: 'Texto na imagem: até 20% da área recomendado.', leadDays: 5, deliverTo: 'AdOps' }),
  S('meta-leads', { media: 'Digital', format: 'Lead Ads', dimensions: '1080 × 1080 px ou 1080 × 1350 px', ratio: '1:1 ou 4:5', fileType: 'JPG/PNG ou MP4', copy: 'Título até 40 car. · texto até 125 car. · perguntas do formulário e política de privacidade', notes: 'Enviar campos do formulário e texto do ecrã de agradecimento.', leadDays: 7, deliverTo: 'AdOps' }),
  S('tiktok-topview', { media: 'Digital', vehicle: 'TikTok', format: 'TopView', dimensions: '1080 × 1920 px', ratio: '9:16', fileType: 'MP4/MOV', maxWeight: '500 MB', duration: '5–60 s (recomendado até 15 s)', audio: 'Som obrigatório', notes: 'Reserva com 10 dias úteis; aprovação criativa pela TikTok.', leadDays: 10, deliverTo: 'AdOps / TikTok' }),
  S('tiktok-infeed', { media: 'Digital', vehicle: 'TikTok', format: 'In-Feed Video', dimensions: '1080 × 1920 px', ratio: '9:16', fileType: 'MP4/MOV', maxWeight: '500 MB', duration: '9–15 s recomendado', copy: 'Texto até 100 caracteres', audio: 'Som obrigatório', leadDays: 5, deliverTo: 'AdOps' }),
  S('yt-bumper', { media: 'Digital', vehicle: 'YouTube', format: 'Bumper 6s', dimensions: '1920 × 1080 px', ratio: '16:9', fileType: 'Vídeo carregado no YouTube (link)', duration: 'até 6 s (não saltável)', leadDays: 5, deliverTo: 'AdOps (canal YouTube do cliente)' }),
  S('yt-instream', { media: 'Digital', vehicle: 'YouTube', format: 'In-Stream Skippable 20s', dimensions: '1920 × 1080 px', ratio: '16:9 (e 9:16 / 1:1 opcionais)', fileType: 'Vídeo carregado no YouTube (link)', duration: '20 s (saltável aos 5 s)', notes: 'Marca e mensagem nos primeiros 5 segundos.', leadDays: 5, deliverTo: 'AdOps' }),
  S('search-rsa', { media: 'Digital', format: 'Search Text Ads', dimensions: '—', fileType: 'Texto (Excel)', copy: 'Anúncio responsivo: até 15 títulos × 30 car. · 4 descrições × 90 car. · 2 caminhos × 15 car. · extensões (sitelinks 25 car.)', notes: 'Enviar lista de palavras-chave e negativas por grupo de anúncios.', leadDays: 5, deliverTo: 'AdOps (Google Ads)' }),
  S('display-rich', { media: 'Digital', format: 'Display Rich Media', dimensions: '300 × 250 · 300 × 600 · 728 × 90 · 970 × 250 · 320 × 50 · 320 × 100', fileType: 'HTML5 (ZIP) ou JPG/PNG/GIF', maxWeight: '150 KB por peça (initial load)', duration: 'animação até 30 s, máx. 3 loops', notes: 'Borda de 1 px se fundo branco. clickTag obrigatório.', leadDays: 7, deliverTo: 'AdOps (CM360)' }),
  S('banner-300', { media: 'Digital', format: 'Banner 300x250', dimensions: '300 × 250 px', fileType: 'JPG/PNG/GIF ou HTML5', maxWeight: '150 KB', notes: 'clickTag obrigatório no HTML5.', leadDays: 5, deliverTo: 'AdOps' }),
  S('ctv', { media: 'Digital', format: 'CTV Spot 20s', dimensions: '1920 × 1080 px', ratio: '16:9', fileType: 'MP4 (H.264), 15–30 Mbps', duration: '20 s', audio: 'Estéreo, -24 LUFS', notes: 'Não saltável; sem elementos clicáveis.', leadDays: 7, deliverTo: 'AdOps (DV360)' }),
  S('branded', { media: 'Digital', format: 'Branded Content', dimensions: 'Imagens 1200 × 675 px', fileType: 'Texto (Word) + imagens', copy: 'Artigo 4.000–6.000 caracteres, título e lead', notes: 'Briefing editorial com a redação; aprovação do cliente antes de publicação.', leadDays: 15, deliverTo: 'Meio (departamento de branded content)' }),
  S('takeover', { media: 'Digital', format: 'Homepage Takeover', dimensions: 'Billboard 970 × 250 · Wallpaper 2 × 160 × 600 · Mobile 320 × 100', fileType: 'HTML5 (ZIP) ou JPG/PNG', maxWeight: '200 KB por peça', notes: 'Cor de fundo da página em HEX.', leadDays: 7, deliverTo: 'Meio (SAPO)' }),
  S('audio', { media: 'Digital', format: 'Audio Ad 30s', dimensions: 'Companion 640 × 640 px', fileType: 'MP3 192 kbps ou WAV + JPG companion', duration: '30 s', audio: '-16 LUFS', notes: 'Locução + música com direitos para streaming.', leadDays: 7, deliverTo: 'AdOps (Spotify Ad Studio)' }),
  S('responsive', { media: 'Digital', format: 'Responsive Display', dimensions: 'Imagens 1200 × 628 e 1200 × 1200 · logótipo 1200 × 1200', fileType: 'JPG/PNG + texto', maxWeight: '5 MB por imagem', copy: '5 títulos × 30 car. · título longo 90 car. · 5 descrições × 90 car.', leadDays: 5, deliverTo: 'AdOps' }),
  // TV and radio
  S('tv-spot', { media: 'TV', format: 'Spot', dimensions: 'HD 1920 × 1080i, 25 fps', ratio: '16:9', fileType: 'MXF XDCAM HD 50 Mbps (ou ProRes 422)', duration: 'duração exata do spot, + 2 s de negro', audio: 'EBU R128: -23 LUFS, true peak -1 dBTP; estéreo', notes: 'Claquete com anunciante, título, duração e versão. Legendagem para acessibilidade quando pedida pelo canal.', leadDays: 3, deliverTo: 'Canais (via plataforma de distribuição: Peach/Adstream)' }),
  S('radio-spot', { media: 'Rádio', format: 'Spot', dimensions: '—', fileType: 'WAV 48 kHz, 24 bit (ou MP3 320 kbps)', duration: 'duração exata do spot', audio: 'Normalizado a -16 LUFS; mono ou estéreo', notes: 'Enviar guião com nome do spot e versão.', leadDays: 3, deliverTo: 'Estações de rádio' }),
  // Press
  S('press-full', { media: 'Imprensa', format: 'Página inteira', dimensions: 'conforme o título (ex.: 280 × 370 mm útil) + 5 mm de sangria', fileType: 'PDF/X-1a, CMYK', notes: 'Imagens a 300 dpi; textos a 10 mm do corte; cores Fogra39.', leadDays: 5, deliverTo: 'Meio (departamento de publicidade)' }),
  S('press-half', { media: 'Imprensa', format: 'Meia página', dimensions: 'conforme o título (ex.: 280 × 180 mm horizontal)', fileType: 'PDF/X-1a, CMYK', notes: 'Imagens a 300 dpi; sem sangria (salvo indicação).', leadDays: 5, deliverTo: 'Meio' }),
  // Outdoor
  S('mupi', { media: 'Exterior', format: 'Mupi 120x176', dimensions: '1200 × 1760 mm (visível 1160 × 1710 mm)', fileType: 'PDF alta resolução, CMYK', notes: 'Escala 1:1 a 100 dpi (ou 1:10 a 1.000 dpi). Produção e afixação pelo fornecedor.', leadDays: 10, deliverTo: 'Fornecedor de exterior (produção)' }),
  S('abrigo', { media: 'Exterior', format: 'Abrigo 120x176', dimensions: '1200 × 1760 mm', fileType: 'PDF alta resolução, CMYK', notes: 'Igual ao mupi; confirmar se é retroiluminado.', leadDays: 10, deliverTo: 'Fornecedor de exterior' }),
  S('outdoor', { media: 'Exterior', format: 'Outdoor 8x3', dimensions: '8.000 × 3.000 mm', fileType: 'PDF CMYK à escala 1:10 (800 × 300 mm a 300 dpi)', notes: 'Mensagem legível a 50 m: até 7 palavras.', leadDays: 10, deliverTo: 'Fornecedor de exterior (produção)' }),
  S('dooh', { media: 'Exterior', format: 'DOOH Spot 10s', dimensions: '1080 × 1920 px (vertical)', ratio: '9:16', fileType: 'MP4 (H.264) ou JPG', maxWeight: '50 MB', duration: '10 s', audio: 'Sem som', leadDays: 5, deliverTo: 'Fornecedor DOOH' }),
  // Cinema
  S('cinema', { media: 'Cinema', format: 'Spot cinema 30s', dimensions: 'DCP 2K Flat (1998 × 1080)', fileType: 'DCP (SMPTE), ou ProRes 4444 para conversão', duration: '30 s', audio: '5.1 (ou estéreo), -27 LKFS', notes: 'Inclui classificação etária quando aplicável.', leadDays: 10, deliverTo: 'Exibidor (NOS Audiovisuais)' }),
];

/** Best spec for a medium/vehicle/format: exact vehicle first, then any vehicle; TV/radio match by medium. */
export function findSpec(specs: FormatSpec[], media: string, vehicle: string, format: string): FormatSpec | undefined {
  const f = format.toLowerCase();
  const sameFormat = (s: FormatSpec) => s.media === media && (f === s.format.toLowerCase() || f.startsWith(s.format.toLowerCase()));
  return specs.find((s) => sameFormat(s) && s.vehicle === vehicle) ?? specs.find((s) => sameFormat(s) && !s.vehicle) ?? specs.find((s) => sameFormat(s));
}

// ---------- material requests (pedidos de materiais) ----------

export type PMStatus = 'Rascunho' | 'Enviado à agência' | 'Materiais recebidos' | 'Fechado';
export const PM_STATUSES: PMStatus[] = ['Rascunho', 'Enviado à agência', 'Materiais recebidos', 'Fechado'];

export interface PMItem {
  id: string;
  media: string;
  vehicle: string;
  format: string;
  start?: string;
  end?: string;
  /** Delivery deadline of this item. */
  due?: string;
  /** Pieces to produce: one file each (name follows the naming rules when built from the plan). */
  pieces: { name: string; creative: string; theme?: string; url?: string }[];
  spec: Omit<FormatSpec, 'id' | 'media' | 'vehicle' | 'format'>;
  received?: boolean;
}

export interface MaterialRequest {
  id: string;
  ref: string;
  clientId: string;
  campaignId?: string;
  title: string;
  brand?: string;
  agency?: string;
  agencyContact?: string;
  status: PMStatus;
  due?: string;
  notes?: string;
  items: PMItem[];
  createdBy: string;
  createdAt: string;
}

const DAY = 86400000;
/** Date `n` working days before `iso`. */
export function workingDaysBefore(iso: string, n: number) {
  const d = new Date(iso + 'T00:00:00Z');
  let left = n;
  while (left > 0) { d.setTime(d.getTime() - DAY); const w = d.getUTCDay(); if (w !== 0 && w !== 6) left--; }
  return d.toISOString().slice(0, 10);
}

export function nextPmRef(client: Client, pms: MaterialRequest[], year: number) {
  const prefix = `PM-${client.code}-${year}-`;
  const n = pms.filter((p) => p.ref.startsWith(prefix)).reduce((m, p) => Math.max(m, Number(p.ref.slice(prefix.length)) || 0), 0);
  return `${prefix}${String(n + 1).padStart(3, '0')}`;
}

export const specOf = (s?: FormatSpec): PMItem['spec'] => (s ? { dimensions: s.dimensions, fileType: s.fileType, maxWeight: s.maxWeight, duration: s.duration, ratio: s.ratio, copy: s.copy, audio: s.audio, notes: s.notes, leadDays: s.leadDays, deliverTo: s.deliverTo } : { dimensions: '', fileType: '', leadDays: 5 });

/**
 * Builds the items of a material request from a campaign plan: one item per vehicle × format,
 * with the pieces to produce named by the naming rules (ads for digital, pieces for offline),
 * the URL with UTMs for digital, the spec and the delivery deadline (start date − lead days).
 */
export function itemsFromPlan(campaign: Campaign, lines: PlanLine[], specs: FormatSpec[], pieceNames: (l: PlanLine) => { name: string; creative: string; theme?: string; url?: string }[]): PMItem[] {
  const groups = new Map<string, PlanLine[]>();
  for (const l of lines.filter((x) => x.campaignId === campaign.id)) {
    const k = `${l.media}|${l.platform}|${l.format}`;
    groups.set(k, [...(groups.get(k) ?? []), l]);
  }
  const order = ['Digital', 'TV', 'Rádio', 'Imprensa', 'Exterior', 'Cinema'];
  return [...groups.values()].sort((a, b) => order.indexOf(a[0].media) - order.indexOf(b[0].media) || a[0].start.localeCompare(b[0].start)).map((ls) => {
    const l = ls[0];
    const spec = findSpec(specs, l.media, l.platform, l.format);
    const start = ls.map((x) => x.start).sort()[0];
    const end = ls.map((x) => x.end).sort().slice(-1)[0];
    const sp = specOf(spec);
    if ((l.media === 'TV' || l.media === 'Rádio') && l.duration) sp.duration = `${l.duration} s (duração exata)`;
    const seen = new Set<string>();
    const pieces = ls.flatMap(pieceNames).filter((p) => (seen.has(p.name) ? false : (seen.add(p.name), true)));
    return { id: `pmi_${l.id}`, media: l.media, vehicle: l.platform, format: l.format, start, end, due: workingDaysBefore(start, sp.leadDays), pieces, spec: sp };
  });
}
