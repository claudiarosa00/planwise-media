import { GROUP } from '../ui/format';
import { mediaFlow } from '../domain/media';
import ExcelJS from 'exceljs';
import type { Audience, Campaign, Client, Negotiation, PlanLine, PurchaseOrder, Settings } from '../domain/types';
import type { NegotiationUsage } from '../domain/negotiations';
import type { InsertionOrder } from '../domain/orders';
import type { MaterialRequest, PMItem } from '../domain/specs';
import { segmentDescription } from '../domain/segmentation';
import { breakdown, campaignReport, dimensionsFor, MEDIA_KPIS, ratios, RKEYS, type RKey } from '../domain/reporting';
import { aggregate } from '../engine/calc';
import { campaignMix } from '../domain/mix';
import { buildNamingTree, finalName, LEVEL_LABELS } from '../engine/naming';
import { breakTotals, TARGETS } from '../domain/audiences';
import { breakRows, broadcastEval } from '../domain/broadcastEval';
import { DIMS, group, MEASURES, measure, sum, type Group, type MinerDim, type MinerMeasure, type MinerRow } from '../domain/miner';
import { MEDIA_COLOR, profileOf } from '../domain/media';
import { buildUtms, UTM_PARAMS } from '../engine/utm';

/**
 * Professional Excel export:
 *  1. Resumo Executivo — KPIs + breakdowns built with SUMIFS over the detail sheet
 *  2. Plano Detalhado — every line, grouped headers, live formulas, subtotals per media, autofilter
 *  3. Flowchart — weekly Gantt of the plan
 *  4. Namings — Campaign / Ad Group / Ad hierarchy
 */

const C = {
  ink: 'FF141A23', inkSoft: 'FF4A5568', line: 'FFD9DEE7', band: 'FFF3F5F9', white: 'FFFFFFFF',
  accent: 'FF2C4BC7', accentSoft: 'FFE6EBFB', strat: 'FF1F2A44', metrics: 'FF2C4BC7', costs: 'FF0E7C66', auto: 'FF6B7280',
  subtotal: 'FFEDEFF5', total: 'FFE3E8F4', banner: 'FFEEF2FB', bannerSoft: 'FF4A5568',
};
// Whole workbook uses Arial Nova (Office font); Excel substitutes the closest font where it is not installed.
const FONT = 'Arial Nova';
const fill = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const thin = { style: 'thin' as const, color: { argb: C.line } };

const EUR = '#,##0 €;[Red]-#,##0 €';
const EUR2 = '#,##0.00 €';
const EUR4 = '0.000 €';
const INT = '#,##0';
const PCT = '0.00%';
const DEC = '0.0';

function colLetter(n: number) {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}


export interface ExportOptions {
  /** Media to include; empty or undefined = whole plan. */
  media?: string[];
  /** The client's saved audiences, used to describe each segmentation in plain words. */
  audiences?: Audience[];
}

export async function buildWorkbook(campaign: Campaign, allLines: PlanLine[], settings: Settings, opts: ExportOptions = {}) {
  const lines = opts.media?.length ? allLines.filter((l) => opts.media!.includes(l.media)) : allLines;
  const wb = new ExcelJS.Workbook();
  wb.creator = settings.agency;
  wb.created = new Date();
  wb.calcProperties = { fullCalcOnLoad: true };

  const planMedia = MEDIA_ORDER.filter((m) => lines.some((l) => l.media === m));
  const at = aggregate(lines);
  const finish = addCover(wb, {
    kicker: 'Plano de meios', title: campaign.name, subtitle: `${campaign.client}${campaign.brand ? ' · ' + campaign.brand : ''}`, media: planMedia, agency: settings.agency,
    facts: [['Campanha', `Nº ${campaign.number}${campaign.code ? ' · ' + campaign.code : ''}`], ['Período', period(campaign)], ['Objetivo', campaign.objective || '—'], ['Meios', planMedia.join(', ') || '—'],
      ['Investimento líquido', eurTxt(at.net)], ['Total com custos técnicos', eurTxt(at.total)], ['Versão', new Date().toLocaleDateString('pt-PT')]],
    note: 'Valores sem IVA. Plano sujeito a disponibilidade dos meios à data da reserva.',
  });
  // No consolidated tab: the executive summary is followed by one detailed sheet per medium.
  const summary = wb.addWorksheet('Resumo Executivo', { views: [{ showGridLines: false }], properties: { tabColor: { argb: C.strat } } });
  buildSummary(summary, campaign, lines);
  // one detailed sheet per medium, each with that medium's own metrics
  // (namings are only in the last sheet: the client does not need them in the plan)
  for (const m of MEDIA_ORDER) {
    const ls = lines.filter((l) => l.media === m);
    if (!ls.length) continue;
    if (m === 'TV' || m === 'Rádio') buildBroadcastSheet(wb, campaign, m, ls);
    else buildMediaSheet(wb, campaign, m, ls, opts.audiences ?? []);
  }
  buildFlowchart(wb, campaign, lines);
  if (lines.length) buildNamings(wb, campaign, lines, settings);
  finish();
  // open every sheet at a comfortable zoom
  wb.eachSheet((ws) => { ws.views = (ws.views?.length ? ws.views : [{}]).map((v) => ({ ...v, zoomScale: ZOOM, zoomScaleNormal: ZOOM })) as ExcelJS.WorksheetView[]; });
  // enforce the workbook font on every cell, keeping size/colour/weight
  wb.eachSheet((ws) => ws.eachRow({ includeEmpty: false }, (row) => row.eachCell({ includeEmpty: true }, (cell) => { cell.font = { ...(cell.font ?? {}), name: FONT }; })));
  return wb;
}

export async function workbookBytes(campaign: Campaign, lines: PlanLine[], settings: Settings, opts: ExportOptions = {}) {
  const wb = await buildWorkbook(campaign, lines, settings, opts);
  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}

// ---------- Per-media detailed sheets ----------

const MEDIA_ORDER = ['Digital', 'TV', 'Rádio', 'Imprensa', 'Exterior', 'Cinema'];
const MEDIA_TAB: Record<string, string> = Object.fromEntries(Object.entries(MEDIA_COLOR).map(([m, c]) => [m, 'FF' + c.slice(1).toUpperCase()]));

type MCol = { h: string; w: number; fmt?: string; v?: (l: PlanLine) => ExcelJS.CellValue; f?: (r: number, L: (h: string) => string, l: PlanLine) => string; sum?: boolean; ratio?: (r: number, L: (h: string) => string) => string };

function mediaColumns(media: string): MCol[] {
  const base: MCol[] = [
    { h: '#', w: 5, v: () => null },
    { h: 'Canal', w: 13, v: (l) => l.channel },
    { h: 'Fornecedor', w: 15, v: (l) => l.supplier },
    { h: media === 'Digital' ? 'Plataforma' : media === 'TV' ? 'Canal TV' : media === 'Rádio' ? 'Estação' : 'Suporte', w: 20, v: (l) => l.platform },
    { h: 'Formato', w: 20, v: (l) => l.format },
  ];
  const dates: MCol[] = [
    { h: 'Início', w: 11, fmt: 'dd/mm/yyyy', v: (l) => toDate(l.start) },
    { h: 'Fim', w: 11, fmt: 'dd/mm/yyyy', v: (l) => toDate(l.end) },
  ];
  const costs: MCol[] = [
    { h: 'Bruto', w: 12, fmt: EUR, v: (l) => l.values.gross ?? 0, sum: true },
    { h: 'Desc.', w: 8, fmt: PCT, v: (l) => (l.values.discountPct ?? 0) / 100, ratio: (r, L) => `IFERROR(1-${L('Líquido')}${r}/${L('Bruto')}${r},"")` },
    { h: 'Líquido', w: 12, fmt: EUR, f: (r, L) => `${L('Bruto')}${r}*(1-${L('Desc.')}${r})`, sum: true },
    { h: 'Outros custos', w: 11, fmt: EUR, v: (l) => (l.values.techCost ?? 0) + (l.values.otherCost ?? 0), sum: true },
    { h: 'Total', w: 13, fmt: EUR, f: (r, L) => `${L('Líquido')}${r}+${L('Outros custos')}${r}`, sum: true },
  ];
  const div = (num: string, den: string, mult = '') => (r: number, L: (h: string) => string) => `IFERROR(${L(num)}${r}/${L(den)}${r}${mult},"")`;
  if (media === 'Digital') return [
    ...base,
    { h: 'Funil', w: 13, v: (l) => l.funnel }, { h: 'Branding / Perf.', w: 12, v: (l) => l.campaignType }, { h: 'Compra', w: 9, v: (l) => l.buyType },
    { h: 'Segmentações', w: 28, v: (l) => l.segments.join(', ') }, ...dates, ...costs,
    { h: 'Impressões', w: 13, fmt: INT, v: (l) => Math.round(l.values.impressions ?? 0), sum: true },
    { h: 'Cliques', w: 11, fmt: INT, v: (l) => Math.round(l.values.clicks ?? 0), sum: true },
    { h: 'Views', w: 11, fmt: INT, v: (l) => Math.round(l.values.views ?? 0), sum: true },
    { h: 'Leads', w: 9, fmt: INT, v: (l) => Math.round(l.values.leads ?? 0), sum: true },
    { h: 'Conversões', w: 11, fmt: INT, v: (l) => Math.round(l.values.conversions ?? 0), sum: true },
    { h: 'CTR', w: 8, fmt: PCT, f: (r, L) => div('Cliques', 'Impressões')(r, L), ratio: div('Cliques', 'Impressões') },
    { h: 'VTR', w: 8, fmt: PCT, f: (r, L) => div('Views', 'Impressões')(r, L), ratio: div('Views', 'Impressões') },
    { h: 'CPM', w: 9, fmt: EUR2, f: (r, L) => div('Líquido', 'Impressões', '*1000')(r, L), ratio: div('Líquido', 'Impressões', '*1000') },
    { h: 'CPC', w: 9, fmt: EUR2, f: (r, L) => div('Líquido', 'Cliques')(r, L), ratio: div('Líquido', 'Cliques') },
    { h: 'CPV', w: 9, fmt: EUR4, f: (r, L) => div('Líquido', 'Views')(r, L), ratio: div('Líquido', 'Views') },
    { h: 'CPL', w: 9, fmt: EUR2, f: (r, L) => div('Líquido', 'Leads')(r, L), ratio: div('Líquido', 'Leads') },
    { h: 'CPA', w: 9, fmt: EUR2, f: (r, L) => div('Líquido', 'Conversões')(r, L), ratio: div('Líquido', 'Conversões') },
    { h: 'Observações', w: 30, v: (l) => l.notes },
  ];
  if (media === 'TV' || media === 'Rádio') return [
    ...base,
    { h: 'Duração (s)', w: 9, fmt: INT, v: (l) => l.duration ?? null },
    { h: 'Target', w: 20, v: (l) => TARGETS.find((x) => x.id === l.breakPlan?.target)?.label ?? '' },
    { h: 'Programa / daypart', w: 18, v: (l) => l.placement ?? '' }, ...dates,
    { h: 'Spots', w: 8, fmt: INT, v: (l) => Math.round(l.values.insertions ?? 0), sum: true },
    { h: 'GRP', w: 8, fmt: DEC, v: (l) => l.values.grp ?? 0, sum: true },
    { h: 'Cobertura %', w: 10, fmt: PCT, v: (l) => (l.values.reachPct ?? 0) / 100 },
    { h: 'OTS', w: 7, fmt: '0.00', f: (r, L) => `IFERROR(${L('GRP')}${r}/(${L('Cobertura %')}${r}*100),"")` },
    { h: '% Prime', w: 8, fmt: PCT, v: (l) => { const t = breakTotals(l); return t.grp ? t.primeGrp / t.grp : null; } },
    ...costs,
    { h: 'CPP', w: 9, fmt: EUR2, f: (r, L) => div('Líquido', 'GRP')(r, L), ratio: div('Líquido', 'GRP') },
    { h: 'Observações', w: 30, v: (l) => l.notes },
  ];
  const p = profileOf(media);
  return [
    ...base,
    { h: p.placementLabel ?? 'Posição', w: 22, v: (l) => l.placement ?? '' },
    ...(p.durationLabel ? [{ h: 'Duração (s)', w: 9, fmt: INT, v: (l: PlanLine) => l.duration ?? null } as MCol] : []),
    ...dates,
    { h: p.unitLabel, w: 10, fmt: INT, v: (l) => Math.round(l.values.insertions ?? 0), sum: true },
    { h: p.unitPriceLabel, w: 12, fmt: EUR2, v: (l) => l.values.unitPrice ?? 0 },
    { h: 'Bruto', w: 12, fmt: EUR, f: (r, L) => `${L(p.unitLabel)}${r}*${L(p.unitPriceLabel)}${r}/(1-${L('Desc.')}${r})`, sum: true },
    ...costs.slice(1),
    { h: 'Observações', w: 30, v: (l) => l.notes },
  ];
}

function buildMediaSheet(wb: ExcelJS.Workbook, campaign: Campaign, media: string, lines: PlanLine[], audiences: Audience[] = []) {
  const cols = mediaColumns(media);
  const ws = wb.addWorksheet(`Plano ${media}`, { views: [{ state: 'frozen', xSplit: 4, ySplit: 5, showGridLines: false }], properties: { tabColor: { argb: MEDIA_TAB[media] ?? C.accent } } });
  ws.columns = cols.map((c) => ({ width: c.w }));
  title(ws, campaign, `Plano detalhado · ${media}`, Math.min(cols.length, 14));
  const idx = (h: string) => cols.findIndex((c) => c.h === h) + 1;
  const L = (h: string) => colLetter(idx(h));
  const color = MEDIA_TAB[media] ?? C.accent;
  // band + headers
  ws.mergeCells(4, 1, 4, cols.length);
  const band = ws.getCell(4, 1);
  band.value = media.toUpperCase();
  band.font = { name: FONT, bold: true, size: 10, color: { argb: color } };
  band.alignment = { vertical: 'middle', indent: 1 };
  for (let i = 1; i <= cols.length; i++) { ws.getCell(4, i).fill = fill(tint(color)); ws.getCell(4, i).border = { bottom: { style: 'medium', color: { argb: color } } }; }
  cols.forEach((c, i) => {
    const cell = ws.getCell(5, i + 1);
    cell.value = c.h;
    cell.font = { name: FONT, bold: true, size: 10, color: { argb: C.ink } };
    cell.fill = fill(C.band);
    cell.border = { bottom: { style: 'medium', color: { argb: C.ink } } };
    cell.alignment = { vertical: 'middle', wrapText: true, horizontal: c.fmt && c.fmt !== 'dd/mm/yyyy' ? 'right' : 'left' };
  });
  ws.getRow(5).height = 30;
  const first = 6;
  // keep insertions of the same channel, supplier and vehicle together
  lines = [...lines].sort((a, b) => a.channel.localeCompare(b.channel) || a.supplier.localeCompare(b.supplier) || a.platform.localeCompare(b.platform) || a.format.localeCompare(b.format) || a.start.localeCompare(b.start));
  lines.forEach((l, i) => {
    const r = first + i;
    cols.forEach((c, j) => {
      const cell = ws.getCell(r, j + 1);
      if (j === 0) cell.value = i + 1;
      else if (c.f) cell.value = { formula: c.f(r, L, l) } as ExcelJS.CellFormulaValue;
      else if (c.v) cell.value = c.v(l);
      if (c.fmt) cell.numFmt = c.fmt;
      cell.font = { name: FONT, size: 10, color: { argb: c.f ? C.auto : C.ink }, italic: !!c.f };
      cell.border = { bottom: thin };
      if (i % 2) cell.fill = fill('FFFAFBFD');
    });
  });
  const last = first + lines.length - 1;
  const tr = last + 1;
  cols.forEach((c, j) => {
    const cell = ws.getCell(tr, j + 1);
    if (j === 1) cell.value = `TOTAL ${media.toUpperCase()}`;
    else if (c.sum) cell.value = { formula: `SUBTOTAL(9,${colLetter(j + 1)}${first}:${colLetter(j + 1)}${last})` } as ExcelJS.CellFormulaValue;
    else if (c.ratio) cell.value = { formula: c.ratio(tr, L) } as ExcelJS.CellFormulaValue;
    if (c.fmt && c.fmt !== 'dd/mm/yyyy') cell.numFmt = c.fmt;
    cell.font = { name: FONT, bold: true, size: 10, color: { argb: C.ink } };
    cell.fill = fill(C.total);
    cell.border = { top: { style: 'medium', color: { argb: C.ink } } };
  });
  ws.getRow(tr).height = 20;
  ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: last, column: cols.length } };
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };

  // Digital: what each segmentation means, in plain words, for the client
  if (media === 'Digital') {
    const segs = new Map<string, { desc: string; where: Set<string> }>();
    for (const l of lines) for (const sg of l.segments) {
      const e = segs.get(sg) ?? { desc: segmentDescription(sg, l, audiences), where: new Set<string>() };
      e.where.add(`${l.platform} · ${l.format}`);
      segs.set(sg, e);
    }
    if (segs.size) {
      let r = tr + 3;
      const span = Math.max(8, Math.min(cols.length, 14));
      const segCols = 3, whereCols = 3, descFrom = 2 + segCols + whereCols;
      ws.mergeCells(r, 1, r, span);
      const h = ws.getCell(r, 1);
      h.value = 'DESCRIÇÃO DAS SEGMENTAÇÕES';
      h.font = { name: FONT, bold: true, size: 10, color: { argb: color } };
      for (let i = 1; i <= span; i++) { ws.getCell(r, i).fill = fill(tint(color)); ws.getCell(r, i).border = { bottom: { style: 'medium', color: { argb: color } } }; }
      r++;
      const head = (c1: number, c2: number, text: string) => { ws.mergeCells(r, c1, r, c2); const c = ws.getCell(r, c1); c.value = text; c.font = { name: FONT, bold: true, size: 10 }; for (let i = c1; i <= c2; i++) { ws.getCell(r, i).fill = fill(C.band); ws.getCell(r, i).border = { bottom: { style: 'medium', color: { argb: C.ink } } }; } };
      head(2, 1 + segCols, 'Segmentação (nome na plataforma)');
      head(2 + segCols, 1 + segCols + whereCols, 'Onde é usada');
      head(descFrom, span, 'O que significa');
      r++;
      for (const [name, e] of [...segs].sort((a, b) => a[0].localeCompare(b[0]))) {
        const where = [...e.where].join('\n');
        const lineCount = Math.max(e.where.size, Math.ceil(e.desc.length / 95), 1);
        const put = (c1: number, c2: number, v: string, mono = false) => {
          ws.mergeCells(r, c1, r, c2);
          const c = ws.getCell(r, c1);
          c.value = v; c.alignment = { wrapText: true, vertical: 'top' };
          c.font = { name: mono ? 'Consolas' : FONT, size: mono ? 9 : 10, color: { argb: C.ink } };
          for (let i = c1; i <= c2; i++) ws.getCell(r, i).border = { bottom: thin };
        };
        put(2, 1 + segCols, name, true);
        put(2 + segCols, 1 + segCols + whereCols, where);
        put(descFrom, span, e.desc);
        ws.getRow(r).height = Math.max(18, lineCount * 14 + 4);
        r++;
      }
    }
  }
}

/**
 * TV / Radio sheet: evaluation of the plan at the top (target universe, people reached, GRP,
 * OTS, costs), a summary per station, and the plan by break with a calendar of the number of
 * spots per day at the end of each row.
 */
function buildBroadcastSheet(wb: ExcelJS.Workbook, campaign: Campaign, media: string, lines: PlanLine[]) {
  const color = MEDIA_TAB[media] ?? C.accent;
  const ev = broadcastEval(lines);
  const { rows, days } = breakRows(lines);
  const fixed = 14; // columns before the calendar
  const ws = wb.addWorksheet(`Plano ${media}`, { views: [{ showGridLines: false }], properties: { tabColor: { argb: color } } });
  ws.columns = [{ width: 14 }, { width: 11 }, { width: 7 }, { width: 26 }, { width: 11 }, { width: 24 }, { width: 7 }, { width: 8 }, { width: 11 }, { width: 8 }, { width: 8 }, { width: 9 }, { width: 12 }, { width: 12 }, ...days.map(() => ({ width: 4.4 }))];
  title(ws, campaign, `Plano de ${media} por break`, fixed);
  const band = (r: number, text: string, span = fixed) => {
    ws.mergeCells(r, 1, r, span);
    const h = ws.getCell(r, 1);
    h.value = text; h.font = { name: FONT, bold: true, size: 10, color: { argb: color } };
    for (let i = 1; i <= span; i++) { ws.getCell(r, i).fill = fill(tint(color)); ws.getCell(r, i).border = { bottom: { style: 'medium', color: { argb: color } } }; }
  };
  const headRow = (r: number, heads: string[], from = 1) => heads.forEach((h, i) => {
    const c = ws.getCell(r, from + i);
    c.value = h; c.font = { name: FONT, bold: true, size: 9.5, color: { argb: C.ink } }; c.fill = fill(C.band);
    c.border = { bottom: { style: 'medium', color: { argb: C.ink } } }; c.alignment = { vertical: 'middle', wrapText: true, horizontal: i < 2 ? 'left' : 'right' };
  });

  // 1 · Evaluation (sumário)
  let r = 5;
  band(r, `AVALIAÇÃO DO PLANO · TARGET ${ev.targetLabel.toUpperCase()}`);
  r++;
  const kpis: [string, ExcelJS.CellValue, string][] = [
    ['Universo do target (indivíduos)', ev.universe, INT],
    ['Indivíduos do target contactados (1+)', ev.contacted, INT],
    ['Cobertura 1+', ev.reach / 100, '0.0%'],
    ['Indivíduos contactados 3+', ev.contacted3, INT],
    ['Cobertura 3+', ev.reach3 / 100, '0.0%'],
    ['OTS (frequência média)', ev.ots, '0.0'],
    ['GRP (inclui bónus)', ev.grp, DEC],
    ['GRP de bónus', ev.bonusGrp, DEC],
    ['Spots', ev.spots, INT],
    ['% em prime-time', ev.primePct / 100, '0%'],
    ['Investimento bruto', ev.gross, EUR],
    ['Desconto médio', ev.discountPct / 100, '0.0%'],
    ['Investimento líquido', ev.net, EUR],
    ['CPP líquido', ev.cpp ?? null, EUR2],
    ['Custo por mil indivíduos contactados', ev.costPerThousandReached ?? null, EUR2],
  ];
  // three columns of label / value pairs
  const per = Math.ceil(kpis.length / 3);
  kpis.forEach(([k, v, f], i) => {
    const col = 1 + Math.floor(i / per) * 5, row = r + (i % per);
    ws.mergeCells(row, col, row, col + 2);
    const lc = ws.getCell(row, col); lc.value = k; lc.font = { name: FONT, size: 10, color: { argb: C.inkSoft } };
    ws.mergeCells(row, col + 3, row, col + 4);
    const vc = ws.getCell(row, col + 3); vc.value = v; vc.numFmt = f; vc.alignment = { horizontal: 'right' };
    vc.font = { name: FONT, size: 11, bold: true, color: { argb: i < 2 ? color : C.ink } };
    for (let c = col; c <= col + 4; c++) ws.getCell(row, c).border = { bottom: thin };
  });
  r += per + 1;
  ws.mergeCells(r, 1, r, fixed);
  const note = ws.getCell(r, 1);
  note.value = 'Cobertura e indivíduos contactados estimados a partir das audiências das últimas 3 semanas (cobertura combinada entre canais/estações).';
  note.font = { name: FONT, size: 9, italic: true, color: { argb: C.inkSoft } };
  r += 2;

  // 2 · By station
  band(r, `POR ${media === 'TV' ? 'CANAL' : 'ESTAÇÃO'}`);
  r++;
  headRow(r, [media === 'TV' ? 'Canal' : 'Estação', 'Grupo', 'Spots', 'GRP', 'Cobertura', 'Indivíduos contactados', 'OTS', '% Prime', 'Bruto', 'Líquido', 'CPP']);
  ws.getRow(r).height = 28;
  r++;
  const st0 = r;
  for (const s of ev.stations) {
    const vals: [ExcelJS.CellValue, string][] = [[s.station, ''], [s.supplier, ''], [s.spots, INT], [s.grp, DEC], [s.reach / 100, '0.0%'], [s.contacted, INT], [s.ots, '0.0'], [s.primePct / 100, '0%'], [s.gross, EUR], [s.net, EUR], [s.cpp ?? null, EUR2]];
    vals.forEach(([v, f], i) => { const c = ws.getCell(r, i + 1); c.value = v; if (f) c.numFmt = f; c.font = { name: FONT, size: 10, bold: i === 0 }; c.border = { bottom: thin }; if (i > 1) c.alignment = { horizontal: 'right' }; });
    r++;
  }
  const totVals: [ExcelJS.CellValue, string][] = [['Total', ''], ['', ''], [{ formula: `SUM(C${st0}:C${r - 1})` } as ExcelJS.CellFormulaValue, INT], [{ formula: `SUM(D${st0}:D${r - 1})` } as ExcelJS.CellFormulaValue, DEC], [ev.reach / 100, '0.0%'], [ev.contacted, INT], [ev.ots, '0.0'], [ev.primePct / 100, '0%'],
    [{ formula: `SUM(I${st0}:I${r - 1})` } as ExcelJS.CellFormulaValue, EUR], [{ formula: `SUM(J${st0}:J${r - 1})` } as ExcelJS.CellFormulaValue, EUR], [{ formula: `IFERROR(J${r}/D${r},"")` } as ExcelJS.CellFormulaValue, EUR2]];
  totVals.forEach(([v, f], i) => { const c = ws.getCell(r, i + 1); c.value = v; if (f) c.numFmt = f; c.font = { name: FONT, size: 10, bold: true }; c.fill = fill(C.total); c.border = { top: { style: 'medium', color: { argb: C.ink } } }; if (i > 1) c.alignment = { horizontal: 'right' }; });
  r += 3;

  // 3 · Plan by break + calendar of spots per day
  const span = fixed + days.length;
  band(r, 'PLANO POR BREAK · CALENDÁRIO DE INSERÇÕES POR DIA', span);
  r++;
  // month / weekday rows above the day numbers
  const monthRow = r, wdRow = r + 1, headR = r + 2;
  const WD = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
  days.forEach((d, i) => {
    const c = fixed + 1 + i;
    const dt = new Date(d + 'T00:00:00Z');
    if (i === 0 || d.slice(8) === '01') { const mc = ws.getCell(monthRow, c); mc.value = dt.toLocaleDateString('pt-PT', { month: 'long', timeZone: 'UTC' }).toUpperCase(); mc.font = { name: FONT, size: 8, bold: true, color: { argb: C.inkSoft } }; }
    const w = ws.getCell(wdRow, c); w.value = WD[dt.getUTCDay()]; w.alignment = { horizontal: 'center' }; w.font = { name: FONT, size: 8, color: { argb: C.inkSoft } };
    const we = dt.getUTCDay() === 0 || dt.getUTCDay() === 6;
    const h = ws.getCell(headR, c); h.value = Number(d.slice(8)); h.alignment = { horizontal: 'center', vertical: 'middle' };
    h.font = { name: FONT, size: 9, bold: true }; h.fill = fill(we ? 'FFE6E9F0' : C.band); h.border = { bottom: { style: 'medium', color: { argb: C.ink } } };
  });
  headRow(headR, [media === 'TV' ? 'Canal' : 'Estação', 'Código', 'Hora', 'Programa', 'Faixa', 'Spot', 'Dur.', 'Rat%', 'Preço tab.', 'Desc.', 'Spots', 'GRP', 'Bruto', 'Líquido']);
  ws.getRow(headR).height = 30;
  r = headR + 1;
  const first = r;
  for (const row of rows) {
    const rat = row.spots ? row.grp / row.spots : 0;
    const price = row.spots ? row.gross / row.spots : 0;
    const vals: [ExcelJS.CellValue, string][] = [[row.station, ''], [row.b.code, ''], [row.b.time, ''], [row.b.programme, ''], [row.b.daypart, ''], [row.copy, ''], [row.duration, '0"'], [rat / 100, '0.00%'], [price, EUR], [row.gross ? 1 - row.net / row.gross : 0, '0.0%'],
      [{ formula: `SUM(${colLetter(fixed + 1)}${r}:${colLetter(fixed + Math.max(1, days.length))}${r})` } as ExcelJS.CellFormulaValue, INT], [row.grp, DEC], [row.gross, EUR], [row.net, EUR]];
    vals.forEach(([v, f], i) => { const c = ws.getCell(r, i + 1); c.value = v; if (f) c.numFmt = f; c.font = { name: FONT, size: 9.5, bold: i === 0 || i === 10 }; c.border = { bottom: thin }; if (i >= 6) c.alignment = { horizontal: 'right' }; });
    days.forEach((d, i) => {
      const c = ws.getCell(r, fixed + 1 + i);
      const n = row.perDay[d];
      const we = [0, 6].includes(new Date(d + 'T00:00:00Z').getUTCDay());
      c.value = n || null; c.alignment = { horizontal: 'center' };
      c.font = { name: FONT, size: 9.5, bold: !!n, color: { argb: n ? C.white : C.ink } };
      c.fill = fill(n ? color : we ? 'FFF3F4F8' : C.white);
      c.border = { bottom: thin, left: { style: 'hair', color: { argb: C.line } } };
    });
    r++;
  }
  if (!rows.length) { ws.getCell(r, 1).value = 'Sem plano de breaks nas inserções deste meio.'; ws.getCell(r, 1).font = { name: FONT, size: 9, italic: true, color: { argb: C.inkSoft } }; r++; }
  else {
    const sum = (c: number) => ({ formula: `SUM(${colLetter(c)}${first}:${colLetter(c)}${r - 1})` } as ExcelJS.CellFormulaValue);
    const tot: [ExcelJS.CellValue, string][] = [['TOTAL', ''], ['', ''], ['', ''], ['', ''], ['', ''], ['', ''], ['', ''], [{ formula: `IFERROR(L${r}/K${r}/100,"")` } as ExcelJS.CellFormulaValue, '0.00%'], ['', ''], [{ formula: `IFERROR(1-N${r}/M${r},"")` } as ExcelJS.CellFormulaValue, '0.0%'], [sum(11), INT], [sum(12), DEC], [sum(13), EUR], [sum(14), EUR]];
    tot.forEach(([v, f], i) => { const c = ws.getCell(r, i + 1); c.value = v; if (f) c.numFmt = f; c.font = { name: FONT, size: 10, bold: true }; c.fill = fill(C.total); c.border = { top: { style: 'medium', color: { argb: C.ink } } }; if (i >= 6) c.alignment = { horizontal: 'right' }; });
    days.forEach((_, i) => { const c = ws.getCell(r, fixed + 1 + i); c.value = sum(fixed + 1 + i); c.font = { name: FONT, size: 9.5, bold: true }; c.fill = fill(C.total); c.alignment = { horizontal: 'center' }; c.border = { top: { style: 'medium', color: { argb: C.ink } } }; });
    ws.autoFilter = { from: { row: headR, column: 1 }, to: { row: r - 1, column: fixed } };
  }
  ws.views = [{ state: 'frozen', xSplit: 4, ySplit: 0, showGridLines: false }];
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
}

/**
 * Sheet banner (rows 1–3): a navy band with the campaign name, a second band with the
 * plan identification, and a thin accent stripe. Spans every used column.
 */
function title(ws: ExcelJS.Worksheet, campaign: Campaign, subtitle: string, span: number, kicker = 'PLANO DE MEIOS') {
  const width = Math.max(span, ws.columns?.length ?? span);
  for (let c = 1; c <= width; c++) {
    ws.getCell(1, c).fill = fill(C.banner);
    ws.getCell(2, c).fill = fill(C.banner);
    ws.getCell(3, c).fill = fill(C.accent);
  }
  ws.mergeCells(1, 1, 1, Math.min(width, Math.max(span, 8)));
  const t = ws.getCell(1, 1);
  t.value = { richText: [
    { text: `${kicker}   `, font: { name: FONT, size: 10, bold: true, color: { argb: C.accent } } },
    { text: campaign.name, font: { name: FONT, size: 18, bold: true, color: { argb: C.strat } } },
  ] };
  t.alignment = { vertical: 'middle', indent: 1 };
  ws.getRow(1).height = 38;
  ws.mergeCells(2, 1, 2, Math.min(width, Math.max(span, 8)));
  const s = ws.getCell(2, 1);
  s.value = `${subtitle}   |   Nº ${campaign.number ?? '—'}   |   ${campaign.client} · ${campaign.brand}   |   ${fmtDate(campaign.start)} – ${fmtDate(campaign.end)}   |   Versão de ${fmtDate(new Date().toISOString().slice(0, 10))}`;
  s.font = { name: FONT, size: 10, color: { argb: C.bannerSoft } };
  s.alignment = { vertical: 'top', indent: 1 };
  ws.getRow(2).height = 22;
  ws.getRow(3).height = 4;
}

const ZOOM = 130;

/** Light tint of a sheet colour, used for header bands so they are not heavy to read. */
const tint = (argb: string) => {
  const h = argb.slice(-6);
  const mix = (i: number) => Math.round(parseInt(h.slice(i, i + 2), 16) * 0.12 + 255 * 0.88).toString(16).padStart(2, '0');
  return 'FF' + mix(0) + mix(2) + mix(4);
};

const fmtDate = (iso: string) => iso.split('-').reverse().join('/');
const toDate = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };

function buildSummary(ws: ExcelJS.Worksheet, campaign: Campaign, lines: PlanLine[]) {
  ws.columns = [{ width: 3 }, { width: 30 }, { width: 18 }, { width: 14 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 3 }, { width: 30 }, { width: 18 }, { width: 14 }];
  title(ws, campaign, 'Resumo executivo do plano', 11);
  const t = aggregate(lines);

  // Campaign facts
  const facts: [string, string][] = [
    ['Nº campanha', String(campaign.number ?? '')], ['Cliente', campaign.client], ['Marca', campaign.brand], ['Tipo (mix das inserções)', campaignMix(lines).label], ['Objetivo principal', campaign.objective],
    ['Fases do funil', campaign.funnel.join(', ')], ['Período', `${fmtDate(campaign.start)} – ${fmtDate(campaign.end)}`],
    ['Budget aprovado', ''], ['Linhas de planeamento', String(lines.length)],
  ];
  sectionHeader(ws, 4, 2, 'Campanha', 3);
  facts.forEach(([k, v], i) => {
    const r = 5 + i;
    ws.getCell(r, 2).value = k;
    ws.getCell(r, 2).font = { name: FONT, size: 10, color: { argb: C.inkSoft } };
    const c = ws.getCell(r, 3);
    if (k === 'Budget aprovado') { c.value = campaign.budget; c.numFmt = EUR; } else c.value = v;
    c.font = { name: FONT, size: 10, bold: true, color: { argb: C.ink } };
    ws.mergeCells(r, 3, r, 4);
  });

  // KPIs: totals of the plan; ratios are formulas over these cells
  sectionHeader(ws, 4, 9, 'Indicadores-chave', 3);
  const kpis: [string, string | null, string, number][] = [
    ['Investimento total', null, EUR, t.total],
    ['Investimento líquido (media)', null, EUR, t.net],
    ['Investimento bruto', null, EUR, t.gross],
    ['% do budget aprovado', `IFERROR(J5/C12,"")`, PCT, campaign.budget ? t.total / campaign.budget : 0],
    ['Impressões', null, INT, t.impressions],
    ['Cliques', null, INT, t.clicks],
    ['Views', null, INT, t.views],
    ['Leads', null, INT, t.leads],
    ['Conversões', null, INT, t.conversions],
    ['CPM médio', `IFERROR(J6/J9*1000,"")`, EUR2, t.cpm ?? 0],
    ['CTR médio', `IFERROR(J10/J9,"")`, PCT, (t.ctr ?? 0) / 100],
  ];
  kpis.forEach(([k, formula, numFmt, result], i) => {
    const r = 5 + i;
    ws.getCell(r, 9).value = k;
    ws.getCell(r, 9).font = { name: FONT, size: 10, color: { argb: C.inkSoft } };
    const c = ws.getCell(r, 10);
    c.value = formula ? ({ formula, result } as ExcelJS.CellFormulaValue) : result;
    c.numFmt = numFmt;
    c.font = { name: FONT, size: i === 0 ? 14 : 11, bold: true, color: { argb: i === 0 ? C.accent : C.ink } };
    c.alignment = { horizontal: 'right' };
    [9, 10].forEach((cc) => (ws.getCell(r, cc).border = { bottom: thin }));
  });

  // Breakdown tables
  let r = 18;
  if (campaign.rationale?.trim()) {
    sectionHeader(ws, r, 2, 'Racional do plano', 10);
    r++;
    ws.mergeCells(r, 2, r, 11);
    const rc = ws.getCell(r, 2);
    rc.value = campaign.rationale.trim();
    rc.font = { name: FONT, size: 10, color: { argb: C.ink } };
    rc.alignment = { wrapText: true, vertical: 'top' };
    rc.fill = fill('FFF6F8FC');
    const lines = campaign.rationale.trim().split('\n').reduce((n, p) => n + Math.max(1, Math.ceil(p.length / 150)), 0);
    ws.getRow(r).height = Math.max(30, lines * 14 + 8);
    r += 3;
  }
  const breakdown = (label: string, key: keyof PlanLine, values: string[]) => {
    sectionHeader(ws, r, 2, `Investimento por ${label}`, 6);
    r++;
    const heads = [label[0].toUpperCase() + label.slice(1), 'Investimento total', '% do total', 'Impressões', 'Cliques', 'CPM'];
    heads.forEach((h, i) => {
      const c = ws.getCell(r, 2 + i);
      c.value = h;
      c.font = { name: FONT, bold: true, size: 9, color: { argb: C.inkSoft } };
      c.fill = fill(C.band);
      c.alignment = { horizontal: i ? 'right' : 'left' };
    });
    r++;
    const first = r;
    for (const val of values) {
      const subset = lines.filter((l) => l[key] === val);
      const st = aggregate(subset);
      ws.getCell(r, 2).value = val;
      ws.getCell(r, 3).value = st.total;
      ws.getCell(r, 4).value = { formula: `IFERROR(C${r}/SUM($C$${first}:$C$${first + values.length - 1}),"")`, result: t.total ? st.total / t.total : 0 } as ExcelJS.CellFormulaValue;
      ws.getCell(r, 5).value = st.impressions;
      ws.getCell(r, 6).value = st.clicks;
      ws.getCell(r, 7).value = st.impressions ? (st.net / st.impressions) * 1000 : '';
      [EUR, PCT, INT, INT, EUR2].forEach((f, i) => (ws.getCell(r, 3 + i).numFmt = f));
      for (let cc = 2; cc <= 7; cc++) { ws.getCell(r, cc).border = { bottom: thin }; ws.getCell(r, cc).font = { name: FONT, size: 10 }; }
      r++;
    }
    ws.getCell(r, 2).value = 'Total';
    ws.getCell(r, 3).value = { formula: `SUM(C${first}:C${r - 1})`, result: t.total } as ExcelJS.CellFormulaValue;
    ws.getCell(r, 4).value = { formula: `SUM(D${first}:D${r - 1})`, result: 1 } as ExcelJS.CellFormulaValue;
    ws.getCell(r, 5).value = { formula: `SUM(E${first}:E${r - 1})`, result: t.impressions } as ExcelJS.CellFormulaValue;
    ws.getCell(r, 6).value = { formula: `SUM(F${first}:F${r - 1})`, result: t.clicks } as ExcelJS.CellFormulaValue;
    [EUR, PCT, INT, INT].forEach((f, i) => (ws.getCell(r, 3 + i).numFmt = f));
    for (let cc = 2; cc <= 7; cc++) { ws.getCell(r, cc).font = { name: FONT, bold: true, size: 10 }; ws.getCell(r, cc).border = { top: { style: 'medium', color: { argb: C.ink } } }; }
    r += 3;
  };
  const uniq = (k: keyof PlanLine) => [...new Set(lines.map((l) => String(l[k])))];
  breakdown('meio', 'media', uniq('media'));
  breakdown('canal', 'channel', uniq('channel'));
  breakdown('plataforma', 'platform', uniq('platform'));
  breakdown('fase do funil', 'funnel', ['Awareness', 'Consideration', 'Conversion', 'Loyalty'].filter((f) => lines.some((l) => l.funnel === f)));
  breakdown('tipo de campanha', 'campaignType', uniq('campaignType'));
  ws.pageSetup = { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
}

function sectionHeader(ws: ExcelJS.Worksheet, r: number, c: number, text: string, span: number) {
  ws.mergeCells(r, c, r, c + span - 1);
  const cell = ws.getCell(r, c);
  cell.value = text.toUpperCase();
  cell.font = { name: FONT, bold: true, size: 9, color: { argb: C.accent } };
  cell.border = { bottom: { style: 'medium', color: { argb: C.accent } } };
  for (let i = c; i < c + span; i++) ws.getCell(r, i).border = { bottom: { style: 'medium', color: { argb: C.accent } } };
}

function buildFlowchart(wb: ExcelJS.Workbook, campaign: Campaign, lines: PlanLine[]) {
  const ws = wb.addWorksheet('Flowchart', { views: [{ state: 'frozen', xSplit: 4, ySplit: 5, showGridLines: false }], properties: { tabColor: { argb: C.costs } } });
  const start = mondayUTC(toDate(campaign.start < minDate(lines) ? campaign.start : minDate(lines)));
  const endD = toDate(campaign.end > maxDate(lines) ? campaign.end : maxDate(lines));
  const weeks: Date[] = [];
  for (let d = new Date(start); d <= endD; d = new Date(d.getTime() + 7 * 86400000)) weeks.push(d);
  ws.columns = [{ width: 16 }, { width: 14 }, { width: 9 }, { width: 11 }, ...weeks.map(() => ({ width: 6.5 }))];
  title(ws, campaign, 'Flowchart semanal por meio', 4 + Math.min(weeks.length, 12));
  ['Meio', 'Investimento', '% total', 'Inserções'].forEach((h, i) => {
    const c = ws.getCell(5, i + 1);
    c.value = h; c.font = { name: FONT, bold: true, size: 10 }; c.fill = fill(C.band);
  });
  weeks.forEach((w, i) => {
    const mc = ws.getCell(4, 5 + i);
    if (i === 0 || w.getUTCMonth() !== weeks[i - 1].getUTCMonth()) {
      mc.value = w.toLocaleDateString('pt-PT', { month: 'long', timeZone: 'UTC' }).toUpperCase();
      mc.font = { name: FONT, bold: true, size: 8, color: { argb: C.inkSoft } };
    }
    const c = ws.getCell(5, 5 + i);
    c.value = `${String(w.getUTCDate()).padStart(2, '0')}/${String(w.getUTCMonth() + 1).padStart(2, '0')}`;
    c.font = { name: FONT, bold: true, size: 8 }; c.fill = fill(C.band); c.alignment = { horizontal: 'center' };
  });
  const rows = mediaFlow(lines);
  const grand = rows.reduce((a, r) => a + r.total, 0);
  rows.forEach((m, i) => {
    const r = 6 + i;
    ws.getCell(r, 1).value = m.media;
    ws.getCell(r, 2).value = m.total; ws.getCell(r, 2).numFmt = EUR;
    ws.getCell(r, 3).value = grand ? m.total / grand : 0; ws.getCell(r, 3).numFmt = '0.0%';
    ws.getCell(r, 4).value = m.insertions;
    for (let c = 1; c <= 4; c++) { ws.getCell(r, c).font = { name: FONT, size: 9, bold: c === 1 }; ws.getCell(r, c).border = { bottom: thin }; }
    weeks.forEach((w, wi) => {
      const ws0 = w.getTime(); const we = ws0 + 6 * 86400000;
      const cell = ws.getCell(r, 5 + wi);
      cell.border = { bottom: thin, left: { style: 'hair', color: { argb: C.line } } };
      if (m.ranges.some((g) => toDate(g.start).getTime() <= we && toDate(g.end).getTime() >= ws0)) cell.fill = fill(MEDIA_TAB[m.media] ?? C.accent);
    });
  });
  const tr = 6 + rows.length;
  ws.getCell(tr, 1).value = 'Total'; ws.getCell(tr, 2).value = grand; ws.getCell(tr, 2).numFmt = EUR; ws.getCell(tr, 3).value = grand ? 1 : 0; ws.getCell(tr, 3).numFmt = '0.0%';
  ws.getCell(tr, 4).value = rows.reduce((a, m) => a + m.insertions, 0);
  for (let c = 1; c <= 4; c++) { ws.getCell(tr, c).font = { name: FONT, size: 9, bold: true }; ws.getCell(tr, c).fill = fill(C.subtotal); }
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
}

const minDate = (ls: PlanLine[]) => ls.reduce((m, l) => (l.start < m ? l.start : m), '9999-12-31');
const maxDate = (ls: PlanLine[]) => ls.reduce((m, l) => (l.end > m ? l.end : m), '0000-01-01');
function mondayUTC(d: Date) { const day = (d.getUTCDay() + 6) % 7; return new Date(d.getTime() - day * 86400000); }

function buildNamings(wb: ExcelJS.Workbook, campaign: Campaign, lines: PlanLine[], settings: Settings) {
  const ws = wb.addWorksheet(lines.some((l) => l.media === 'Digital') ? 'Namings & UTMs' : 'Namings', { views: [{ state: 'frozen', ySplit: 4, xSplit: 3, showGridLines: false }], properties: { tabColor: { argb: 'FF7A5AF8' } } });
  ws.columns = [{ width: 52 }, { width: 44 }, { width: 40 }, { width: 18 }, { width: 16 }, { width: 14 }, ...UTM_PARAMS.map(() => ({ width: 22 })), { width: 70 }, { width: 36 }];
  title(ws, campaign, 'Nomenclaturas e UTMs para implementação', 8);
  const tree = buildNamingTree(campaign, lines, settings);
  const issuesBy = new Map<string, string[]>();
  tree.issues.forEach((i) => issuesBy.set(i.nodeId, [...(issuesBy.get(i.nodeId) ?? []), i.message]));
  const utmBy = new Map(buildUtms(campaign, lines, tree, settings).map((u) => [u.adId, u]));
  const heads = [LEVEL_LABELS.campaign, LEVEL_LABELS.adgroup, LEVEL_LABELS.ad, 'Plataforma', 'Formato', 'Tema', ...UTM_PARAMS, 'URL final com UTMs', 'Validação'];
  heads.forEach((h, i) => {
    const c = ws.getCell(4, i + 1);
    c.value = h; c.font = { name: FONT, bold: true, size: 10, color: { argb: C.strat } }; c.fill = fill(C.accentSoft); c.border = { bottom: { style: 'medium', color: { argb: C.accent } } };
  });
  let r = 5;
  for (const c of tree.byLevel.campaign) {
    for (const g of tree.children.get(c.id) ?? []) {
      for (const a of tree.children.get(g.id) ?? []) {
        const line = lines.find((l) => l.id === a.lineIds[0]);
        const msgs = [...(issuesBy.get(c.id) ?? []), ...(issuesBy.get(g.id) ?? []), ...(issuesBy.get(a.id) ?? [])];
        const u = utmBy.get(a.id);
        if (u) msgs.push(...u.issues);
        const vals = [finalName(c), finalName(g), finalName(a), line?.platform ?? '', line?.format ?? '', u?.theme ?? '', ...UTM_PARAMS.map((p) => u?.params[p] ?? ''), u?.url ?? '',
          msgs.length ? [...new Set(msgs)].join(' · ') : 'OK'];
        vals.forEach((v, i) => {
          const cell = ws.getCell(r, i + 1);
          cell.value = v;
          cell.font = { name: FONT, size: 9, color: { argb: i === vals.length - 1 && msgs.length ? 'FFB42318' : C.ink } };
          cell.border = { bottom: thin };
        });
        r++;
      }
    }
  }
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: Math.max(5, r - 1), column: heads.length } };

  // Offline media: insertion (order) names and their pieces
  if (tree.byLevel.offline.length) {
    r += 2;
    const oh = [LEVEL_LABELS.offline, LEVEL_LABELS.offlinePiece, 'Meio', 'Suporte', 'Formato', 'Duração', 'Validação'];
    oh.forEach((h, i) => { const c = ws.getCell(r, i + 1); c.value = h; c.font = { name: FONT, bold: true, size: 10, color: { argb: 'FFB54708' } }; c.fill = fill('FFFDF0E1'); c.border = { bottom: { style: 'medium', color: { argb: 'FFB54708' } } }; });
    r++;
    for (const o of tree.byLevel.offline) {
      const line = lines.find((l) => l.id === o.lineIds[0]);
      const kids = tree.children.get(o.id) ?? [];
      for (const p of kids.length ? kids : [undefined]) {
        const msgs = [...(issuesBy.get(o.id) ?? []), ...(p ? issuesBy.get(p.id) ?? [] : [])];
        const vals = [finalName(o), p ? finalName(p) : '', line?.media ?? '', line?.platform ?? '', line?.format ?? '', line?.duration ? `${line.duration}s` : '',
          msgs.length ? [...new Set(msgs)].join(' · ') : 'OK'];
        vals.forEach((v, i) => { const cell = ws.getCell(r, i + 1); cell.value = v; cell.font = { name: FONT, size: 9, color: { argb: i === vals.length - 1 && msgs.length ? 'FFB42318' : C.ink } }; cell.border = { bottom: thin }; });
        r++;
      }
    }
  }
}


// =====================================================================================
// Reporting workbook: planned vs real, for the client
// =====================================================================================

/** A titled, wrapped free-text block (insights); returns the next free row. */
function insightBlock(ws: ExcelJS.Worksheet, r: number, label: string, text: string, span: number, color: string) {
  ws.mergeCells(r, 1, r, span);
  const h = ws.getCell(r, 1); h.value = label.toUpperCase(); h.font = { name: FONT, bold: true, size: 9.5, color: { argb: color } };
  r++;
  ws.mergeCells(r, 1, r, span);
  const c = ws.getCell(r, 1); c.value = text.trim(); c.alignment = { wrapText: true, vertical: 'top' };
  c.font = { name: FONT, size: 10, color: { argb: C.ink } }; c.fill = fill('FFF6F8FC');
  const chars = Math.max(60, span * 13);
  ws.getRow(r).height = Math.max(30, text.trim().split('\n').reduce((n, p) => n + Math.max(1, Math.ceil(p.length / chars)), 0) * 14 + 8);
  return r + 2;
}

export async function reportWorkbookBytes(campaign: Campaign, lines: PlanLine[], settings: Settings, day: string) {
  const rep = campaignReport(lines, day);
  const wb = new ExcelJS.Workbook();
  wb.creator = settings.agency;
  wb.created = new Date();
  wb.calcProperties = { fullCalcOnLoad: true };
  const T = rep.total;
  const headRow = (ws: ExcelJS.Worksheet, r: number, heads: string[], color = C.accent) => heads.forEach((h, i) => {
    const c = ws.getCell(r, i + 1);
    c.value = h; c.font = { name: FONT, bold: true, size: 10, color: { argb: C.strat } }; c.fill = fill(tint(color));
    c.border = { bottom: { style: 'medium', color: { argb: color } } }; c.alignment = { vertical: 'middle', wrapText: true, horizontal: i ? 'right' : 'left' };
  });
  const fmtOf = (k: RKey) => (k === 'spend' ? EUR : k === 'grp' ? DEC : INT);
  const repMedia = MEDIA_ORDER.filter((m) => lines.some((l) => l.media === m));
  const finish = addCover(wb, {
    kicker: 'Reporting', title: campaign.name, subtitle: `${campaign.client}${campaign.brand ? ' · ' + campaign.brand : ''}`, media: repMedia, agency: settings.agency,
    facts: [['Campanha', `Nº ${campaign.number}`], ['Período', period(campaign)], ['Dados até', fmtDate(day)], ['Meios', repMedia.join(', ') || '—'],
      ['Investimento planeado', eurTxt(T.planned.spend ?? 0)], ['Investimento real', eurTxt(T.real.spend ?? 0)]],
    note: 'Planeado = plano aprovado · Estimado = planeado proporcional ao tempo decorrido · Real = dados reportados pelas plataformas e meios.',
  });

  // 1 · Summary
  {
    const ws = wb.addWorksheet('Reporting', { views: [{ showGridLines: false }], properties: { tabColor: { argb: C.strat } } });
    ws.columns = [{ width: 28 }, { width: 16 }, { width: 16 }, { width: 16 }, { width: 14 }, { width: 16 }];
    title(ws, campaign, `Reporting · planeado vs real · dados até ${fmtDate(day)}`, 6);
    sectionHeader(ws, 5, 1, 'Indicadores da campanha', 6);
    headRow(ws, 6, ['Indicador', 'Planeado', 'Esperado à data', 'Real', '% do planeado', '% do esperado']);
    let r = 7;
    for (const { k, label } of RKEYS) {
      if (!T.planned[k] && !T.real[k]) continue;
      ws.getCell(r, 1).value = label;
      ws.getCell(r, 2).value = T.planned[k]; ws.getCell(r, 3).value = T.expected[k]; ws.getCell(r, 4).value = T.real[k];
      ws.getCell(r, 5).value = { formula: `IFERROR(D${r}/B${r},"")` } as ExcelJS.CellFormulaValue;
      ws.getCell(r, 6).value = { formula: `IFERROR(D${r}/C${r},"")` } as ExcelJS.CellFormulaValue;
      [2, 3, 4].forEach((c) => (ws.getCell(r, c).numFmt = fmtOf(k)));
      [5, 6].forEach((c) => (ws.getCell(r, c).numFmt = '0.0%'));
      for (let c = 1; c <= 6; c++) { ws.getCell(r, c).font = { name: FONT, size: 10, bold: c === 4 || c === 1 }; ws.getCell(r, c).border = { bottom: thin }; }
      r++;
    }
    r += 2;
    sectionHeader(ws, r, 1, 'Custos unitários', 6); r++;
    headRow(ws, r, ['KPI', 'Planeado', 'Real', 'Variação']); r++;
    const p = ratios(T.planned), q = ratios(T.real);
    for (const [k, a, b, f] of [['CPM', p.cpm, q.cpm, EUR2], ['CTR', p.ctr === undefined ? undefined : p.ctr / 100, q.ctr === undefined ? undefined : q.ctr / 100, PCT], ['CPC', p.cpc, q.cpc, EUR2], ['CPL', p.cpl, q.cpl, EUR2], ['CPA', p.cpa, q.cpa, EUR2], ['CPP (GRP)', p.cpp, q.cpp, EUR2]] as [string, number | undefined, number | undefined, string][]) {
      if (a === undefined) continue;
      ws.getCell(r, 1).value = k; ws.getCell(r, 2).value = a; ws.getCell(r, 3).value = b ?? null;
      ws.getCell(r, 4).value = { formula: `IFERROR(C${r}/B${r}-1,"")` } as ExcelJS.CellFormulaValue;
      ws.getCell(r, 2).numFmt = f; ws.getCell(r, 3).numFmt = f; ws.getCell(r, 4).numFmt = '+0.0%;-0.0%';
      for (let c = 1; c <= 4; c++) { ws.getCell(r, c).font = { name: FONT, size: 10 }; ws.getCell(r, c).border = { bottom: thin }; }
      r++;
    }
    // free-text insights written by the team
    const ins = campaign.insights;
    const blocks: [string, string][] = [['Campanha', ins?.general ?? ''] as [string, string], ...rep.byMedia.map((m) => [m.media, ins?.media?.[m.media] ?? ''] as [string, string])].filter(([, t]) => t.trim());
    r += 2;
    sectionHeader(ws, r, 1, 'Insights e comentários', 6); r++;
    if (!blocks.length) { ws.getCell(r, 1).value = 'Sem comentários registados.'; ws.getCell(r, 1).font = { name: FONT, size: 10, italic: true, color: { argb: C.inkSoft } }; }
    for (const [k, t] of blocks) r = insightBlock(ws, r, k, t, 6, MEDIA_TAB[k] ?? C.accent);
  }

  // 2 · By medium
  {
    const ws = wb.addWorksheet('Por meio', { views: [{ state: 'frozen', ySplit: 5, showGridLines: false }], properties: { tabColor: { argb: C.accent } } });
    const ks: RKey[] = ['impressions', 'clicks', 'leads', 'grp', 'insertions'];
    ws.columns = [{ width: 14 }, { width: 15 }, { width: 15 }, { width: 15 }, { width: 12 }, ...ks.flatMap(() => [{ width: 13 }, { width: 13 }]), { width: 10 }];
    title(ws, campaign, 'Reporting por meio', 8);
    headRow(ws, 5, ['Meio', 'Planeado', 'Esperado à data', 'Real', 'Execução', ...ks.flatMap((k) => [`${RKEYS.find((x) => x.k === k)!.label} plan.`, `${RKEYS.find((x) => x.k === k)!.label} real`]), 'Alertas']);
    ws.getRow(5).height = 30;
    let r = 6;
    for (const m of rep.byMedia) {
      const col = MEDIA_TAB[m.media] ?? C.accent;
      const vals: ExcelJS.CellValue[] = [m.media, m.planned.spend, m.expected.spend, m.real.spend, { formula: `IFERROR(D${r}/B${r},"")` } as ExcelJS.CellFormulaValue, ...ks.flatMap((k) => [m.planned[k] || null, m.real[k] || null]), m.alerts];
      vals.forEach((v, i) => {
        const c = ws.getCell(r, i + 1); c.value = v; c.font = { name: FONT, size: 10, bold: i === 0, color: { argb: i === 0 ? col : C.ink } }; c.border = { bottom: thin };
        if (i >= 1 && i <= 3) c.numFmt = EUR; else if (i === 4) c.numFmt = '0.0%'; else if (i > 4 && i < vals.length - 1) c.numFmt = ks[Math.floor((i - 5) / 2)] === 'grp' ? DEC : INT;
      });
      ws.getCell(r, 1).fill = fill(tint(col));
      r++;
    }
    const tot: ExcelJS.CellValue[] = ['Total', T.planned.spend, T.expected.spend, T.real.spend, { formula: `IFERROR(D${r}/B${r},"")` } as ExcelJS.CellFormulaValue, ...ks.flatMap((k) => [T.planned[k] || null, T.real[k] || null]), rep.alerts];
    tot.forEach((v, i) => { const c = ws.getCell(r, i + 1); c.value = v; c.font = { name: FONT, size: 10, bold: true }; c.fill = fill(C.total); c.border = { top: { style: 'medium', color: { argb: C.ink } } }; if (i >= 1 && i <= 3) c.numFmt = EUR; else if (i === 4) c.numFmt = '0.0%'; else if (i > 4 && i < tot.length - 1) c.numFmt = ks[Math.floor((i - 5) / 2)] === 'grp' ? DEC : INT; });
  }

  // 3 · By insertion
  {
    const ws = wb.addWorksheet('Por inserção', { views: [{ state: 'frozen', ySplit: 5, xSplit: 3, showGridLines: false }], properties: { tabColor: { argb: C.costs } } });
    const ks: RKey[] = ['impressions', 'clicks', 'views', 'leads', 'grp', 'insertions'];
    ws.columns = [{ width: 11 }, { width: 22 }, { width: 22 }, { width: 11 }, { width: 11 }, { width: 9 }, { width: 13 }, { width: 13 }, { width: 10 }, { width: 12 }, ...ks.flatMap(() => [{ width: 12 }, { width: 12 }])];
    title(ws, campaign, 'Reporting por inserção', 10);
    headRow(ws, 5, ['Meio', 'Suporte', 'Formato', 'Início', 'Fim', 'Tempo', 'Planeado', 'Real', 'Execução', 'Ritmo', ...ks.flatMap((k) => [`${RKEYS.find((x) => x.k === k)!.label} plan.`, `${RKEYS.find((x) => x.k === k)!.label} real`])]);
    ws.getRow(5).height = 30;
    let r = 6;
    for (const m of rep.byMedia) for (const lr of m.lines) {
      const l = lr.line;
      const vals: ExcelJS.CellValue[] = [l.media, l.platform, l.format, toDate(l.start), toDate(l.end), lr.elapsed, lr.planned.spend, l.actual?.spend ?? null, { formula: `IFERROR(H${r}/G${r},"")` } as ExcelJS.CellFormulaValue, lr.status, ...ks.flatMap((k) => [lr.planned[k] || null, (l.actual?.[k as keyof typeof l.actual] as number | undefined) ?? null])];
      const fm = ['', '', '', 'dd/mm/yyyy', 'dd/mm/yyyy', '0%', EUR, EUR, '0.0%', '', ...ks.flatMap((k) => [k === 'grp' ? DEC : INT, k === 'grp' ? DEC : INT])];
      vals.forEach((v, i) => {
        const c = ws.getCell(r, i + 1); c.value = v; if (fm[i]) c.numFmt = fm[i];
        const bad = i === 9 && (lr.status === 'Abaixo' || lr.status === 'Acima');
        c.font = { name: FONT, size: 10, bold: i === 1 || i === 7, color: { argb: i === 0 ? MEDIA_TAB[l.media] ?? C.ink : bad ? 'FFB42318' : C.ink } }; c.border = { bottom: thin };
      });
      r++;
    }
    ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: Math.max(6, r - 1), column: 10 + ks.length * 2 } };
  }

  // 4 · Detail of each medium by every dimension (format, theme, segment, creative, spot, daypart…)
  for (const m of rep.byMedia) {
    const col = MEDIA_TAB[m.media] ?? C.accent;
    const ks = (MEDIA_KPIS[m.media] ?? []).filter((k) => m.planned[k] > 0);
    const ws = wb.addWorksheet(`Detalhe ${m.media}`, { views: [{ showGridLines: false }], properties: { tabColor: { argb: col } } });
    ws.columns = [{ width: 34 }, { width: 10 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 11 }, ...ks.flatMap(() => [{ width: 13 }, { width: 13 }])];
    title(ws, campaign, `Reporting · detalhe de ${m.media}`, 6 + ks.length * 2);
    let r = 5;
    const mi = campaign.insights?.media?.[m.media]?.trim();
    if (mi) r = insightBlock(ws, r, `Insights · ${m.media}`, mi, 6 + ks.length * 2, col) + 1;
    for (const dim of dimensionsFor(m.media)) {
      const rows = breakdown(m.lines, dim);
      if (rows.length < 1) continue;
      const span = 6 + ks.length * 2;
      ws.mergeCells(r, 1, r, span);
      const h = ws.getCell(r, 1);
      h.value = `POR ${dim.label.toUpperCase()}${dim.allocated ? '  ·  real repartido pelo peso no plano' : ''}`;
      h.font = { name: FONT, bold: true, size: 10, color: { argb: col } };
      for (let i = 1; i <= span; i++) { ws.getCell(r, i).fill = fill(tint(col)); ws.getCell(r, i).border = { bottom: { style: 'medium', color: { argb: col } } }; }
      r++;
      headRow(ws, r, [dim.label, 'Inserções', 'Planeado', 'Esperado à data', 'Real', 'Execução', ...ks.flatMap((k) => [`${RKEYS.find((x) => x.k === k)!.label} plan.`, `${RKEYS.find((x) => x.k === k)!.label} real`])], col);
      ws.getRow(r).height = 28;
      r++;
      const first = r;
      for (const row of rows) {
        const vals: ExcelJS.CellValue[] = [row.value, row.lines, row.planned.spend, row.expected.spend, row.real.spend, { formula: `IFERROR(E${r}/C${r},"")` } as ExcelJS.CellFormulaValue, ...ks.flatMap((k) => [row.planned[k], row.real[k]])];
        vals.forEach((v, i) => {
          const c = ws.getCell(r, i + 1); c.value = v; c.border = { bottom: thin }; c.font = { name: FONT, size: 10, bold: i === 0 || i === 4 };
          if (i >= 2 && i <= 4) c.numFmt = EUR; else if (i === 5) c.numFmt = '0.0%'; else if (i > 5) c.numFmt = ks[Math.floor((i - 6) / 2)] === 'grp' ? DEC : INT;
        });
        r++;
      }
      const tot: ExcelJS.CellValue[] = ['Total', null, { formula: `SUM(C${first}:C${r - 1})` } as ExcelJS.CellFormulaValue, { formula: `SUM(D${first}:D${r - 1})` } as ExcelJS.CellFormulaValue, { formula: `SUM(E${first}:E${r - 1})` } as ExcelJS.CellFormulaValue, { formula: `IFERROR(E${r}/C${r},"")` } as ExcelJS.CellFormulaValue,
        ...ks.flatMap((_, j) => [6 + j * 2 + 1, 6 + j * 2 + 2].map((cc) => ({ formula: `SUM(${colLetter(cc)}${first}:${colLetter(cc)}${r - 1})` } as ExcelJS.CellFormulaValue)))];
      tot.forEach((v, i) => { const c = ws.getCell(r, i + 1); c.value = v; c.font = { name: FONT, size: 10, bold: true }; c.fill = fill(C.total); if (i >= 2 && i <= 4) c.numFmt = EUR; else if (i === 5) c.numFmt = '0.0%'; else if (i > 5) c.numFmt = ks[Math.floor((i - 6) / 2)] === 'grp' ? DEC : INT; });
      r += 3;
    }
  }

  finish();
  wb.eachSheet((ws) => { ws.views = (ws.views?.length ? ws.views : [{}]).map((v) => ({ ...v, zoomScale: ZOOM, zoomScaleNormal: ZOOM })) as ExcelJS.WorksheetView[]; ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }; });
  wb.eachSheet((ws) => ws.eachRow({ includeEmpty: false }, (row) => row.eachCell({ includeEmpty: true }, (cell) => { cell.font = { ...(cell.font ?? {}), name: FONT }; })));
  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}

// =====================================================================================
// Miner export: the grouped view and every filtered row
// =====================================================================================

export async function minerWorkbookBytes(rows: MinerRow[], dims: MinerDim[], cols: MinerMeasure[], agency: string, filters: Partial<Record<MinerDim, string[]>>) {
  const wb = new ExcelJS.Workbook();
  wb.creator = agency; wb.created = new Date();
  const fmtOf = (k: MinerMeasure) => { const m = MEASURES.find((x) => x.k === k)!; return m.kind === 'money' ? (k === 'cpm' || k === 'cpp' ? EUR2 : EUR) : m.kind === 'pct' ? '0.0' : m.kind === 'dec' ? DEC : INT; };
  const banner = (ws: ExcelJS.Worksheet, titleText: string, span: number) => {
    ws.mergeCells(1, 1, 1, span);
    const t = ws.getCell(1, 1);
    t.value = { richText: [{ text: 'MINER   ', font: { name: FONT, size: 10, bold: true, color: { argb: C.accent } } }, { text: titleText, font: { name: FONT, size: 16, bold: true, color: { argb: C.strat } } }] };
    ws.getRow(1).height = 32;
    for (let c = 1; c <= span; c++) { ws.getCell(1, c).fill = fill(C.banner); ws.getCell(2, c).fill = fill(C.banner); ws.getCell(3, c).fill = fill(C.accent); }
    ws.mergeCells(2, 1, 2, span);
    const f = Object.entries(filters).filter(([, v]) => v?.length).map(([k, v]) => `${DIMS.find((d) => d.k === k)?.label}: ${v!.join(', ')}`).join('  |  ');
    ws.getCell(2, 1).value = `${agency}  |  extraído a ${new Date().toLocaleDateString('pt-PT')}  |  ${rows.length} linhas${f ? '  |  ' + f : ''}`;
    ws.getCell(2, 1).font = { name: FONT, size: 9.5, color: { argb: C.bannerSoft } };
    ws.getRow(3).height = 4;
  };
  const head = (ws: ExcelJS.Worksheet, r: number, hs: string[]) => hs.forEach((h, i) => { const c = ws.getCell(r, i + 1); c.value = h; c.font = { name: FONT, bold: true, size: 10, color: { argb: C.strat } }; c.fill = fill(C.accentSoft); c.border = { bottom: { style: 'medium', color: { argb: C.accent } } }; c.alignment = { wrapText: true, vertical: 'middle', horizontal: i < (dims.length || 1) ? 'left' : 'right' }; });

  let finish: () => void;
  {
    const f = Object.entries(filters).filter(([, v]) => v?.length).map(([k, v]) => [DIMS.find((d) => d.k === k)?.label ?? k, v!.join(', ')] as [string, string]);
    const t = sum(rows);
    finish = addCover(wb, {
      kicker: 'Miner', title: 'Investimentos da agência', subtitle: dims.length ? `Agrupado por ${dims.map((d) => DIMS.find((x) => x.k === d)!.label.toLowerCase()).join(' › ')}` : 'Todas as linhas', agency,
      media: [...new Set(rows.filter((r) => r.kind === 'Media').map((r) => r.media))],
      facts: [['Linhas', new Intl.NumberFormat('pt-PT', GROUP).format(rows.length)], ['Valor de tabela', eurTxt(t.gross)], ['Investimento negociado', eurTxt(t.net)], ['Fees', eurTxt(t.fee)], ['Total', eurTxt(t.total)], ...(f.length ? f : [['Filtros', 'Sem filtros'] as [string, string]])],
    });
  }
  // 1 · grouped
  if (dims.length) {
    const ws = wb.addWorksheet('Agrupado', { views: [{ state: 'frozen', ySplit: 5, showGridLines: false }] });
    ws.columns = [...dims.map(() => ({ width: 24 })), ...cols.map(() => ({ width: 16 }))];
    banner(ws, `Investimentos por ${dims.map((d) => DIMS.find((x) => x.k === d)!.label.toLowerCase()).join(' › ')}`, dims.length + cols.length);
    head(ws, 5, [...dims.map((d) => DIMS.find((x) => x.k === d)!.label), ...cols.map((c) => MEASURES.find((m) => m.k === c)!.label)]);
    ws.getRow(5).height = 30;
    let r = 6;
    const write = (gs: Group[]) => {
      for (const g of [...gs].sort((a, b) => b.agg.total - a.agg.total || b.agg.net - a.agg.net)) {
        ws.getCell(r, g.depth + 1).value = g.label;
        cols.forEach((c, i) => { const cell = ws.getCell(r, dims.length + 1 + i); cell.value = measure(g.agg, c) ?? null; cell.numFmt = fmtOf(c); });
        for (let c = 1; c <= dims.length + cols.length; c++) {
          const cell = ws.getCell(r, c);
          cell.font = { name: FONT, size: 10, bold: g.depth === 0 || (c === g.depth + 1) };
          if (g.depth === 0) cell.fill = fill('FFF4F6FB');
          cell.border = { bottom: thin };
        }
        r++;
        write(g.children);
      }
    };
    write(group(rows, dims));
    const t = sum(rows);
    ws.getCell(r, 1).value = 'Total';
    cols.forEach((c, i) => { const cell = ws.getCell(r, dims.length + 1 + i); cell.value = measure(t, c) ?? null; cell.numFmt = fmtOf(c); });
    for (let c = 1; c <= dims.length + cols.length; c++) { const cell = ws.getCell(r, c); cell.font = { name: FONT, size: 10, bold: true }; cell.fill = fill(C.total); cell.border = { top: { style: 'medium', color: { argb: C.ink } } }; }
  }

  // 2 · every row (flat, ready for pivot tables)
  {
    const ws = wb.addWorksheet('Dados', { views: [{ state: 'frozen', ySplit: 5, xSplit: 3, showGridLines: false }] });
    const ms: (keyof MinerRow)[] = ['gross', 'net', 'tech', 'fee', 'total', 'real', 'impressions', 'clicks', 'views', 'leads', 'grp', 'insertions'];
    const msLabel: Record<string, string> = { gross: 'Valor de tabela', net: 'Investimento negociado', tech: 'Custos técnicos', fee: 'Fee da agência', total: 'Total', real: 'Executado (real)', impressions: 'Impressões', clicks: 'Cliques', views: 'Views', leads: 'Leads', grp: 'GRP', insertions: 'Inserções / spots' };
    const dimCols: (keyof MinerRow)[] = ['year', 'month', 'clientNo', 'client', 'brand', 'campaignNo', 'campaign', 'campaignStatus', 'media', 'channel', 'supplier', 'vehicle', 'format', 'funnel', 'type', 'buyType', 'kind'];
    const dimLabel: Record<string, string> = { clientNo: 'Nº cliente', campaignNo: 'Nº campanha', ...Object.fromEntries(DIMS.map((d) => [d.k, d.label])) };
    ws.columns = [...dimCols.map((k) => ({ width: k === 'campaign' || k === 'client' || k === 'vehicle' || k === 'format' ? 24 : 12 })), ...ms.map(() => ({ width: 15 }))];
    banner(ws, 'Todos os investimentos', dimCols.length + ms.length);
    const savedDims = dims; dims = [] as MinerDim[];
    head(ws, 5, [...dimCols.map((k) => dimLabel[k] ?? String(k)), ...ms.map((k) => msLabel[k])]);
    dims = savedDims;
    ws.getRow(5).height = 30;
    rows.forEach((row, i) => {
      const r = 6 + i;
      dimCols.forEach((k, j) => { const c = ws.getCell(r, j + 1); c.value = k === 'year' || k === 'clientNo' || k === 'campaignNo' ? Number(row[k]) || null : (row[k] as string); c.font = { name: FONT, size: 9.5 }; });
      ms.forEach((k, j) => { const c = ws.getCell(r, dimCols.length + j + 1); c.value = Math.round((row[k] as number) * 100) / 100; c.numFmt = k === 'grp' ? DEC : ['impressions', 'clicks', 'views', 'leads', 'insertions'].includes(k) ? INT : EUR; c.font = { name: FONT, size: 9.5 }; });
    });
    ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: Math.max(6, 5 + rows.length), column: dimCols.length + ms.length } };
  }
  finish();
  wb.eachSheet((ws) => { ws.views = (ws.views?.length ? ws.views : [{}]).map((v) => ({ ...v, zoomScale: ZOOM, zoomScaleNormal: ZOOM })) as ExcelJS.WorksheetView[]; });
  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}

// =====================================================================================
// Cover sheet (capa) shared by every exported workbook
// =====================================================================================

const eurTxt = (n: number) => new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, ...GROUP }).format(n);
const period = (c: Campaign) => `${fmtDate(c.start)} – ${fmtDate(c.end)}`;
interface CoverOpts { kicker: string; title: string; subtitle?: string; facts: [string, string][]; media?: string[]; agency: string; note?: string }

/**
 * Adds a "Capa" sheet as the first tab and returns a function that writes the table of contents
 * (with links to every other sheet) once the workbook is complete.
 */
function addCover(wb: ExcelJS.Workbook, o: CoverOpts) {
  const ws = wb.addWorksheet('Capa', { views: [{ showGridLines: false }], properties: { tabColor: { argb: C.accent } } });
  ws.columns = [{ width: 4 }, { width: 30 }, { width: 46 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 4 }];
  const media = o.media?.length ? o.media : ['Digital', 'TV', 'Rádio', 'Imprensa', 'Exterior', 'Cinema'];
  // colour stripe of the media in the document
  for (let c = 1; c <= 7; c++) { const m = media[Math.min(media.length - 1, Math.floor(((c - 1) / 7) * media.length))]; ws.getCell(1, c).fill = fill(MEDIA_TAB[m] ?? C.accent); }
  ws.getRow(1).height = 8;
  for (let r = 2; r <= 9; r++) for (let c = 1; c <= 7; c++) ws.getCell(r, c).fill = fill(C.banner);
  ws.getCell(3, 2).value = o.kicker.toUpperCase(); ws.getCell(3, 2).font = { name: FONT, size: 11, bold: true, color: { argb: C.accent } };
  ws.mergeCells(4, 2, 5, 6);
  ws.getCell(4, 2).value = o.title; ws.getCell(4, 2).font = { name: FONT, size: 26, bold: true, color: { argb: C.strat } }; ws.getCell(4, 2).alignment = { vertical: 'middle', wrapText: true };
  ws.getRow(4).height = 30; ws.getRow(5).height = 30;
  if (o.subtitle) { ws.mergeCells(6, 2, 6, 6); ws.getCell(6, 2).value = o.subtitle; ws.getCell(6, 2).font = { name: FONT, size: 13, color: { argb: C.inkSoft } }; }
  ws.mergeCells(8, 2, 8, 6);
  ws.getCell(8, 2).value = `${o.agency}   ·   documento gerado a ${new Date().toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', year: 'numeric' })}`;
  ws.getCell(8, 2).font = { name: FONT, size: 10, color: { argb: C.inkSoft } };
  for (let c = 1; c <= 7; c++) ws.getCell(10, c).fill = fill(C.accent);
  ws.getRow(10).height = 4;
  let r = 12;
  for (const [k, v] of o.facts) {
    ws.getCell(r, 2).value = k; ws.getCell(r, 2).font = { name: FONT, size: 10.5, color: { argb: C.inkSoft } };
    ws.mergeCells(r, 3, r, 6); ws.getCell(r, 3).value = v; ws.getCell(r, 3).font = { name: FONT, size: 11, bold: true, color: { argb: C.ink } };
    for (let c = 2; c <= 6; c++) ws.getCell(r, c).border = { bottom: thin };
    r++;
  }
  const contentsRow = r + 2;
  return () => {
    let row = contentsRow;
    ws.getCell(row, 2).value = 'CONTEÚDO'; ws.getCell(row, 2).font = { name: FONT, size: 10, bold: true, color: { argb: C.accent } };
    row++;
    wb.worksheets.filter((s) => s.name !== 'Capa').forEach((s, i) => {
      ws.getCell(row, 2).value = `${String(i + 1).padStart(2, '0')}`; ws.getCell(row, 2).font = { name: FONT, size: 10.5, color: { argb: C.inkSoft } }; ws.getCell(row, 2).alignment = { horizontal: 'right' };
      ws.mergeCells(row, 3, row, 6);
      ws.getCell(row, 3).value = { text: s.name, hyperlink: `#'${s.name.replace(/'/g, "''")}'!A1` };
      ws.getCell(row, 3).font = { name: FONT, size: 11, bold: true, color: { argb: s.properties.tabColor?.argb ?? C.accent }, underline: false };
      for (let c = 2; c <= 6; c++) ws.getCell(row, c).border = { bottom: thin };
      row++;
    });
    if (o.note) { row += 1; ws.mergeCells(row, 2, row + 1, 6); const n = ws.getCell(row, 2); n.value = o.note; n.font = { name: FONT, size: 9, italic: true, color: { argb: C.inkSoft } }; n.alignment = { wrapText: true, vertical: 'top' }; }
    ws.pageSetup = { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1, paperSize: 9 };
  };
}

// =====================================================================================
// Material request (pedido de materiais): one sheet per medium, with that medium's specs
// =====================================================================================

type PMCol = { h: string; w: number; v: (it: PMItem, p: PMItem['pieces'][number]) => ExcelJS.CellValue; date?: boolean; wrap?: boolean; mono?: boolean };

function pmColumns(media: string): PMCol[] {
  const head: PMCol[] = [
    { h: media === 'TV' ? 'Canal' : media === 'Rádio' ? 'Estação' : media === 'Digital' ? 'Plataforma' : 'Suporte', w: 20, v: (it) => it.vehicle },
    { h: 'Formato', w: 20, v: (it) => it.format },
    { h: media === 'TV' || media === 'Rádio' || media === 'Cinema' ? 'Spot' : 'Peça / criatividade', w: 24, v: (_, p) => p.creative },
    { h: 'Nome do ficheiro', w: 50, v: (_, p) => p.name, mono: true },
    { h: 'Prazo de entrega', w: 12, v: (it) => (it.due ? toDate(it.due) : null), date: true },
    { h: 'Período em antena', w: 22, v: (it) => (it.start ? `${fmtDate(it.start)} – ${fmtDate(it.end ?? it.start)}` : '') },
  ];
  const s = (k: keyof PMItem['spec'], h: string, w: number, wrap = true): PMCol => ({ h, w, v: (it) => (it.spec[k] as string | undefined) ?? '', wrap });
  const tail: PMCol[] = [s('notes', 'Notas técnicas', 40), s('deliverTo', 'Entregar a', 26)];
  switch (media) {
    case 'Digital': return [...head.slice(0, 3), { h: 'Tema', w: 14, v: (_, p) => p.theme ?? '' }, ...head.slice(3), s('dimensions', 'Dimensões', 26), s('ratio', 'Proporção', 12, false), s('fileType', 'Ficheiro', 24), s('maxWeight', 'Peso máx.', 14), s('duration', 'Duração', 16), s('copy', 'Texto / copy', 34), ...tail, { h: 'URL de destino (com UTMs)', w: 46, v: (_, p) => (p.url ? { text: p.url, hyperlink: p.url } : '') }];
    case 'TV': case 'Cinema': return [...head, s('duration', 'Duração', 18), s('dimensions', 'Vídeo', 24), s('fileType', 'Ficheiro', 28), s('audio', 'Áudio', 24), ...tail];
    case 'Rádio': return [...head, s('duration', 'Duração', 18), s('fileType', 'Ficheiro', 28), s('audio', 'Áudio', 24), ...tail];
    default: return [...head, s('dimensions', 'Dimensões', 30), s('fileType', 'Ficheiro', 28), s('maxWeight', 'Peso máx.', 14), s('duration', 'Duração', 14), ...tail];
  }
}

export async function pmWorkbookBytes(pm: MaterialRequest, client: Client, campaign: Campaign | undefined, agency: string) {
  const wb = new ExcelJS.Workbook();
  wb.creator = agency; wb.created = new Date();
  const order = ['Digital', 'TV', 'Rádio', 'Imprensa', 'Exterior', 'Cinema'];
  const media = order.filter((m) => pm.items.some((i) => i.media === m));
  const pieces = pm.items.reduce((a, i) => a + Math.max(1, i.pieces.length), 0);
  const finish = addCover(wb, {
    kicker: 'Pedido de materiais', title: pm.title, subtitle: `${client.name}${pm.brand ? ' · ' + pm.brand : ''}${campaign ? ` · campanha ${campaign.number}` : ''}`, media, agency,
    facts: [['Referência', pm.ref], ['Cliente', client.legalName || client.name], ...(campaign ? [['Campanha', `${campaign.number} · ${campaign.name}`] as [string, string], ['Período', `${fmtDate(campaign.start)} – ${fmtDate(campaign.end)}`] as [string, string]] : []),
      ['Agência criativa', pm.agency ?? '—'], ['Contacto', pm.agencyContact ?? '—'], ['Prazo geral de entrega', pm.due ? fmtDate(pm.due) : '—'], ['Meios', media.join(', ')], ['Formatos · peças', `${pm.items.length} formatos · ${pieces} peças`], ...(pm.notes ? [['Notas', pm.notes] as [string, string]] : [])],
    note: 'Especificações de referência: em caso de dúvida prevalece a ficha técnica mais recente de cada meio. Os nomes dos ficheiros seguem as regras de naming da campanha e devem ser mantidos.',
  });

  // one sheet per medium
  for (const m of media) {
    const col = MEDIA_TAB[m] ?? C.accent;
    const cols = pmColumns(m);
    const items = pm.items.filter((i) => i.media === m).sort((a, b) => (a.due ?? '').localeCompare(b.due ?? '') || a.vehicle.localeCompare(b.vehicle));
    const ws = wb.addWorksheet(`Materiais ${m}`, { views: [{ state: 'frozen', ySplit: 5, xSplit: 2, showGridLines: false }], properties: { tabColor: { argb: col } } });
    ws.columns = cols.map((c) => ({ width: c.w }));
    title(ws, campaign ?? ({ name: pm.title, number: 0, client: client.name, brand: pm.brand ?? '', start: pm.due ?? '', end: pm.due ?? '' } as unknown as Campaign), `${m} · ${pm.ref}`, cols.length, 'PEDIDO DE MATERIAIS');
    ws.mergeCells(4, 1, 4, cols.length);
    ws.getCell(4, 1).value = `${m.toUpperCase()}  ·  ${items.length} ${items.length === 1 ? 'formato' : 'formatos'}  ·  ${items.reduce((a, i) => a + Math.max(1, i.pieces.length), 0)} peças`;
    ws.getCell(4, 1).font = { name: FONT, bold: true, size: 10, color: { argb: col } };
    for (let c = 1; c <= cols.length; c++) { ws.getCell(4, c).fill = fill(tint(col)); ws.getCell(4, c).border = { bottom: { style: 'medium', color: { argb: col } } }; }
    cols.forEach((c, i) => { const h = ws.getCell(5, i + 1); h.value = c.h; h.font = { name: FONT, bold: true, size: 10, color: { argb: C.ink } }; h.fill = fill(C.band); h.border = { bottom: { style: 'medium', color: { argb: C.ink } } }; h.alignment = { wrapText: true, vertical: 'middle' }; });
    ws.getRow(5).height = 30;
    let r = 6;
    items.forEach((it, idx) => {
      const ps = it.pieces.length ? it.pieces : [{ name: '', creative: '' }];
      for (const p of ps) {
        cols.forEach((c, i) => {
          const cell = ws.getCell(r, i + 1);
          cell.value = c.v(it, p);
          if (c.date) cell.numFmt = 'dd/mm/yyyy';
          cell.alignment = { wrapText: !!c.wrap, vertical: 'top' };
          cell.font = { name: c.mono ? 'Consolas' : FONT, size: c.mono ? 9 : 10, bold: i === 0 || !!c.date, color: { argb: c.h.startsWith('URL') && p.url ? C.accent : C.ink } };
          cell.border = { bottom: thin };
          if (idx % 2) cell.fill = fill('FFFAFBFD');
        });
        const longest = Math.max(...cols.filter((c) => c.wrap).map((c) => String(c.v(it, p) ?? '').length / Math.max(1, c.w / 1.1)));
        ws.getRow(r).height = Math.max(18, Math.ceil(longest) * 13 + 4);
        r++;
      }
    });
    ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: Math.max(6, r - 1), column: cols.length } };
  }
  // deadlines across media
  const ds = wb.addWorksheet('Prazos', { views: [{ showGridLines: false }], properties: { tabColor: { argb: C.costs } } });
  ds.columns = [{ width: 14 }, { width: 12 }, { width: 28 }, { width: 26 }, { width: 10 }, { width: 30 }, { width: 12 }];
  title(ds, campaign ?? ({ name: pm.title, number: 0, client: client.name, brand: pm.brand ?? '', start: pm.due ?? '', end: pm.due ?? '' } as unknown as Campaign), `Prazos de entrega · ${pm.ref}`, 7, 'PEDIDO DE MATERIAIS');
  ['Prazo', 'Meio', 'Suporte', 'Formato', 'Peças', 'Entregar a', 'Recebido'].forEach((h, i) => { const c = ds.getCell(5, i + 1); c.value = h; c.font = { name: FONT, bold: true, size: 10 }; c.fill = fill(C.band); c.border = { bottom: { style: 'medium', color: { argb: C.ink } } }; });
  [...pm.items].sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9')).forEach((it, i) => {
    const row = 6 + i;
    const vals: ExcelJS.CellValue[] = [it.due ? toDate(it.due) : null, it.media, it.vehicle, it.format, it.pieces.length, it.spec.deliverTo ?? '', it.received ? 'Sim' : 'Não'];
    vals.forEach((v, j) => { const c = ds.getCell(row, j + 1); c.value = v; c.font = { name: FONT, size: 10, bold: j === 0, color: { argb: j === 1 ? MEDIA_TAB[it.media] ?? C.ink : C.ink } }; c.border = { bottom: thin }; if (j === 0) c.numFmt = 'dd/mm/yyyy'; });
  });

  finish();
  wb.eachSheet((s) => { s.views = (s.views?.length ? s.views : [{}]).map((v) => ({ ...v, zoomScale: ZOOM, zoomScaleNormal: ZOOM })) as ExcelJS.WorksheetView[]; if (s.name !== 'Capa') s.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }; });
  wb.eachSheet((s) => s.eachRow({ includeEmpty: false }, (row) => row.eachCell({ includeEmpty: true }, (cell) => { if (cell.font?.name !== 'Consolas') cell.font = { ...(cell.font ?? {}), name: FONT }; })));
  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}

// =====================================================================================
// Ordem de publicidade (OP): the order sent to the publisher to buy the campaign
// =====================================================================================

interface OrderCtx { order: InsertionOrder; lines: PlanLine[]; client: Client; campaign: Campaign; agency: string; po?: PurchaseOrder; costCenter?: string; issuer?: string }

/** Quantity bought and unit price, in the publisher's own terms. */
function boughtUnits(l: PlanLine): { q: number | null; unit: string; qFmt: string; price: number | null; priceLabel: string } {
  const v = l.values;
  const per = (n?: number, k = 1) => (n ? (v.gross ?? 0) / n * k : null);
  switch (l.buyType) {
    case 'CPM': case 'vCPM': return { q: v.impressions ?? null, unit: 'impressões', qFmt: INT, price: per(v.impressions, 1000), priceLabel: `${l.buyType} tabela` };
    case 'CPC': return { q: v.clicks ?? null, unit: 'cliques', qFmt: INT, price: per(v.clicks), priceLabel: 'CPC tabela' };
    case 'CPV': case 'CPCV': return { q: v.views ?? null, unit: 'visualizações', qFmt: INT, price: per(v.views), priceLabel: `${l.buyType} tabela` };
    case 'CPL': return { q: v.leads ?? null, unit: 'leads', qFmt: INT, price: per(v.leads), priceLabel: 'CPL tabela' };
    case 'CPA': return { q: v.conversions ?? null, unit: 'conversões', qFmt: INT, price: per(v.conversions), priceLabel: 'CPA tabela' };
    case 'CPP': return { q: v.grp ?? null, unit: 'GRP', qFmt: DEC, price: per(v.grp), priceLabel: 'CPP tabela' };
    case 'Flat Fee': return { q: 1, unit: 'valor fixo', qFmt: INT, price: v.gross ?? null, priceLabel: 'Valor fixo' };
    default: return { q: v.insertions ?? null, unit: l.media === 'TV' || l.media === 'Rádio' || l.media === 'Cinema' ? 'spots' : 'inserções', qFmt: INT, price: v.unitPrice ?? per(v.insertions), priceLabel: 'Preço unitário' };
  }
}

export async function orderWorkbookBytes(x: OrderCtx) {
  const { order: o, lines, client, campaign, agency, po } = x;
  const wb = new ExcelJS.Workbook();
  wb.creator = agency; wb.created = new Date();
  wb.calcProperties = { fullCalcOnLoad: true };
  const col = MEDIA_TAB[o.media] ?? C.accent;
  const gross = lines.reduce((a, l) => a + (l.values.gross ?? 0), 0);
  const net = lines.reduce((a, l) => a + (l.values.net ?? 0), 0);
  const start = lines.map((l) => l.start).sort()[0] ?? campaign.start;
  const end = lines.map((l) => l.end).sort().slice(-1)[0] ?? campaign.end;
  const finish = addCover(wb, {
    kicker: 'Ordem de publicidade', title: `${o.ref}${o.version > 1 ? ` · versão ${o.version}` : ''}`, subtitle: `${o.supplier} · ${o.media}`, media: [o.media], agency,
    facts: [['Fornecedor', o.supplier], ['Anunciante', client.legalName || client.name], ['Campanha', `Nº ${campaign.number} · ${campaign.name}`], ['Marca', campaign.brand || '—'],
      ['Período', `${fmtDate(start)} – ${fmtDate(end)}`], ['Formatos', String(lines.length)], ['Valor líquido', eurTxt(net)], ['Emitida a', fmtDate(o.issuedAt.slice(0, 10))]],
    note: 'Esta ordem só é válida com a confirmação do fornecedor. Qualquer alteração dá origem a uma nova versão com o mesmo número.',
  });

  const ws = wb.addWorksheet('Ordem de publicidade', { views: [{ showGridLines: false }], properties: { tabColor: { argb: col } } });
  const heads = ['Suporte', 'Formato', 'Colocação / programa', 'Início', 'Fim', 'Duração', 'Modelo', 'Quantidade', 'Unidade', 'Preço tabela', 'Valor bruto', 'Desconto', 'Valor líquido'];
  ws.columns = [{ width: 22 }, { width: 24 }, { width: 26 }, { width: 11 }, { width: 11 }, { width: 9 }, { width: 11 }, { width: 13 }, { width: 13 }, { width: 13 }, { width: 14 }, { width: 10 }, { width: 15 }];
  const span = heads.length;
  // heading
  for (let c = 1; c <= span; c++) { ws.getCell(1, c).fill = fill(col); ws.getCell(2, c).fill = fill(C.banner); ws.getCell(3, c).fill = fill(C.banner); }
  ws.getRow(1).height = 6;
  ws.mergeCells(2, 1, 2, 7); ws.getCell(2, 1).value = 'ORDEM DE PUBLICIDADE'; ws.getCell(2, 1).font = { name: FONT, size: 18, bold: true, color: { argb: C.strat } };
  ws.mergeCells(2, 8, 2, span); ws.getCell(2, 8).value = `${o.ref}${o.version > 1 ? `  ·  v${o.version}` : ''}`; ws.getCell(2, 8).font = { name: FONT, size: 16, bold: true, color: { argb: col } }; ws.getCell(2, 8).alignment = { horizontal: 'right' };
  ws.mergeCells(3, 1, 3, span); ws.getCell(3, 1).value = `Emitida a ${fmtDate(o.issuedAt.slice(0, 10))}${x.issuer ? ' por ' + x.issuer : ''}  ·  ${agency}`; ws.getCell(3, 1).font = { name: FONT, size: 10, color: { argb: C.inkSoft } };
  ws.getRow(2).height = 30;
  // parties
  const box = (r: number, c1: number, c2: number, head: string, rows: [string, string][]) => {
    ws.mergeCells(r, c1, r, c2); const h = ws.getCell(r, c1); h.value = head; h.font = { name: FONT, size: 9.5, bold: true, color: { argb: col } };
    for (let c = c1; c <= c2; c++) ws.getCell(r, c).border = { bottom: { style: 'medium', color: { argb: col } } };
    rows.forEach(([k, v], i) => {
      const rr = r + 1 + i;
      ws.getCell(rr, c1).value = k; ws.getCell(rr, c1).font = { name: FONT, size: 9.5, color: { argb: C.inkSoft } };
      ws.mergeCells(rr, c1 + 1, rr, c2); ws.getCell(rr, c1 + 1).value = v; ws.getCell(rr, c1 + 1).font = { name: FONT, size: 10, bold: true, color: { argb: C.ink } };
      for (let c = c1; c <= c2; c++) ws.getCell(rr, c).border = { bottom: thin };
    });
    return r + 1 + rows.length;
  };
  const a = box(5, 1, 4, 'FORNECEDOR', [['Fornecedor', o.supplier], ['Meio', o.media], ['Suportes', [...new Set(lines.map((l) => l.platform))].join(', ')]]);
  const b = box(5, 6, 9, 'ANUNCIANTE', [['Cliente', client.legalName || client.name], ['NIF', client.nif ?? '—'], ['Marca', campaign.brand || '—']]);
  const c = box(5, 10, 13, 'CAMPANHA', [['Campanha', `${campaign.number} · ${campaign.name}`], ['Período', `${fmtDate(start)} – ${fmtDate(end)}`], ['PO do cliente', po ? `${po.clientPoNumber ?? 'por receber'} (${po.ref})` : '—']]);
  let r = Math.max(a, b, c) + 2;
  // lines
  heads.forEach((h, i) => { const cell = ws.getCell(r, i + 1); cell.value = h; cell.font = { name: FONT, bold: true, size: 9.5, color: { argb: C.ink } }; cell.fill = fill(tint(col)); cell.border = { bottom: { style: 'medium', color: { argb: col } } }; cell.alignment = { wrapText: true, vertical: 'middle', horizontal: i < 3 ? 'left' : i < 7 ? 'center' : 'right' }; });
  ws.getRow(r).height = 28;
  const first = r + 1;
  for (const l of lines) {
    r++;
    const u = boughtUnits(l);
    const vals: [ExcelJS.CellValue, string?][] = [[l.platform], [l.format], [l.placement || (l.media === 'Digital' ? `${l.objective}${l.segments?.length ? ' · ' + l.segments.join(', ') : ''}` : '')], [toDate(l.start), 'dd/mm/yyyy'], [toDate(l.end), 'dd/mm/yyyy'], [l.duration ? `${l.duration}"` : ''], [l.buyType], [u.q, u.qFmt], [u.unit], [u.price, EUR2], [l.values.gross ?? 0, EUR], [{ formula: `IFERROR(1-M${r}/K${r},0)` } as ExcelJS.CellFormulaValue, '0.0%'], [l.values.net ?? 0, EUR]];
    vals.forEach(([v, f], i) => { const cell = ws.getCell(r, i + 1); cell.value = v; if (f) cell.numFmt = f; cell.font = { name: FONT, size: 10, bold: i === 0 || i === 12 }; cell.border = { bottom: thin }; cell.alignment = { vertical: 'top', wrapText: i < 3, horizontal: i >= 3 && i < 7 ? 'center' : undefined }; });
  }
  r++;
  ws.mergeCells(r, 1, r, 10); ws.getCell(r, 1).value = 'Total da ordem (sem IVA)';
  ws.getCell(r, 11).value = { formula: `SUM(K${first}:K${r - 1})` } as ExcelJS.CellFormulaValue; ws.getCell(r, 12).value = { formula: `IFERROR(1-M${r}/K${r},0)` } as ExcelJS.CellFormulaValue; ws.getCell(r, 13).value = { formula: `SUM(M${first}:M${r - 1})` } as ExcelJS.CellFormulaValue;
  [11, 13].forEach((k) => (ws.getCell(r, k).numFmt = EUR)); ws.getCell(r, 12).numFmt = '0.0%';
  for (let k = 1; k <= span; k++) { const cell = ws.getCell(r, k); cell.font = { name: FONT, size: 10.5, bold: true }; cell.fill = fill(C.total); cell.border = { top: { style: 'medium', color: { argb: C.ink } } }; }
  void gross;
  // conditions
  r += 2;
  const conditions = [
    `Faturação: à ${agency}, com a referência ${o.ref}${po?.clientPoNumber ? ` e a PO do cliente ${po.clientPoNumber}` : ''}${x.costCenter ? ` (centro de custo ${x.costCenter})` : ''}. Faturas sem a referência da OP não são aceites.`,
    'Valores sem IVA, já com os descontos negociados. Bónus e posições preferenciais conforme acordo em vigor.',
    o.media === 'Digital' ? 'Entrega: relatório de entrega por formato no fim da campanha (impressões, cliques, visualizações) e tags de terceiros quando aplicável.' : 'Entrega: certificado de emissão/publicação com datas, horários e posições, a enviar com a fatura.',
    'Materiais: enviados pela agência ou agência criativa dentro do prazo técnico do fornecedor. Alterações ou cancelamentos são comunicados por escrito.',
    'Confirmação: pedimos a devolução desta ordem assinada ou a confirmação por email no prazo de 2 dias úteis.',
  ];
  ws.mergeCells(r, 1, r, span); ws.getCell(r, 1).value = 'CONDIÇÕES'; ws.getCell(r, 1).font = { name: FONT, size: 9.5, bold: true, color: { argb: col } };
  for (const t of conditions) { r++; ws.mergeCells(r, 1, r, span); const cell = ws.getCell(r, 1); cell.value = `•  ${t}`; cell.font = { name: FONT, size: 9.5, color: { argb: C.ink } }; cell.alignment = { wrapText: true, vertical: 'top' }; ws.getRow(r).height = 26; }
  // signatures
  r += 3;
  ws.mergeCells(r, 1, r, 5); ws.mergeCells(r, 9, r, span);
  ws.getCell(r, 1).value = `Pela agência · ${agency}`; ws.getCell(r, 9).value = `Pelo fornecedor · ${o.supplier}`;
  for (const k of [1, 9]) { ws.getCell(r, k).font = { name: FONT, size: 9.5, color: { argb: C.inkSoft } }; }
  for (let k = 1; k <= span; k++) if (k <= 5 || k >= 9) ws.getCell(r, k).border = { top: { style: 'thin', color: { argb: C.ink } } };
  ws.getRow(r - 1).height = 30;
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } };
  ws.headerFooter = { oddFooter: `&L${o.ref}${o.version > 1 ? ' v' + o.version : ''}&RPágina &P de &N` };

  // TV / Radio: the break-by-break schedule the station needs to book the spots
  const br = breakRows(lines);
  if (br.rows.length) {
    const ms = wb.addWorksheet('Mapa de spots', { views: [{ state: 'frozen', ySplit: 6, xSplit: 5, showGridLines: false }], properties: { tabColor: { argb: col } } });
    const fixed = 8;
    ms.columns = [{ width: 14 }, { width: 10 }, { width: 8 }, { width: 26 }, { width: 22 }, { width: 8 }, { width: 8 }, { width: 13 }, ...br.days.map(() => ({ width: 4.4 }))];
    title(ms, campaign, `Mapa de spots · ${o.supplier} · ${o.ref}`, fixed + br.days.length, 'ORDEM DE PUBLICIDADE');
    const hs = ['Canal / estação', 'Break', 'Hora', 'Programa', 'Spot', 'Duração', 'Spots', 'Valor líquido'];
    hs.forEach((h, i) => { const cell = ms.getCell(6, i + 1); cell.value = h; cell.font = { name: FONT, bold: true, size: 9.5 }; cell.fill = fill(C.band); cell.border = { bottom: { style: 'medium', color: { argb: C.ink } } }; cell.alignment = { wrapText: true, vertical: 'middle' }; });
    br.days.forEach((d, i) => {
      const dt = toDate(d);
      const m = ms.getCell(5, fixed + 1 + i); m.value = dt; m.numFmt = 'mmm'; m.font = { name: FONT, size: 8, color: { argb: C.inkSoft } };
      const cell = ms.getCell(6, fixed + 1 + i); cell.value = dt; cell.numFmt = 'dd'; cell.font = { name: FONT, bold: true, size: 9 }; cell.fill = fill(C.band); cell.alignment = { horizontal: 'center' }; cell.border = { bottom: { style: 'medium', color: { argb: C.ink } } };
    });
    let rr = 6;
    for (const row of br.rows) {
      rr++;
      [row.station, row.b.code, row.b.time, row.b.programme, row.copy, `${row.duration}"`, row.spots, row.net].forEach((v, i) => { const cell = ms.getCell(rr, i + 1); cell.value = v as ExcelJS.CellValue; cell.font = { name: FONT, size: 9.5, bold: i === 0 }; cell.border = { bottom: thin }; if (i === 7) cell.numFmt = EUR; });
      br.days.forEach((d, i) => { const n = row.perDay[d]; const cell = ms.getCell(rr, fixed + 1 + i); cell.value = n || null; cell.alignment = { horizontal: 'center' }; cell.border = { bottom: thin, left: thin }; if (n) { cell.fill = fill(tint(col)); cell.font = { name: FONT, size: 9.5, bold: true }; } });
    }
    rr++;
    ms.mergeCells(rr, 1, rr, 6); ms.getCell(rr, 1).value = 'Total';
    ms.getCell(rr, 7).value = { formula: `SUM(G7:G${rr - 1})` } as ExcelJS.CellFormulaValue; ms.getCell(rr, 8).value = { formula: `SUM(H7:H${rr - 1})` } as ExcelJS.CellFormulaValue; ms.getCell(rr, 8).numFmt = EUR;
    br.days.forEach((_, i) => { const L = colLetter(fixed + 1 + i); ms.getCell(rr, fixed + 1 + i).value = { formula: `IF(SUM(${L}7:${L}${rr - 1})=0,"",SUM(${L}7:${L}${rr - 1}))` } as ExcelJS.CellFormulaValue; ms.getCell(rr, fixed + 1 + i).alignment = { horizontal: 'center' }; });
    for (let k = 1; k <= fixed + br.days.length; k++) { const cell = ms.getCell(rr, k); cell.font = { name: FONT, size: 10, bold: true }; cell.fill = fill(C.total); }
    ms.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
  }
  finish();
  wb.eachSheet((s) => { s.views = (s.views?.length ? s.views : [{}]).map((v) => ({ ...v, zoomScale: ZOOM, zoomScaleNormal: ZOOM })) as ExcelJS.WorksheetView[]; });
  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}

// =====================================================================================
// Value: every agreement with TV channels and radio stations, of every client
// =====================================================================================

export async function negotiationsWorkbookBytes(rows: { n: Negotiation; u: NegotiationUsage; client: string; next?: { minGross: number; extraDiscount: number } }[], agency: string, year: string) {
  const wb = new ExcelJS.Workbook();
  wb.creator = agency; wb.created = new Date();
  const commit = rows.reduce((a, r) => a + r.n.commitment, 0), net = rows.reduce((a, r) => a + r.u.net, 0);
  const finish = addCover(wb, {
    kicker: 'Value', title: 'Negociações e compromissos', subtitle: `${year === 'Todos' ? 'Todos os anos' : year} · ${new Set(rows.map((r) => r.client)).size} clientes`, media: [...new Set(rows.map((r) => r.n.media))], agency,
    facts: [['Acordos', String(rows.length)], ['Fechados', String(rows.filter((r) => r.n.status === 'Fechado').length)], ['Compromissos', eurTxt(commit)], ['Investido (líquido)', eurTxt(net)], ['Consumo', commit ? `${Math.round((net / commit) * 100)}%` : '—'], ['Por cumprir', eurTxt(rows.reduce((a, r) => a + Math.max(0, r.n.commitment - r.u.net), 0))]],
    note: 'Investido = inserções planeadas no canal/estação para o cliente e ano do acordo. Consumo = investido líquido ÷ compromisso.',
  });
  const ws = wb.addWorksheet('Acordos', { views: [{ state: 'frozen', ySplit: 5, xSplit: 2, showGridLines: false }], properties: { tabColor: { argb: C.accent } } });
  const heads = ['Canal / estação', 'Cliente', 'Meio', 'Grupo', 'Ano', 'Estado', 'Target', 'Desconto base', 'Desconto efetivo', 'Bónus GRP', 'CPP garantido', 'Sobretaxa posição', 'Share mínimo', 'Compromisso', 'Investido bruto', 'Investido líquido', 'Consumo', 'Por cumprir', 'Share no meio', 'Próximo escalão', 'Descontos por daypart', 'Notas'];
  ws.columns = [18, 22, 8, 18, 7, 15, 10, 11, 11, 10, 12, 11, 11, 14, 14, 14, 10, 14, 10, 30, 40, 40].map((width) => ({ width }));
  title(ws, { name: 'Negociações e compromissos', number: 0, client: agency, brand: '', start: '', end: '' } as unknown as Campaign, `Todos os acordos · ${year}`, heads.length, 'VALUE');
  heads.forEach((h, i) => { const c = ws.getCell(5, i + 1); c.value = h; c.font = { name: FONT, bold: true, size: 9.5 }; c.fill = fill(C.band); c.border = { bottom: { style: 'medium', color: { argb: C.ink } } }; c.alignment = { wrapText: true, vertical: 'middle' }; });
  ws.getRow(5).height = 30;
  rows.forEach(({ n, u, client, next }, k) => {
    const r = 6 + k;
    const dp = Object.entries(n.discountMatrix?.[n.station] ?? {}).map(([d, v]) => `${d} ${v}%`).join(' · ');
    const vals: [ExcelJS.CellValue, string?][] = [[n.station], [client], [n.media], [n.supplier], [n.year], [n.status], [n.target], [n.baseDiscount / 100, '0.0%'], [u.effectiveDiscount / 100, '0.0%'], [n.bonusPct / 100, '0.0%'], [n.cppGuaranteed ?? null, EUR2], [n.positionSurchargePct / 100, '0.0%'], [n.minSharePct ? n.minSharePct / 100 : null, '0.0%'],
      [n.commitment, EUR], [u.gross, EUR], [u.net, EUR], [{ formula: `IFERROR(P${r}/N${r},"")` } as ExcelJS.CellFormulaValue, '0%'], [{ formula: `MAX(0,N${r}-P${r})` } as ExcelJS.CellFormulaValue, EUR], [u.share, '0.0%'],
      [next ? `faltam ${eurTxt(next.minGross - u.gross)} bruto para +${next.extraDiscount}%` : n.tiers.length ? 'escalão máximo' : ''], [dp], [n.notes]];
    vals.forEach(([v, f], i) => { const c = ws.getCell(r, i + 1); c.value = v; if (f) c.numFmt = f; c.font = { name: FONT, size: 10, bold: i === 0, color: { argb: i === 2 ? MEDIA_TAB[n.media] ?? C.ink : C.ink } }; c.border = { bottom: thin }; c.alignment = { vertical: 'top', wrapText: i >= 19 }; });
  });
  const last = 5 + rows.length, t = last + 1;
  ws.getCell(t, 1).value = 'Total';
  for (const [col, f] of [['N', EUR], ['O', EUR], ['P', EUR], ['R', EUR]] as const) { const c = ws.getCell(`${col}${t}`); c.value = { formula: `SUM(${col}6:${col}${last})` } as ExcelJS.CellFormulaValue; c.numFmt = f; }
  ws.getCell(`Q${t}`).value = { formula: `IFERROR(P${t}/N${t},"")` } as ExcelJS.CellFormulaValue; ws.getCell(`Q${t}`).numFmt = '0%';
  for (let i = 1; i <= heads.length; i++) { const c = ws.getCell(t, i); c.font = { name: FONT, size: 10, bold: true }; c.fill = fill(C.total); }
  ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: Math.max(6, last), column: heads.length } };
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
  finish();
  wb.eachSheet((s) => { s.views = (s.views?.length ? s.views : [{}]).map((v) => ({ ...v, zoomScale: ZOOM, zoomScaleNormal: ZOOM })) as ExcelJS.WorksheetView[]; });
  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}
