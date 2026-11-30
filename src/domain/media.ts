import type { BuyType, MetricKey, MetricValues } from './types';

/**
 * How each medium is planned: default channel/supplier/format, buy model and the
 * wording used for its specific fields. Digital keeps the online metrics; offline
 * media use GRP/CPP or insertions × unit price.
 */
export interface MediaProfile {
  channel: string;
  supplier: string;
  platform: string;
  format: string;
  buyType: BuyType;
  values: MetricValues;
  unitLabel: string; // what an "insertion" is in this medium
  unitPriceLabel: string;
  placementLabel?: string;
  durationLabel?: string;
  duration?: number;
}

export const MEDIA_PROFILES: Record<string, MediaProfile> = {
  Digital: { channel: 'Social', supplier: 'Meta', platform: 'Facebook & Instagram', format: 'Reels Video 15s', buyType: 'CPM',
    values: { gross: 10000, discountPct: 0, cpm: 4, ctr: 0.6, frequency: 2.5 }, unitLabel: 'Inserções', unitPriceLabel: 'Preço unitário' },
  TV: { channel: 'Generalista', supplier: 'Impresa', platform: 'SIC', format: 'Spot 30s', buyType: 'CPP',
    values: { gross: 200000, discountPct: 75, cpp: 420, reachPct: 55 }, unitLabel: 'Spots', unitPriceLabel: 'Preço por spot',
    placementLabel: 'Programa / daypart', durationLabel: 'Duração do spot (s)', duration: 30 },
  Rádio: { channel: 'Nacional', supplier: 'Grupo Renascença', platform: 'RFM', format: 'Spot 20s', buyType: 'Por inserção',
    values: { discountPct: 50, insertions: 120, unitPrice: 180 }, unitLabel: 'Spots', unitPriceLabel: 'Preço por spot',
    placementLabel: 'Horário / programa', durationLabel: 'Duração do spot (s)', duration: 20 },
  Imprensa: { channel: 'Diários', supplier: 'Global Media', platform: 'JN', format: 'Página inteira', buyType: 'Por inserção',
    values: { discountPct: 40, insertions: 4, unitPrice: 6500 }, unitLabel: 'Inserções', unitPriceLabel: 'Preço por inserção',
    placementLabel: 'Secção / posição' },
  Exterior: { channel: 'Mupis', supplier: 'JCDecaux', platform: 'Rede Mupis Lisboa', format: 'Mupi 120x176', buyType: 'Por inserção',
    values: { discountPct: 35, insertions: 200, unitPrice: 90 }, unitLabel: 'Faces', unitPriceLabel: 'Preço por face',
    placementLabel: 'Localização / circuito' },
  Cinema: { channel: 'Pré-sessão', supplier: 'NOS Audiovisuais', platform: 'NOS Cinemas', format: 'Spot cinema 30s', buyType: 'Por inserção',
    values: { discountPct: 30, insertions: 4, unitPrice: 7500 }, unitLabel: 'Semanas', unitPriceLabel: 'Preço por semana',
    placementLabel: 'Salas / circuito', durationLabel: 'Duração do spot (s)', duration: 30 },
};

export const profileOf = (media: string) => MEDIA_PROFILES[media] ?? MEDIA_PROFILES.Digital;

/** Field label adapted to the medium (e.g. "Spots" on TV, "Faces" in outdoor). */
export function metricLabel(k: MetricKey, media: string, fallback: string) {
  const p = profileOf(media);
  if (k === 'insertions' && media !== 'Digital') return p.unitLabel;
  if (k === 'unitPrice' && media !== 'Digital') return p.unitPriceLabel;
  return fallback;
}

export const ALL_MEDIA = ['Digital', 'TV', 'Rádio', 'Imprensa', 'Exterior', 'Cinema'];

/** Fixed colour of each medium, used everywhere (charts, flowcharts, tabs, Excel). */
export const MEDIA_COLOR: Record<string, string> = {
  Digital: '#2C6BED', TV: '#E4572E', Rádio: '#7A5AF8', Imprensa: '#0E9F6E', Exterior: '#E8A200', Cinema: '#D6336C',
};
export const mediaColor = (m: string) => MEDIA_COLOR[m] ?? '#8A94A6';

/** Flowchart by medium: one row per medium, with its total and the periods in which it is on air (overlapping insertions merged). */
export function mediaFlow(lines: { media: string; start: string; end: string; values: { total?: number } }[]) {
  const day = 86400000;
  const t = (d: string) => Date.parse(d + 'T00:00:00Z');
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return ALL_MEDIA.concat([...new Set(lines.map((l) => l.media))].filter((m) => !ALL_MEDIA.includes(m)))
    .map((media) => {
      const ls = lines.filter((l) => l.media === media && l.start && l.end).sort((a, b) => a.start.localeCompare(b.start));
      const ranges: { start: string; end: string }[] = [];
      for (const l of ls) {
        const last = ranges[ranges.length - 1];
        if (last && t(l.start) <= t(last.end) + day) { if (l.end > last.end) last.end = l.end; }
        else ranges.push({ start: l.start, end: l.end });
      }
      return { media, total: ls.reduce((a, l) => a + (l.values.total ?? 0), 0), insertions: ls.length, ranges: ranges.map((r) => ({ start: iso(t(r.start)), end: iso(t(r.end)) })) };
    })
    .filter((r) => r.insertions > 0);
}
