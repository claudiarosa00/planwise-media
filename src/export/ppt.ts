import PptxGenJS from 'pptxgenjs';
import type { Audience, Campaign, Client, PlanLine, Settings, User } from '../domain/types';
import { aggregate } from '../engine/calc';
import { ALL_MEDIA, MEDIA_COLOR, mediaFlow, profileOf } from '../domain/media';
import { combinedReach } from '../domain/audiences';
import { segmentDescription } from '../domain/segmentation';
import { campaignMix } from '../domain/mix';

/**
 * Client-facing PowerPoint of a campaign plan (16:9): cover, objectives and rationale,
 * big numbers, media mix, flowchart, one slide per medium and the digital audiences.
 * Light, airy layout with each medium's fixed colour.
 */

const FONT = 'Arial';
const C = { ink: '141A23', soft: '5F6776', line: 'DDE2EA', band: 'F4F6FB', navy: '1F2A44', accent: '2C4BC7', accentSoft: 'E8EDFB', white: 'FFFFFF' };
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

export interface PptContext { campaign: Campaign; client?: Client; lines: PlanLine[]; settings: Settings; audiences: Audience[]; owner?: User }

export async function planDeckBytes(ctx: PptContext): Promise<Uint8Array> {
  const { campaign: c, lines, settings } = ctx;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = settings.agency;
  pptx.company = settings.agency;
  pptx.title = `${c.name} · Plano de meios`;
  pptx.theme = { headFontFace: FONT, bodyFontFace: FONT };
  let page = 0;

  const footer = (s: PptxGenJS.Slide) => {
    page++;
    s.addShape(pptx.ShapeType.line, { x: M, y: H - 0.5, w: W - 2 * M, h: 0, line: { color: C.line, width: 0.75 } });
    s.addText(`${c.client} · ${c.name} · Nº ${c.number}`, { x: M, y: H - 0.45, w: 8, h: 0.3, fontFace: FONT, fontSize: 9, color: C.soft });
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
  const tiles = (s: PptxGenJS.Slide, items: [string, string, string?][], y: number, color = C.accent, h = 1.35) => {
    const n = items.length, gap = 0.25, w = (W - 2 * M - gap * (n - 1)) / n;
    items.forEach(([k, v, d], i) => {
      const x = M + i * (w + gap);
      s.addShape(pptx.ShapeType.roundRect, { x, y, w, h, fill: { color: C.band }, line: { color: C.line, width: 0.75 }, rectRadius: 0.08 });
      s.addShape(pptx.ShapeType.rect, { x, y, w: 0.07, h, fill: { color }, line: { color } });
      s.addText(k.toUpperCase(), { x: x + 0.25, y: y + 0.14, w: w - 0.35, h: 0.3, fontFace: FONT, fontSize: 10, bold: true, color: C.soft, charSpacing: 1 });
      s.addText(v, { x: x + 0.25, y: y + 0.42, w: w - 0.35, h: 0.55, fontFace: FONT, fontSize: n > 5 ? 20 : 24, bold: true, color: C.ink, fit: 'shrink' });
      if (d) s.addText(d, { x: x + 0.25, y: y + h - 0.42, w: w - 0.35, h: 0.3, fontFace: FONT, fontSize: 10, color: C.soft });
    });
  };
  const head = (t: string, align: 'left' | 'right' = 'left', color = C.navy) => ({ text: t, options: { bold: true, color, fill: { color: C.band }, align, fontSize: 10 } });
  const cell = (t: string, align: 'left' | 'right' = 'left', bold = false) => ({ text: t, options: { align, bold, fontSize: 10, color: C.ink } });

  const t = aggregate(lines);
  const media = ALL_MEDIA.filter((m) => lines.some((l) => l.media === m));
  const net = (ls: PlanLine[]) => ls.reduce((a, l) => a + (l.values.net ?? 0), 0);

  // 1 · Cover
  {
    const s = pptx.addSlide();
    s.background = { color: C.white };
    s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: W * 0.42, h: H, fill: { color: C.accentSoft }, line: { color: C.accentSoft } });
    media.forEach((m, i) => s.addShape(pptx.ShapeType.rect, { x: 0, y: (H / media.length) * i, w: 0.22, h: H / media.length, fill: { color: hex(m) }, line: { color: hex(m) } }));
    s.addText('PLANO DE MEIOS', { x: 0.8, y: 1.0, w: 4.6, h: 0.4, fontFace: FONT, fontSize: 13, bold: true, color: C.accent, charSpacing: 3 });
    s.addText(c.client, { x: 0.8, y: 1.45, w: 4.6, h: 0.6, fontFace: FONT, fontSize: 22, bold: true, color: C.navy });
    s.addText(c.brand, { x: 0.8, y: 2.0, w: 4.6, h: 0.4, fontFace: FONT, fontSize: 14, color: C.soft });
    s.addText(media.map((m) => ({ text: '●  ', options: { color: hex(m) } })).flatMap((d, i) => [d, { text: media[i] + (i < media.length - 1 ? '   ' : ''), options: { color: C.soft } }]),
      { x: 0.8, y: 5.9, w: 4.9, h: 0.4, fontFace: FONT, fontSize: 10, fit: 'shrink' });
    s.addText(c.name, { x: 6.2, y: 2.3, w: 6.5, h: 1.6, fontFace: FONT, fontSize: 40, bold: true, color: C.navy, valign: 'bottom', fit: 'shrink' });
    s.addShape(pptx.ShapeType.rect, { x: 6.25, y: 4.1, w: 1.2, h: 0.08, fill: { color: C.accent }, line: { color: C.accent } });
    s.addText(`${longDate(c.start)} – ${longDate(c.end)}`, { x: 6.2, y: 4.35, w: 6.5, h: 0.45, fontFace: FONT, fontSize: 16, color: C.ink });
    s.addText(`Nº ${c.number}  ·  ${campaignMix(lines).label}  ·  versão de ${dmy(new Date().toISOString().slice(0, 10))}`, { x: 6.2, y: 4.85, w: 6.5, h: 0.4, fontFace: FONT, fontSize: 12, color: C.soft });
    s.addText(settings.agency, { x: 6.2, y: H - 1.0, w: 6.5, h: 0.4, fontFace: FONT, fontSize: 12, bold: true, color: C.navy });
  }

  // 2 · Objectives and rationale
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
    const text = c.rationale?.trim() || 'Racional do plano a preencher nos dados gerais da campanha.';
    s.addText(text, { x: 5.0, y: 2.15, w: W - 5.0 - M - 0.3, h: 4.35, fontFace: FONT, fontSize: 13, color: C.ink, valign: 'top', paraSpaceAfter: 8, fit: 'shrink' });
  }

  // 3 · Big numbers
  {
    const s = content('O plano em números', `${lines.length} inserções em ${media.length} meios`);
    const tv = lines.filter((l) => l.media === 'TV');
    const grp = tv.reduce((a, l) => a + (l.values.grp ?? 0), 0);
    const reach = tv.length ? combinedReach(tv.map((l) => l.values.reachPct ?? 0)) : undefined;
    const row1: [string, string, string?][] = [
      ['Investimento', eur(t.total), c.budget ? `${pct((t.total / c.budget) * 100, 0)} do budget aprovado` : undefined],
      ['Impressões digitais', big(t.impressions), t.cpm ? `CPM médio ${eur2(t.cpm)}` : undefined],
      ['Cliques', big(t.clicks), t.ctr ? `CTR ${pct(t.ctr, 2)}` : undefined],
    ];
    const row2: [string, string, string?][] = [
      ...(tv.length ? [['GRP de TV', dec(grp, 0), reach ? `cobertura estimada ${pct(reach, 0)}` : undefined] as [string, string, string?]] : []),
      ['Views de vídeo', big(t.views), t.cpv ? `CPV ${eur2(t.cpv)}` : undefined],
      ['Leads e conversões', `${big(t.leads)} / ${big(t.conversions)}`, t.cpl ? `CPL ${eur2(t.cpl)}` : undefined],
    ];
    tiles(s, row1, 1.75, C.accent, 2.0);
    tiles(s, row2, 4.1, C.accent, 2.0);
  }

  // 4 · Media mix
  {
    const s = content('Distribuição do investimento', 'por meio');
    const rows = media.map((m) => ({ m, v: lines.filter((l) => l.media === m).reduce((a, l) => a + (l.values.total ?? 0), 0) }));
    s.addChart(pptx.ChartType.doughnut, [{ name: 'Investimento', labels: rows.map((r) => r.m), values: rows.map((r) => Math.round(r.v)) }], {
      x: M, y: 1.5, w: 5.4, h: 5.2, holeSize: 62, chartColors: rows.map((r) => hex(r.m)), showLegend: false, showPercent: true, showValue: false,
      dataLabelColor: C.white, dataLabelFontSize: 11, dataLabelFontBold: true, dataLabelFontFace: FONT,
    });
    s.addText([{ text: eur(t.total), options: { fontSize: 22, bold: true, color: C.navy, breakLine: true } }, { text: 'investimento total', options: { fontSize: 11, color: C.soft } }],
      { x: M + 1.45, y: 3.55, w: 2.5, h: 1.0, align: 'center', fontFace: FONT });
    const tbl = [[head('Meio'), head('Investimento', 'right'), head('% do total', 'right'), head('Inserções', 'right')],
      ...rows.map((r) => [{ text: `●  ${r.m}`, options: { bold: true, color: hex(r.m), fontSize: 12 } }, cell(eur(r.v), 'right'), cell(pct(t.total ? (r.v / t.total) * 100 : 0), 'right'), cell(String(lines.filter((l) => l.media === r.m).length), 'right')]),
      [cell('Total', 'left', true), cell(eur(t.total), 'right', true), cell('100%', 'right', true), cell(String(lines.length), 'right', true)]];
    s.addTable(tbl as PptxGenJS.TableRow[], { x: 6.6, y: 1.8, w: W - 6.6 - M, colW: [2.2, 1.6, 1.3, 1.033], fontFace: FONT, rowH: 0.48, border: { type: 'solid', color: C.line, pt: 0.75 }, valign: 'middle' });
  }

  // 5 · Flowchart by medium
  {
    const s = content('Calendário de ativação', 'flowchart semanal por meio');
    const rows = mediaFlow(lines);
    const first = [c.start, ...lines.map((l) => l.start)].sort()[0];
    const last = [c.end, ...lines.map((l) => l.end)].sort().slice(-1)[0];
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

  // 6 · One slide per medium (continued slides when there are many insertions)
  for (const m of media) {
    const ls = lines.filter((l) => l.media === m);
    const mt = aggregate(ls);
    const col = hex(m);
    const unit = profileOf(m).unitLabel;
    const units = ls.reduce((a, l) => a + (l.values.insertions ?? 0), 0);
    const kpis: [string, string, string?][] = m === 'Digital'
      ? [['Investimento', eur(mt.total)], ['Impressões', big(mt.impressions), mt.cpm ? `CPM ${eur2(mt.cpm)}` : undefined], ['Cliques', big(mt.clicks), mt.ctr ? `CTR ${pct(mt.ctr, 2)}` : undefined], ['Leads / conv.', `${big(mt.leads)} / ${big(mt.conversions)}`, mt.cpl ? `CPL ${eur2(mt.cpl)}` : undefined]]
      : m === 'TV' || m === 'Rádio'
        ? [['Investimento', eur(mt.total)], ['GRP', dec(ls.reduce((a, l) => a + (l.values.grp ?? 0), 0), 0), (() => { const g = ls.reduce((a, l) => a + (l.values.grp ?? 0), 0); return g ? `CPP ${eur(net(ls) / g)}` : undefined; })()], ['Cobertura', pct(combinedReach(ls.map((l) => l.values.reachPct ?? 0)), 0), 'estimada, combinada'], ['Spots', int(units)]]
        : [['Investimento', eur(mt.total)], [unit, int(units), units ? `${eur(net(ls) / units)} cada` : undefined], ['Suportes', String(new Set(ls.map((l) => l.platform)).size)], ...(mt.impressions ? [['Impressões', big(mt.impressions)] as [string, string, string?]] : [])];
    const per = 9;
    for (let p = 0; p * per < ls.length; p++) {
      const chunk = ls.slice(p * per, p * per + per);
      const s = content(m, p ? 'continuação' : `${ls.length} ${ls.length === 1 ? 'inserção' : 'inserções'} · ${pct(t.total ? (mt.total / t.total) * 100 : 0, 0)} do investimento`, col);
      tiles(s, kpis, 1.5, col, 1.2);
      const vehicle = m === 'Digital' ? 'Plataforma' : m === 'TV' ? 'Canal' : m === 'Rádio' ? 'Estação' : 'Suporte';
      const metricH = m === 'Digital' ? 'Impressões' : m === 'TV' || m === 'Rádio' ? 'GRP' : unit;
      const metric = (l: PlanLine) => (m === 'Digital' ? big(l.values.impressions) : m === 'TV' || m === 'Rádio' ? dec(l.values.grp, 0) : int(l.values.insertions));
      const hc = (txt: string, al: 'left' | 'right' = 'left') => ({ text: txt, options: { bold: true, color: col, fill: { color: tint(col, 0.9) }, align: al, fontSize: 10 } });
      const rows: PptxGenJS.TableRow[] = [
        [hc(vehicle), hc('Formato'), hc(m === 'Digital' ? 'Objetivo' : 'Programa / posição'), hc('Período'), hc(metricH, 'right'), hc('Investimento', 'right')],
        ...chunk.map((l) => [cell(l.platform, 'left', true), cell(l.format), cell(m === 'Digital' ? l.objective : l.placement || '—'), cell(`${dm(l.start)} – ${dm(l.end)}`), cell(metric(l), 'right'), cell(eur(l.values.total), 'right', true)]),
      ];
      s.addTable(rows, { x: M, y: 3.0, w: W - 2 * M, colW: [2.6, 2.7, 2.4, 1.6, 1.4, 1.433], fontFace: FONT, rowH: 0.4, border: { type: 'solid', color: C.line, pt: 0.5 }, valign: 'middle', autoPage: false });
    }
  }

  // 7 · Digital audiences in plain words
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
      const hc = (txt: string) => ({ text: txt, options: { bold: true, color: col, fill: { color: tint(col, 0.9) }, fontSize: 10 } });
      const rows: PptxGenJS.TableRow[] = [[hc('Audiência'), hc('Quem é'), hc('Onde')],
        ...all.slice(p * per, p * per + per).map(([name, e]) => [{ text: name, options: { fontFace: 'Consolas', fontSize: 9, color: C.ink } }, cell(e.desc), cell([...e.where].join(', '))])];
      s.addTable(rows, { x: M, y: 1.55, w: W - 2 * M, colW: [3.4, 6.2, 2.533], fontFace: FONT, fontSize: 10, border: { type: 'solid', color: C.line, pt: 0.5 }, valign: 'middle', autoPage: false });
    }
  }

  // 8 · Closing
  {
    const s = pptx.addSlide();
    s.background = { color: C.accentSoft };
    media.forEach((m, i) => s.addShape(pptx.ShapeType.rect, { x: (W / media.length) * i, y: H - 0.18, w: W / media.length, h: 0.18, fill: { color: hex(m) }, line: { color: hex(m) } }));
    s.addText('Obrigado', { x: M, y: 2.3, w: W - 2 * M, h: 1.0, fontFace: FONT, fontSize: 44, bold: true, color: C.navy, align: 'center' });
    const who = ctx.owner ? `${ctx.owner.name}${ctx.owner.role ? ` · ${ctx.owner.role}` : ''}` : settings.agency;
    s.addText(`Próximos passos: validação do plano, envio das criatividades e arranque a ${longDate(c.start)}.`, { x: 1.5, y: 3.5, w: W - 3, h: 0.5, fontFace: FONT, fontSize: 15, color: C.ink, align: 'center' });
    s.addText(who, { x: 1.5, y: 4.3, w: W - 3, h: 0.4, fontFace: FONT, fontSize: 13, bold: true, color: C.accent, align: 'center' });
  }

  const out = await pptx.write({ outputType: 'uint8array' });
  return out as Uint8Array;
}
