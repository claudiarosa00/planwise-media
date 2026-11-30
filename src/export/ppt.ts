import PptxGenJS from 'pptxgenjs';
import type { Audience, Campaign, Client, PlanLine, Settings, User } from '../domain/types';
import { aggregate } from '../engine/calc';
import { ALL_MEDIA, MEDIA_COLOR, mediaFlow, profileOf } from '../domain/media';
import { breakTotals, combinedReach } from '../domain/audiences';
import { segmentDescription } from '../domain/segmentation';
import { campaignMix } from '../domain/mix';
import { broadcastEval } from '../domain/broadcastEval';
import { breakdown, campaignReport, delivery, dimensionsFor, MEDIA_KPIS, ratios, RKEYS, type RKey } from '../domain/reporting';

/**
 * Client-facing PowerPoint decks (16:9), light and airy, with each medium's fixed colour:
 * - planDeckBytes: the media plan (cover, objectives, numbers, mix, flowchart, two slides per medium, audiences)
 * - reportDeckBytes: the campaign report, planned vs real
 */

const FONT = 'Arial';
const C = { ink: '141A23', soft: '5F6776', line: 'DDE2EA', band: 'F4F6FB', navy: '1F2A44', accent: '2C4BC7', accentSoft: 'E8EDFB', white: 'FFFFFF', grey: 'B8C0CC', good: '0E7C66', bad: 'B42318' };
const W = 13.333, H = 7.5, M = 0.6;
const hex = (m: string) => (MEDIA_COLOR[m] ?? '#8A94A6').slice(1).toUpperCase();
const tint = (h: string, k = 0.86) => [0, 2, 4].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - k) + 255 * k).toString(16).padStart(2, '0')).join('').toUpperCase();

const nf = (o: Intl.NumberFormatOptions = {}) => new Intl.NumberFormat('pt-PT', { useGrouping: 'always', ...o } as unknown as Intl.NumberFormatOptions);
const eur = (v?: number) => (v === undefined || !Number.isFinite(v) ? '—' : nf({ maximumFractionDigits: 0 }).format(v) + ' €');
const eur2 = (v?: number) => (v === undefined || !Number.isFinite(v) ? '—' : nf({ minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v) + ' €');
const int = (v?: number) => (v === undefined || !Number.isFinite(v) ? '—' : nf({ maximumFractionDigits: 0 }).format(v));
const dec = (v?: number, d = 1) => (v === undefined || !Number.isFinite(v) ? '—' : nf({ minimumFractionDigits: d, maximumFractionDigits: d }).format(v));
const big = (v?: number) => {
  if (v === undefined || !Number.isFinite(v)) return '—';
  if (Math.abs(v) >= 1e6) return `${dec(v / 1e6, 1)} M`;
  if (Math.abs(v) >= 1e4) return `${dec(v / 1e3, 0)} mil`;
  return int(v);
};
const pct = (v?: number, d = 1) => (v === undefined || !Number.isFinite(v) ? '—' : `${dec(v, d)}%`);
const dmy = (iso: string) => iso.split('-').reverse().join('/');
const dm = (iso: string) => iso.slice(8, 10) + '/' + iso.slice(5, 7);
const longDate = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', year: 'numeric' });
/** Scales column widths so the table fits exactly in `width`. */
const fitCols = (ws: number[], width: number) => { const t = ws.reduce((a, b) => a + b, 0); return ws.map((w) => (w / t) * width); };
const vehicleLabel = (m: string) => (m === 'Digital' ? 'Plataforma' : m === 'TV' ? 'Canal' : m === 'Rádio' ? 'Estação' : 'Suporte');
const net = (ls: PlanLine[]) => ls.reduce((a, l) => a + (l.values.net ?? 0), 0);
const total = (ls: PlanLine[]) => ls.reduce((a, l) => a + (l.values.total ?? 0), 0);
const sumBy = (ls: PlanLine[], key: (l: PlanLine) => string, v: (l: PlanLine) => number) => {
  const m = new Map<string, number>();
  for (const l of ls) m.set(key(l), (m.get(key(l)) ?? 0) + v(l));
  return [...m].sort((a, b) => b[1] - a[1]);
};

/** Investment per week of a set of insertions (spread pro rata over the days). */
function weekly(ls: PlanLine[], first: string, last: string) {
  const d0 = new Date(first + 'T00:00:00'); d0.setDate(d0.getDate() - ((d0.getDay() + 6) % 7));
  const end = new Date(last + 'T00:00:00').getTime();
  const weeks: { label: string; v: number }[] = [];
  for (let d = new Date(d0); d.getTime() <= end; d = new Date(d.getTime() + 7 * 86400000)) weeks.push({ label: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`, v: 0 });
  for (const l of ls) {
    const s = new Date(l.start + 'T00:00:00').getTime(), e = new Date(l.end + 'T00:00:00').getTime();
    const days = Math.max(1, Math.round((e - s) / 86400000) + 1);
    const perDay = (l.values.total ?? 0) / days;
    for (let t = s; t <= e; t += 86400000) { const i = Math.floor((t - d0.getTime()) / (7 * 86400000)); if (weeks[i]) weeks[i].v += perDay; }
  }
  return weeks;
}

export interface PptContext { campaign: Campaign; client?: Client; lines: PlanLine[]; settings: Settings; audiences: Audience[]; owner?: User }

/** Shared template: slide masters as functions. */
function deck(ctx: PptContext, footerTag: string) {
  const { campaign: c, settings } = ctx;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = settings.agency;
  pptx.company = settings.agency;
  pptx.theme = { headFontFace: FONT, bodyFontFace: FONT };
  let page = 0;
  const footer = (s: PptxGenJS.Slide) => {
    page++;
    s.addShape(pptx.ShapeType.line, { x: M, y: H - 0.5, w: W - 2 * M, h: 0, line: { color: C.line, width: 0.75 } });
    s.addText(`${c.client} · ${c.name} · ${footerTag}`, { x: M, y: H - 0.45, w: 8, h: 0.3, fontFace: FONT, fontSize: 9, color: C.soft });
    s.addText(`${settings.agency}   ${page}`, { x: W - M - 4, y: H - 0.45, w: 4, h: 0.3, fontFace: FONT, fontSize: 9, color: C.soft, align: 'right' });
  };
  const content = (title: string, sub?: string, color = C.accent) => {
    const s = pptx.addSlide();
    s.background = { color: C.white };
    s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.14, h: H, fill: { color }, line: { color } });
    s.addText(title, { x: M, y: 0.35, w: W - 2 * M, h: 0.6, fontFace: FONT, fontSize: 26, bold: true, color: C.navy });
    if (sub) s.addText(sub, { x: M, y: 0.92, w: W - 2 * M, h: 0.4, fontFace: FONT, fontSize: 13, color: C.soft });
    footer(s);
    return s;
  };
  const tiles = (s: PptxGenJS.Slide, items: [string, string, string?][], y: number, color = C.accent, h = 1.35, x0 = M, width = W - 2 * M) => {
    const n = items.length, gap = 0.22, w = (width - gap * (n - 1)) / n;
    items.forEach(([k, v, d], i) => {
      const x = x0 + i * (w + gap);
      s.addShape(pptx.ShapeType.roundRect, { x, y, w, h, fill: { color: C.band }, line: { color: C.line, width: 0.75 }, rectRadius: 0.08 });
      s.addShape(pptx.ShapeType.rect, { x, y, w: 0.07, h, fill: { color }, line: { color } });
      s.addText(k.toUpperCase(), { x: x + 0.22, y: y + 0.12, w: w - 0.3, h: 0.28, fontFace: FONT, fontSize: 9.5, bold: true, color: C.soft, charSpacing: 1 });
      s.addText(v, { x: x + 0.22, y: y + 0.38, w: w - 0.3, h: 0.5, fontFace: FONT, fontSize: n > 5 ? 19 : 22, bold: true, color: C.ink, fit: 'shrink' });
      if (d) s.addText(d, { x: x + 0.22, y: y + h - 0.38, w: w - 0.3, h: 0.28, fontFace: FONT, fontSize: 9.5, color: C.soft, fit: 'shrink' });
    });
  };
  const panel = (s: PptxGenJS.Slide, x: number, y: number, w: number, h: number, title: string) => {
    s.addShape(pptx.ShapeType.roundRect, { x, y, w, h, fill: { color: C.white }, line: { color: C.line, width: 0.75 }, rectRadius: 0.06 });
    s.addText(title.toUpperCase(), { x: x + 0.2, y: y + 0.1, w: w - 0.4, h: 0.3, fontFace: FONT, fontSize: 9.5, bold: true, color: C.soft, charSpacing: 1 });
  };
  const chartText = { catAxisLabelFontFace: FONT, valAxisLabelFontFace: FONT, catAxisLabelFontSize: 9, valAxisLabelFontSize: 8, catAxisLabelColor: C.soft, valAxisLabelColor: C.soft, valGridLine: { color: 'EEF1F5', size: 0.5 }, catGridLine: { style: 'none' as const }, catAxisLineShow: false, valAxisLineShow: false };
  const cell = (t: string, align: 'left' | 'right' = 'left', bold = false, color = C.ink) => ({ text: t, options: { align, bold, fontSize: 10, color } });
  const hcell = (t: string, col: string, align: 'left' | 'right' = 'left') => ({ text: t, options: { bold: true, color: col, fill: { color: tint(col, 0.9) }, align, fontSize: 10 } });
  const cover = (kicker: string, line2: string) => {
    const media = ALL_MEDIA.filter((m) => ctx.lines.some((l) => l.media === m));
    const s = pptx.addSlide();
    s.background = { color: C.white };
    s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: W * 0.42, h: H, fill: { color: C.accentSoft }, line: { color: C.accentSoft } });
    media.forEach((m, i) => s.addShape(pptx.ShapeType.rect, { x: 0, y: (H / media.length) * i, w: 0.22, h: H / media.length, fill: { color: hex(m) }, line: { color: hex(m) } }));
    s.addText(kicker, { x: 0.8, y: 1.0, w: 4.6, h: 0.4, fontFace: FONT, fontSize: 13, bold: true, color: C.accent, charSpacing: 3 });
    s.addText(c.client, { x: 0.8, y: 1.45, w: 4.6, h: 0.6, fontFace: FONT, fontSize: 22, bold: true, color: C.navy });
    s.addText(c.brand, { x: 0.8, y: 2.0, w: 4.6, h: 0.4, fontFace: FONT, fontSize: 14, color: C.soft });
    s.addText(media.flatMap((m, i) => [{ text: '●  ', options: { color: hex(m) } }, { text: m + (i < media.length - 1 ? '   ' : ''), options: { color: C.soft } }]),
      { x: 0.8, y: 5.9, w: 4.9, h: 0.4, fontFace: FONT, fontSize: 10, fit: 'shrink' });
    s.addText(c.name, { x: 6.2, y: 2.3, w: 6.5, h: 1.6, fontFace: FONT, fontSize: 40, bold: true, color: C.navy, valign: 'bottom', fit: 'shrink' });
    s.addShape(pptx.ShapeType.rect, { x: 6.25, y: 4.1, w: 1.2, h: 0.08, fill: { color: C.accent }, line: { color: C.accent } });
    s.addText(`${longDate(c.start)} – ${longDate(c.end)}`, { x: 6.2, y: 4.35, w: 6.5, h: 0.45, fontFace: FONT, fontSize: 16, color: C.ink });
    s.addText(line2, { x: 6.2, y: 4.85, w: 6.5, h: 0.4, fontFace: FONT, fontSize: 12, color: C.soft });
    s.addText(settings.agency, { x: 6.2, y: H - 1.0, w: 6.5, h: 0.4, fontFace: FONT, fontSize: 12, bold: true, color: C.navy });
  };
  const closing = (next: string) => {
    const media = ALL_MEDIA.filter((m) => ctx.lines.some((l) => l.media === m));
    const s = pptx.addSlide();
    s.background = { color: C.accentSoft };
    media.forEach((m, i) => s.addShape(pptx.ShapeType.rect, { x: (W / media.length) * i, y: H - 0.18, w: W / media.length, h: 0.18, fill: { color: hex(m) }, line: { color: hex(m) } }));
    s.addText('Obrigado', { x: M, y: 2.3, w: W - 2 * M, h: 1.0, fontFace: FONT, fontSize: 44, bold: true, color: C.navy, align: 'center' });
    s.addText(next, { x: 1.5, y: 3.5, w: W - 3, h: 0.5, fontFace: FONT, fontSize: 15, color: C.ink, align: 'center' });
    const who = ctx.owner ? `${ctx.owner.name}${ctx.owner.role ? ` · ${ctx.owner.role}` : ''}` : settings.agency;
    s.addText(who, { x: 1.5, y: 4.3, w: W - 3, h: 0.4, fontFace: FONT, fontSize: 13, bold: true, color: C.accent, align: 'center' });
  };
  const bytes = async () => (await pptx.write({ outputType: 'uint8array' })) as Uint8Array;
  return { pptx, content, tiles, panel, chartText, cell, hcell, cover, closing, bytes };
}

// =====================================================================================
// Media plan deck
// =====================================================================================

export async function planDeckBytes(ctx: PptContext): Promise<Uint8Array> {
  const { campaign: c, lines } = ctx;
  const D = deck(ctx, `Nº ${c.number}`);
  const { pptx, content, tiles, panel, chartText, cell, hcell } = D;
  pptx.title = `${c.name} · Plano de meios`;
  const t = aggregate(lines);
  const media = ALL_MEDIA.filter((m) => lines.some((l) => l.media === m));
  const first = [c.start, ...lines.map((l) => l.start)].sort()[0];
  const last = [c.end, ...lines.map((l) => l.end)].sort().slice(-1)[0];

  D.cover('PLANO DE MEIOS', `Nº ${c.number}  ·  ${campaignMix(lines).label}  ·  versão de ${dmy(new Date().toISOString().slice(0, 10))}`);

  // Objectives and rationale
  {
    const s = content('Objetivos e estratégia', `${c.objective} · ${c.funnel.join(' › ')}`);
    const facts: [string, string][] = [['Marca', c.brand], ['Objetivo', c.objective], ['Fases do funil', c.funnel.join(', ') || '—'], ['Período', `${dmy(c.start)} – ${dmy(c.end)}`], ['Budget aprovado', eur(c.budget)], ['Meios', media.join(', ')]];
    facts.forEach(([k, v], i) => {
      const y = 1.65 + i * 0.72;
      s.addText(k.toUpperCase(), { x: M, y, w: 3.6, h: 0.28, fontFace: FONT, fontSize: 9, bold: true, color: C.soft, charSpacing: 1 });
      s.addText(v, { x: M, y: y + 0.26, w: 3.6, h: 0.36, fontFace: FONT, fontSize: 14, bold: true, color: C.ink, fit: 'shrink' });
    });
    s.addShape(pptx.ShapeType.roundRect, { x: 4.7, y: 1.6, w: W - 4.7 - M, h: 5.1, fill: { color: C.band }, line: { color: C.line, width: 0.75 }, rectRadius: 0.08 });
    s.addText('O NOSSO RACIONAL', { x: 5.0, y: 1.8, w: 6, h: 0.3, fontFace: FONT, fontSize: 10, bold: true, color: C.accent, charSpacing: 2 });
    s.addText(c.rationale?.trim() || 'Racional do plano a preencher nos dados gerais da campanha.', { x: 5.0, y: 2.15, w: W - 5.0 - M - 0.3, h: 4.35, fontFace: FONT, fontSize: 13, color: C.ink, valign: 'top', paraSpaceAfter: 8, fit: 'shrink' });
  }

  // Big numbers
  {
    const s = content('O plano em números', `${lines.length} inserções em ${media.length} meios`);
    const tv = lines.filter((l) => l.media === 'TV');
    const grp = tv.reduce((a, l) => a + (l.values.grp ?? 0), 0);
    tiles(s, [
      ['Investimento', eur(t.total), c.budget ? `${pct((t.total / c.budget) * 100, 0)} do budget aprovado` : undefined],
      ['Impressões digitais', big(t.impressions), t.cpm ? `CPM médio ${eur2(t.cpm)}` : undefined],
      ['Cliques', big(t.clicks), t.ctr ? `CTR ${pct(t.ctr, 2)}` : undefined],
    ], 1.6, C.accent, 1.7);
    tiles(s, [
      ...(tv.length ? [['GRP de TV', dec(grp, 0), `cobertura estimada ${pct(combinedReach(tv.map((l) => l.values.reachPct ?? 0), grp, 'TV'), 0)}`] as [string, string, string?]] : []),
      ['Views de vídeo', big(t.views), t.cpv ? `CPV ${eur2(t.cpv)}` : undefined],
      ['Leads e conversões', `${big(t.leads)} / ${big(t.conversions)}`, t.cpl ? `CPL ${eur2(t.cpl)}` : undefined],
    ], 3.5, C.accent, 1.7);
    // weekly pressure of the whole plan
    const wk = weekly(lines, first, last);
    s.addChart(pptx.ChartType.bar, [{ name: 'Investimento', labels: wk.map((w) => w.label), values: wk.map((w) => Math.round(w.v)) }], {
      x: M, y: 5.3, w: W - 2 * M, h: 1.6, barDir: 'col', chartColors: [C.accent], barGapWidthPct: 40, ...chartText, valAxisHidden: true, valGridLine: { style: 'none' },
      showTitle: true, title: 'Investimento por semana', titleFontSize: 10, titleColor: C.soft, titleFontFace: FONT,
    });
  }

  // Media mix
  {
    const s = content('Distribuição do investimento', 'por meio');
    const rows = media.map((m) => ({ m, v: total(lines.filter((l) => l.media === m)) }));
    s.addChart(pptx.ChartType.doughnut, [{ name: 'Investimento', labels: rows.map((r) => r.m), values: rows.map((r) => Math.round(r.v)) }], {
      x: M, y: 1.5, w: 5.4, h: 5.2, holeSize: 62, chartColors: rows.map((r) => hex(r.m)), showLegend: false, showPercent: true, showValue: false,
      dataLabelColor: C.white, dataLabelFontSize: 11, dataLabelFontBold: true, dataLabelFontFace: FONT,
    });
    s.addText([{ text: eur(t.total), options: { fontSize: 22, bold: true, color: C.navy, breakLine: true } }, { text: 'investimento total', options: { fontSize: 11, color: C.soft } }],
      { x: M + 1.45, y: 3.55, w: 2.5, h: 1.0, align: 'center', fontFace: FONT });
    const tbl = [[hcell('Meio', C.navy), hcell('Investimento', C.navy, 'right'), hcell('% do total', C.navy, 'right'), hcell('Inserções', C.navy, 'right')],
      ...rows.map((r) => [{ text: `●  ${r.m}`, options: { bold: true, color: hex(r.m), fontSize: 12 } }, cell(eur(r.v), 'right'), cell(pct(t.total ? (r.v / t.total) * 100 : 0), 'right'), cell(String(lines.filter((l) => l.media === r.m).length), 'right')]),
      [cell('Total', 'left', true), cell(eur(t.total), 'right', true), cell('100%', 'right', true), cell(String(lines.length), 'right', true)]];
    s.addTable(tbl as PptxGenJS.TableRow[], { x: 6.6, y: 1.8, w: W - 6.6 - M, colW: [2.2, 1.6, 1.3, 1.033], fontFace: FONT, rowH: 0.48, border: { type: 'solid', color: C.line, pt: 0.75 }, valign: 'middle' });
  }

  // Flowchart by medium
  {
    const s = content('Calendário de ativação', 'flowchart semanal por meio');
    const rows = mediaFlow(lines);
    const d0 = new Date(first + 'T00:00:00'); d0.setDate(d0.getDate() - ((d0.getDay() + 6) % 7));
    const d1 = new Date(last + 'T00:00:00');
    const weeks: Date[] = []; for (let d = new Date(d0); d <= d1; d = new Date(d.getTime() + 7 * 86400000)) weeks.push(d);
    const x0 = M + 2.2, gw = W - M - x0, wk = gw / weeks.length, y0 = 1.75, rh = Math.min(0.62, 4.4 / Math.max(rows.length, 1));
    const span = d1.getTime() + 86400000 - d0.getTime();
    const every = Math.max(1, Math.ceil(weeks.length / 14));
    weeks.forEach((w, i) => {
      if (i % every === 0) s.addText(`${String(w.getDate()).padStart(2, '0')}/${String(w.getMonth() + 1).padStart(2, '0')}`, { x: x0 + i * wk, y: y0 - 0.35, w: wk * every, h: 0.3, fontFace: FONT, fontSize: 9, color: C.soft });
      s.addShape(pptx.ShapeType.line, { x: x0 + i * wk, y: y0, w: 0, h: rh * rows.length, line: { color: C.line, width: 0.5 } });
    });
    rows.forEach((r, i) => {
      const y = y0 + i * rh;
      s.addShape(pptx.ShapeType.line, { x: M, y: y + rh, w: W - 2 * M, h: 0, line: { color: C.line, width: 0.5 } });
      s.addText([{ text: '●  ', options: { color: hex(r.media) } }, { text: r.media, options: { bold: true, color: C.ink } }], { x: M, y, w: 1.4, h: rh, fontFace: FONT, fontSize: 12, valign: 'middle' });
      s.addText(eur(r.total), { x: M + 1.2, y, w: 0.95, h: rh, fontFace: FONT, fontSize: 10, color: C.soft, align: 'right', valign: 'middle' });
      for (const g of r.ranges) {
        const a = (new Date(g.start + 'T00:00:00').getTime() - d0.getTime()) / span, b = (new Date(g.end + 'T00:00:00').getTime() + 86400000 - d0.getTime()) / span;
        s.addShape(pptx.ShapeType.roundRect, { x: x0 + a * gw, y: y + rh * 0.25, w: Math.max(0.06, (b - a) * gw), h: rh * 0.5, fill: { color: hex(r.media) }, line: { color: hex(r.media) }, rectRadius: 0.05 });
      }
    });
  }

  // Per medium: an overview slide with charts, then the insertions
  for (const m of media) {
    const ls = lines.filter((l) => l.media === m);
    const mt = aggregate(ls);
    const col = hex(m);
    const unit = profileOf(m).unitLabel;
    const units = ls.reduce((a, l) => a + (l.values.insertions ?? 0), 0);
    const bc = m === 'TV' || m === 'Rádio';
    const kpis: [string, string, string?][] = m === 'Digital'
      ? [['Investimento', eur(mt.total), `${pct(t.total ? (mt.total / t.total) * 100 : 0, 0)} do plano`], ['Impressões', big(mt.impressions), mt.cpm ? `CPM ${eur2(mt.cpm)}` : undefined], ['Cliques', big(mt.clicks), mt.ctr ? `CTR ${pct(mt.ctr, 2)}` : undefined], ['Views', big(mt.views), mt.cpv ? `CPV ${eur2(mt.cpv)}` : undefined], ['Leads / conv.', `${big(mt.leads)} / ${big(mt.conversions)}`, mt.cpl ? `CPL ${eur2(mt.cpl)}` : undefined]]
      : bc
        ? (() => { const ev = broadcastEval(ls); return [['Investimento', eur(mt.total), `${pct(t.total ? (mt.total / t.total) * 100 : 0, 0)} do plano`], ['GRP', dec(ev.grp, 0), ev.cpp ? `CPP ${eur(ev.cpp)}` : undefined], ['Contactados', big(ev.contacted), `de ${big(ev.universe)} do target ${ev.targetLabel}`], ['Cobertura 1+', pct(ev.reach, 0), `OTS ${dec(ev.ots, 1)} · 3+ ${pct(ev.reach3, 0)}`], ['Spots', int(ev.spots), `${pct(ev.primePct, 0)} em prime-time`]] as [string, string, string?][]; })()
        : [['Investimento', eur(mt.total), `${pct(t.total ? (mt.total / t.total) * 100 : 0, 0)} do plano`], [unit, int(units), units ? `${eur(net(ls) / units)} cada` : undefined], ['Suportes', String(new Set(ls.map((l) => l.platform)).size)], ...(mt.impressions ? [['Impressões', big(mt.impressions), mt.cpm ? `CPM ${eur2(mt.cpm)}` : undefined] as [string, string, string?]] : [])];

    // overview with charts
    {
      const s = content(m, `${ls.length} ${ls.length === 1 ? 'inserção' : 'inserções'} · ${dmy(ls.map((l) => l.start).sort()[0])} – ${dmy(ls.map((l) => l.end).sort().slice(-1)[0])}`, col);
      tiles(s, kpis, 1.45, col, 1.15);
      const y = 2.85, h = 3.95, gap = 0.25, w1 = 4.4, w2 = 3.5, w3 = W - 2 * M - w1 - w2 - 2 * gap;
      // 1 · investment (or GRP) by vehicle
      const byV = bc ? sumBy(ls, (l) => l.platform, (l) => l.values.grp ?? 0) : sumBy(ls, (l) => l.platform, (l) => l.values.total ?? 0);
      const topV = byV.slice(0, 7).reverse();
      panel(s, M, y, w1, h, bc ? `GRP por ${vehicleLabel(m).toLowerCase()}` : `Investimento por ${vehicleLabel(m).toLowerCase()}`);
      s.addChart(pptx.ChartType.bar, [{ name: bc ? 'GRP' : 'Investimento', labels: topV.map(([k]) => k), values: topV.map(([, v]) => Math.round(v)) }], {
        x: M + 0.1, y: y + 0.4, w: w1 - 0.2, h: h - 0.5, barDir: 'bar', chartColors: [col], barGapWidthPct: 45, ...chartText, valAxisHidden: true, valGridLine: { style: 'none' },
        showValue: true, dataLabelFontSize: 9, dataLabelColor: C.ink, dataLabelFontFace: FONT, dataLabelFormatCode: bc ? '#,##0' : '#,##0 €', dataLabelPosition: 'outEnd',
      });
      // 2 · split doughnut: funnel (digital), prime-time (TV/radio) or format (others)
      let split: [string, number][], splitTitle: string;
      if (m === 'Digital') { split = sumBy(ls, (l) => l.funnel, (l) => l.values.total ?? 0); splitTitle = 'Por fase do funil'; }
      else if (bc) {
        const prime = ls.reduce((a, l) => a + (l.breakPlan ? breakTotals(l).primeGrp : 0), 0);
        const g = ls.reduce((a, l) => a + (l.breakPlan ? breakTotals(l).grp : 0), 0);
        split = g ? [[m === 'TV' ? 'Prime-time' : 'Drive-time', prime], ['Restantes faixas', Math.max(0, g - prime)]] : sumBy(ls, (l) => l.format, (l) => l.values.total ?? 0);
        splitTitle = g ? 'GRP por faixa horária' : 'Por formato';
      } else { split = sumBy(ls, (l) => l.format, (l) => l.values.total ?? 0); splitTitle = 'Por formato'; }
      split = split.slice(0, 5);
      const shades = [col, tint(col, 0.35), tint(col, 0.55), tint(col, 0.72), tint(col, 0.85)];
      panel(s, M + w1 + gap, y, w2, h, splitTitle);
      s.addChart(pptx.ChartType.doughnut, [{ name: splitTitle, labels: split.map(([k]) => k), values: split.map(([, v]) => Math.round(v)) }], {
        x: M + w1 + gap + 0.1, y: y + 0.4, w: w2 - 0.2, h: h - 0.5, holeSize: 55, chartColors: shades, showPercent: true, showValue: false, dataLabelColor: C.ink, dataLabelFontSize: 9, dataLabelFontFace: FONT,
        showLegend: true, legendPos: 'b', legendFontSize: 9, legendFontFace: FONT, legendColor: C.soft,
      });
      // 3 · weekly pressure
      const wk = weekly(ls, first, last);
      panel(s, M + w1 + w2 + 2 * gap, y, w3, h, 'Investimento por semana');
      s.addChart(pptx.ChartType.bar, [{ name: 'Investimento', labels: wk.map((x) => x.label), values: wk.map((x) => Math.round(x.v)) }], {
        x: M + w1 + w2 + 2 * gap + 0.1, y: y + 0.4, w: w3 - 0.2, h: h - 0.5, barDir: 'col', chartColors: [col], barGapWidthPct: 35, ...chartText, valAxisLabelFormatCode: '#,##0 €',
      });
      // unit-cost strip for digital
      if (m === 'Digital') {
        const r = ratios({ spend: net(ls), impressions: mt.impressions, clicks: mt.clicks, views: mt.views, leads: mt.leads, conversions: mt.conversions, grp: 0, insertions: 0 });
        s.addText(`CPM ${eur2(r.cpm)}   ·   CTR ${pct(r.ctr, 2)}   ·   CPC ${eur2(r.cpc)}   ·   CPL ${eur2(r.cpl)}   ·   CPA ${eur2(r.cpa)}`, { x: M, y: H - 0.85, w: W - 2 * M, h: 0.3, fontFace: FONT, fontSize: 10, color: C.soft, align: 'center' });
      }
    }

    // insertions table (continued slides when there are many)
    const per = 10;
    for (let p = 0; p * per < ls.length; p++) {
      const chunk = ls.slice(p * per, p * per + per);
      const s = content(`${m} · inserções`, p ? 'continuação' : `${ls.length} ${ls.length === 1 ? 'inserção' : 'inserções'} · ${eur(mt.total)}`, col);
      const metricH = m === 'Digital' ? 'Impressões' : bc ? 'GRP' : unit;
      const metric2H = m === 'Digital' ? 'Cliques' : bc ? 'Spots' : 'Preço un.';
      const metric = (l: PlanLine) => (m === 'Digital' ? big(l.values.impressions) : bc ? dec(l.values.grp, 0) : int(l.values.insertions));
      const metric2 = (l: PlanLine) => (m === 'Digital' ? big(l.values.clicks) : bc ? int(l.values.insertions) : l.values.insertions ? eur((l.values.net ?? 0) / l.values.insertions) : '—');
      const share = (l: PlanLine) => (mt.total ? (l.values.total ?? 0) / mt.total : 0);
      const rows: PptxGenJS.TableRow[] = [
        [hcell(vehicleLabel(m), col), hcell('Formato', col), hcell(m === 'Digital' ? 'Objetivo' : 'Programa / posição', col), hcell('Período', col), hcell(metricH, col, 'right'), hcell(metric2H, col, 'right'), hcell('Investimento', col, 'right'), hcell('% do meio', col, 'right')],
        ...chunk.map((l) => [cell(l.platform, 'left', true), cell(l.format), cell(m === 'Digital' ? l.objective : l.placement || '—'), cell(`${dm(l.start)} – ${dm(l.end)}`), cell(metric(l), 'right'), cell(metric2(l), 'right'), cell(eur(l.values.total), 'right', true), cell(pct(share(l) * 100, 0), 'right', false, C.soft)]),
      ];
      s.addTable(rows, { x: M, y: 1.5, w: W - 2 * M, colW: [2.3, 2.4, 2.1, 1.4, 1.1, 1.05, 1.25, 0.533], fontFace: FONT, rowH: 0.42, border: { type: 'solid', color: C.line, pt: 0.5 }, valign: 'middle', autoPage: false });
    }
  }

  // Digital audiences in plain words
  const dig = lines.filter((l) => l.media === 'Digital');
  if (dig.length) {
    const segs = new Map<string, { desc: string; where: Set<string> }>();
    for (const l of dig) for (const sg of l.segments) {
      const e = segs.get(sg) ?? { desc: segmentDescription(sg, l, ctx.audiences), where: new Set<string>() };
      e.where.add(l.platform);
      segs.set(sg, e);
    }
    const all = [...segs].sort((a, b) => a[0].localeCompare(b[0]));
    const per = 9, col = hex('Digital');
    for (let p = 0; p * per < all.length; p++) {
      const s = content('A quem vamos falar', p ? 'audiências digitais · continuação' : 'audiências digitais e o que significam', col);
      const rows: PptxGenJS.TableRow[] = [[hcell('Audiência', col), hcell('Quem é', col), hcell('Onde', col)],
        ...all.slice(p * per, p * per + per).map(([name, e]) => [{ text: name, options: { fontFace: 'Consolas', fontSize: 9, color: C.ink } }, cell(e.desc), cell([...e.where].join(', '))])];
      s.addTable(rows, { x: M, y: 1.55, w: W - 2 * M, colW: [3.4, 6.2, 2.533], fontFace: FONT, fontSize: 10, border: { type: 'solid', color: C.line, pt: 0.5 }, valign: 'middle', autoPage: false });
    }
  }

  D.closing(`Próximos passos: validação do plano, envio das criatividades e arranque a ${longDate(c.start)}.`);
  return D.bytes();
}

// =====================================================================================
// Reporting deck: planned vs real
// =====================================================================================

export async function reportDeckBytes(ctx: PptContext, day: string): Promise<Uint8Array> {
  const { campaign: c, lines } = ctx;
  const D = deck(ctx, `Reporting até ${dmy(day)}`);
  const { pptx, content, tiles, panel, chartText, cell, hcell } = D;
  pptx.title = `${c.name} · Reporting`;
  const rep = campaignReport(lines, day);
  const T = rep.total;
  const label = (k: RKey) => RKEYS.find((x) => x.k === k)!.label;
  const fig = (k: RKey, v: number) => (k === 'spend' ? eur(v) : k === 'grp' ? dec(v, 0) : big(v));
  const shareTxt = (r: number, p: number) => { const d = delivery(r, p); return d === undefined ? '—' : pct(d * 100, 0); };

  D.cover('REPORTING DE CAMPANHA', `Planeado vs real · dados até ${longDate(day)}`);

  // Summary
  {
    const s = content('Resumo da campanha', `execução até ${longDate(day)} · ${pct(delivery(T.expected.spend, T.planned.spend)! * 100, 0)} do período decorrido em investimento`);
    const head: RKey[] = (['spend', 'impressions', 'clicks', 'views', 'leads', 'grp'] as RKey[]).filter((k) => T.planned[k] > 0).slice(0, 5);
    tiles(s, head.map((k) => [label(k), fig(k, T.real[k]), `${shareTxt(T.real[k], T.planned[k])} de ${fig(k, T.planned[k])} planeado`]), 1.45, C.accent, 1.25);
    const y = 2.95, h = 3.85;
    panel(s, M, y, 7.4, h, 'Investimento por meio · planeado, esperado à data e real');
    s.addChart(pptx.ChartType.bar, [
      { name: 'Planeado', labels: rep.byMedia.map((m) => m.media), values: rep.byMedia.map((m) => Math.round(m.planned.spend)) },
      { name: 'Esperado à data', labels: rep.byMedia.map((m) => m.media), values: rep.byMedia.map((m) => Math.round(m.expected.spend)) },
      { name: 'Real', labels: rep.byMedia.map((m) => m.media), values: rep.byMedia.map((m) => Math.round(m.real.spend)) },
    ], { x: M + 0.1, y: y + 0.4, w: 7.2, h: h - 0.5, barDir: 'col', barGrouping: 'clustered', chartColors: [C.grey, 'DDE2EA', C.accent], barGapWidthPct: 60, ...chartText, valAxisLabelFormatCode: '#,##0 €', showLegend: true, legendPos: 'b', legendFontSize: 9, legendFontFace: FONT });
    // unit costs
    const p = ratios(T.planned), q = ratios(T.real);
    const rows: PptxGenJS.TableRow[] = [[hcell('KPI', C.navy), hcell('Planeado', C.navy, 'right'), hcell('Real', C.navy, 'right'), hcell('Var.', C.navy, 'right')]];
    for (const [k, a, b, money] of [['CPM', p.cpm, q.cpm, true], ['CTR', p.ctr, q.ctr, false], ['CPC', p.cpc, q.cpc, true], ['CPL', p.cpl, q.cpl, true], ['CPA', p.cpa, q.cpa, true], ['CPP', p.cpp, q.cpp, true]] as [string, number | undefined, number | undefined, boolean][]) {
      if (a === undefined) continue;
      const v = b !== undefined && a ? b / a - 1 : undefined;
      const good = v === undefined ? undefined : k === 'CTR' ? v >= 0 : v <= 0;
      rows.push([cell(k, 'left', true), cell(money ? eur2(a) : pct(a, 2), 'right'), cell(b === undefined ? '—' : money ? eur2(b) : pct(b, 2), 'right', true), cell(v === undefined ? '—' : `${v > 0 ? '+' : ''}${pct(v * 100, 0)}`, 'right', true, good === undefined ? C.soft : good ? C.good : C.bad)]);
    }
    panel(s, M + 7.65, y, W - 2 * M - 7.65, h, 'Custos unitários');
    s.addTable(rows, { x: M + 7.85, y: y + 0.5, w: W - 2 * M - 8.05, colW: [1.1, 1.25, 1.25, 0.833], fontFace: FONT, rowH: 0.42, border: { type: 'solid', color: C.line, pt: 0.5 }, valign: 'middle' });
  }

  // Insights written by the team (overall and per medium)
  {
    const ins = c.insights;
    const blocks = [['Campanha', ins?.general ?? '', C.accent], ...rep.byMedia.map((m) => [m.media, ins?.media?.[m.media] ?? '', hex(m.media)])].filter(([, t]) => t.trim()) as [string, string, string][];
    if (blocks.length) {
      const per = 4;
      for (let p0 = 0; p0 < blocks.length; p0 += per) {
        const s = content('Principais insights', p0 ? 'continuação' : 'leitura do desempenho e recomendações');
        const chunk = blocks.slice(p0, p0 + per);
        const cols2 = chunk.length > 1 ? 2 : 1, gap = 0.3, w = (W - 2 * M - gap * (cols2 - 1)) / cols2, rowsN = Math.ceil(chunk.length / cols2), h = (5.3 - gap * (rowsN - 1)) / rowsN;
        chunk.forEach(([k, t, colr], i) => {
          const x = M + (i % cols2) * (w + gap), y = 1.45 + Math.floor(i / cols2) * (h + gap);
          s.addShape(pptx.ShapeType.roundRect, { x, y, w, h, fill: { color: C.band }, line: { color: C.line, width: 0.75 }, rectRadius: 0.08 });
          s.addShape(pptx.ShapeType.rect, { x, y, w: 0.07, h, fill: { color: colr }, line: { color: colr } });
          s.addText(k.toUpperCase(), { x: x + 0.25, y: y + 0.12, w: w - 0.4, h: 0.3, fontFace: FONT, fontSize: 10, bold: true, color: colr, charSpacing: 1 });
          s.addText(t.trim(), { x: x + 0.25, y: y + 0.45, w: w - 0.45, h: h - 0.6, fontFace: FONT, fontSize: 12, color: C.ink, valign: 'top', fit: 'shrink', paraSpaceAfter: 6 });
        });
      }
    }
  }

  // Per medium
  for (const m of rep.byMedia) {
    const col = hex(m.media);
    const s = content(m.media, `${m.lines.length} ${m.lines.length === 1 ? 'inserção' : 'inserções'} · ${shareTxt(m.real.spend, m.planned.spend)} do investimento planeado executado${m.alerts ? ` · ${m.alerts} com alerta de ritmo` : ''}`, col);
    const ks: RKey[] = ['spend', ...(MEDIA_KPIS[m.media] ?? []).filter((k) => m.planned[k] > 0)].slice(0, 5) as RKey[];
    tiles(s, ks.map((k) => [label(k), fig(k, m.real[k]), `${shareTxt(m.real[k], m.planned[k])} de ${fig(k, m.planned[k])}`]), 1.45, col, 1.15);
    const y = 2.8;
    // chart: planned vs real by vehicle
    const vehicles = [...new Set(m.lines.map((r) => r.line.platform))].slice(0, 8);
    const sumV = (v: string, key: 'planned' | 'real') => m.lines.filter((r) => r.line.platform === v).reduce((a, r) => a + r[key].spend, 0);
    panel(s, M, y, 5.0, 4.0, `Investimento por ${vehicleLabel(m.media).toLowerCase()}`);
    s.addChart(pptx.ChartType.bar, [
      { name: 'Planeado', labels: vehicles, values: vehicles.map((v) => Math.round(sumV(v, 'planned'))) },
      { name: 'Real', labels: vehicles, values: vehicles.map((v) => Math.round(sumV(v, 'real'))) },
    ], { x: M + 0.1, y: y + 0.4, w: 4.8, h: 3.5, barDir: 'bar', barGrouping: 'clustered', chartColors: [C.grey, col], barGapWidthPct: 50, ...chartText, valAxisLabelFormatCode: '#,##0 €', showLegend: true, legendPos: 'b', legendFontSize: 9, legendFontFace: FONT });
    // table of insertions
    const kk = (MEDIA_KPIS[m.media] ?? []).filter((k) => m.planned[k] > 0)[0];
    const rows: PptxGenJS.TableRow[] = [[hcell(vehicleLabel(m.media), col), hcell('Formato', col), hcell('Planeado', col, 'right'), hcell('Real', col, 'right'), hcell('Exec.', col, 'right'), ...(kk ? [hcell(`${label(kk)} real`, col, 'right')] : []), hcell('Ritmo', col)]];
    for (const r of m.lines.slice(0, 9)) {
      const st = r.status;
      rows.push([cell(r.line.platform, 'left', true), cell(r.line.format), cell(eur(r.planned.spend), 'right'), cell(r.line.actual?.spend !== undefined ? eur(r.real.spend) : '—', 'right', true), cell(shareTxt(r.real.spend, r.planned.spend), 'right'),
        ...(kk ? [cell(r.line.actual ? fig(kk, r.real[kk]) : '—', 'right')] : []), cell(st, 'left', true, st === 'Abaixo' ? C.bad : st === 'Acima' ? 'B54708' : st === 'Em linha' || st === 'Concluída' ? C.good : C.soft)]);
    }
    s.addTable(rows, { x: M + 5.25, y, w: W - 2 * M - 5.25, colW: fitCols(kk ? [1.6, 1.75, 1.05, 1.05, 0.7, 1.0, 0.95] : [1.9, 2.0, 1.15, 1.15, 0.75, 0.95], W - 2 * M - 5.25), fontFace: FONT, fontSize: 10, rowH: 0.38, border: { type: 'solid', color: C.line, pt: 0.5 }, valign: 'middle', autoPage: false });
    if (m.lines.length > 9) s.addText(`+ ${m.lines.length - 9} inserções no ficheiro Excel de reporting`, { x: M + 5.25, y: H - 0.85, w: 6, h: 0.3, fontFace: FONT, fontSize: 9, color: C.soft });

    // detail slides: three dimensions per slide (format, theme, segment, creative, spot, daypart…)
    const dims = dimensionsFor(m.media).filter((d) => d.key !== 'platform' && breakdown(m.lines, d).length > 1);
    for (let p0 = 0; p0 < dims.length; p0 += 3) {
      const group = dims.slice(p0, p0 + 3);
      const sd = content(`${m.media} · detalhe`, group.map((d) => d.label).join(' · '), col);
      const gap = 0.25, w = (W - 2 * M - gap * 2) / 3;
      group.forEach((d, i) => {
        const x = M + i * (w + gap), rows = breakdown(m.lines, d);
        panel(sd, x, 1.45, w, 5.4, `Por ${d.label.toLowerCase()}`);
        const top = rows.slice(0, 7).reverse();
        sd.addChart(pptx.ChartType.bar, [
          { name: 'Planeado', labels: top.map((r) => (r.value.length > 22 ? r.value.slice(0, 21) + '…' : r.value)), values: top.map((r) => Math.round(r.planned.spend)) },
          { name: 'Real', labels: top.map((r) => (r.value.length > 22 ? r.value.slice(0, 21) + '…' : r.value)), values: top.map((r) => Math.round(r.real.spend)) },
        ], { x: x + 0.05, y: 1.8, w: w - 0.1, h: 2.5, barDir: 'bar', barGrouping: 'clustered', chartColors: [C.grey, col], barGapWidthPct: 40, ...chartText, valAxisHidden: true, valGridLine: { style: 'none' }, catAxisLabelFontSize: 8, showLegend: false });
        const tr: PptxGenJS.TableRow[] = [[hcell(d.label, col), hcell('Real', col, 'right'), hcell('Exec.', col, 'right')],
          ...rows.slice(0, 6).map((r) => [cell(r.value.length > 26 ? r.value.slice(0, 25) + '…' : r.value), cell(eur(r.real.spend), 'right', true), cell(shareTxt(r.real.spend, r.planned.spend), 'right')])];
        sd.addTable(tr, { x: x + 0.15, y: 4.4, w: w - 0.3, colW: fitCols([2.1, 1.1, 0.7], w - 0.3), fontFace: FONT, fontSize: 9, rowH: 0.3, border: { type: 'solid', color: C.line, pt: 0.5 }, valign: 'middle', autoPage: false });
        if (d.allocated) sd.addText('real repartido pelo peso no plano', { x: x + 0.15, y: 6.55, w: w - 0.3, h: 0.25, fontFace: FONT, fontSize: 8, italic: true, color: C.soft });
      });
    }
  }

  D.closing('Próximo reporting com os dados atualizados das plataformas e dos fornecedores.');
  return D.bytes();
}
