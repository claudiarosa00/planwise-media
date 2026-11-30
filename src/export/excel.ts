import { mediaFlow } from '../domain/media';
import ExcelJS from 'exceljs';
import type { Campaign, PlanLine, Settings } from '../domain/types';
import { aggregate, relevantMetrics, UNIT_COST_FIELD } from '../engine/calc';
import { campaignMix } from '../domain/mix';
import { buildNamingTree, finalName, LEVEL_LABELS } from '../engine/naming';
import { breaksFor, breakTotals, durationIndex, ratingOf, TARGETS } from '../domain/audiences';
import { profileOf } from '../domain/media';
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
  subtotal: 'FFEDEFF5', total: 'FF1F2A44', banner: 'FF141B2D', bannerSoft: 'FFB9C3DE',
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

type Col = { key: string; header: string; group: 'Estratégia' | 'Investimento' | 'Métricas'; width: number; fmt?: string };

const COLS: Col[] = [
  { key: 'n', header: '#', group: 'Estratégia', width: 5 },
  { key: 'media', header: 'Meio', group: 'Estratégia', width: 11 },
  { key: 'channel', header: 'Canal', group: 'Estratégia', width: 14 },
  { key: 'supplier', header: 'Fornecedor', group: 'Estratégia', width: 14 },
  { key: 'platform', header: 'Plataforma / Publisher', group: 'Estratégia', width: 22 },
  { key: 'format', header: 'Formato', group: 'Estratégia', width: 22 },
  { key: 'funnel', header: 'Funil', group: 'Estratégia', width: 14 },
  { key: 'objective', header: 'Objetivo', group: 'Estratégia', width: 18 },
  { key: 'campaignType', header: 'Tipo', group: 'Estratégia', width: 12 },
  { key: 'buyType', header: 'Compra', group: 'Estratégia', width: 9 },
  { key: 'theme', header: 'Tema', group: 'Estratégia', width: 13 },
  { key: 'segments', header: 'Segmentações', group: 'Estratégia', width: 30 },
  { key: 'placement', header: 'Programa / posição / local', group: 'Estratégia', width: 22 },
  { key: 'duration', header: 'Duração (s)', group: 'Estratégia', width: 9, fmt: INT },
  { key: 'start', header: 'Início', group: 'Estratégia', width: 11, fmt: 'dd/mm/yyyy' },
  { key: 'end', header: 'Fim', group: 'Estratégia', width: 11, fmt: 'dd/mm/yyyy' },
  { key: 'gross', header: 'Bruto', group: 'Investimento', width: 12, fmt: EUR },
  { key: 'discountPct', header: 'Desc.', group: 'Investimento', width: 8, fmt: PCT },
  { key: 'net', header: 'Líquido', group: 'Investimento', width: 12, fmt: EUR },
  { key: 'techCost', header: 'Tecnologia', group: 'Investimento', width: 11, fmt: EUR },
  { key: 'otherCost', header: 'Outros', group: 'Investimento', width: 10, fmt: EUR },
  { key: 'total', header: 'Total', group: 'Investimento', width: 13, fmt: EUR },
  { key: 'unit', header: 'Custo unit.', group: 'Investimento', width: 11, fmt: EUR4 },
  { key: 'impressions', header: 'Impressões', group: 'Métricas', width: 13, fmt: INT },
  { key: 'reach', header: 'Reach', group: 'Métricas', width: 12, fmt: INT },
  { key: 'frequency', header: 'Freq.', group: 'Métricas', width: 7, fmt: DEC },
  { key: 'clicks', header: 'Cliques', group: 'Métricas', width: 11, fmt: INT },
  { key: 'views', header: 'Views', group: 'Métricas', width: 11, fmt: INT },
  { key: 'leads', header: 'Leads', group: 'Métricas', width: 9, fmt: INT },
  { key: 'conversions', header: 'Conversões', group: 'Métricas', width: 11, fmt: INT },
  { key: 'ctr', header: 'CTR', group: 'Métricas', width: 8, fmt: PCT },
  { key: 'vtr', header: 'VTR', group: 'Métricas', width: 8, fmt: PCT },
  { key: 'cvr', header: 'CVR', group: 'Métricas', width: 8, fmt: PCT },
  { key: 'cpm', header: 'CPM', group: 'Métricas', width: 9, fmt: EUR2 },
  { key: 'cpc', header: 'CPC', group: 'Métricas', width: 9, fmt: EUR2 },
  { key: 'cpv', header: 'CPV', group: 'Métricas', width: 9, fmt: EUR4 },
  { key: 'cpl', header: 'CPL', group: 'Métricas', width: 9, fmt: EUR2 },
  { key: 'cpa', header: 'CPA', group: 'Métricas', width: 9, fmt: EUR2 },
  { key: 'insertions', header: 'Inserções / spots / faces', group: 'Métricas', width: 11, fmt: INT },
  { key: 'unitPrice', header: 'Preço unit.', group: 'Métricas', width: 11, fmt: EUR2 },
  { key: 'grp', header: 'GRP', group: 'Métricas', width: 8, fmt: DEC },
  { key: 'cpp', header: 'CPP', group: 'Métricas', width: 9, fmt: EUR2 },
  { key: 'reachPct', header: 'Reach %', group: 'Métricas', width: 9, fmt: PCT },
  { key: 'notes', header: 'Observações', group: 'Estratégia', width: 36 },
];
const colIdx = (k: string) => COLS.findIndex((c) => c.key === k) + 1;
const L = (k: string) => colLetter(colIdx(k));
function colLetter(n: number) {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

const VOLUME_KEYS = ['impressions', 'reach', 'clicks', 'views', 'leads', 'conversions'] as const;

export interface ExportOptions {
  /** Media to include; empty or undefined = whole plan. */
  media?: string[];
}

export async function buildWorkbook(campaign: Campaign, allLines: PlanLine[], settings: Settings, opts: ExportOptions = {}) {
  const lines = opts.media?.length ? allLines.filter((l) => opts.media!.includes(l.media)) : allLines;
  const wb = new ExcelJS.Workbook();
  wb.creator = settings.agency;
  wb.created = new Date();
  wb.calcProperties = { fullCalcOnLoad: true };

  // Created first so it is the first tab; filled once the consolidated sheet's row ranges are known.
  const summary = wb.addWorksheet('Resumo Executivo', { views: [{ showGridLines: false }], properties: { tabColor: { argb: C.strat } } });
  const detail = buildDetail(wb, campaign, lines);
  buildSummary(summary, campaign, lines, detail);
  // one detailed sheet per medium, each with that medium's own metrics
  const tree = buildNamingTree(campaign, lines, settings);
  const nodeById = new Map(tree.nodes.map((n) => [n.id, n]));
  const offlineName = (l: PlanLine) => { const n = nodeById.get(`o:${l.id}`); return n ? finalName(n) : ''; };
  for (const m of MEDIA_ORDER) {
    const ls = lines.filter((l) => l.media === m);
    if (ls.length) buildMediaSheet(wb, campaign, m, ls, m === 'Digital' ? undefined : offlineName);
  }
  buildFlowchart(wb, campaign, lines);
  if (lines.length) buildNamings(wb, campaign, lines, settings);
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
const MEDIA_TAB: Record<string, string> = { Digital: 'FF2C4BC7', TV: 'FFB54708', Rádio: 'FF7A5AF8', Imprensa: 'FF0E7C66', Exterior: 'FF0E6E9E', Cinema: 'FFB42318' };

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

function buildMediaSheet(wb: ExcelJS.Workbook, campaign: Campaign, media: string, lines: PlanLine[], nameOf?: (l: PlanLine) => string) {
  const cols = mediaColumns(media);
  if (nameOf) cols.splice(1, 0, { h: 'Naming', w: 44, v: nameOf });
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
  band.font = { name: FONT, bold: true, size: 9, color: { argb: C.white } };
  band.alignment = { vertical: 'middle', indent: 1 };
  for (let i = 1; i <= cols.length; i++) ws.getCell(4, i).fill = fill(color);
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
    cell.font = { name: FONT, bold: true, size: 10, color: { argb: C.white } };
    cell.fill = fill(C.total);
  });
  ws.getRow(tr).height = 20;
  ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: last, column: cols.length } };
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };

  // TV / Radio: spot-by-spot detail from the break plans
  if (media === 'TV' || media === 'Rádio') {
    let r = tr + 3;
    const heads = ['Data', 'Dia', media === 'TV' ? 'Canal' : 'Estação', 'Hora', 'Break · programa', 'Daypart', 'Spot', 'Duração (s)', 'Spots', 'Rating %', 'GRP', 'Preço tabela', 'Bruto', 'Desc.', 'Líquido'];
    ws.mergeCells(r, 1, r, heads.length);
    const h = ws.getCell(r, 1);
    h.value = 'DETALHE DE SPOTS POR BREAK';
    h.font = { name: FONT, bold: true, size: 9, color: { argb: C.white } };
    for (let i = 1; i <= heads.length; i++) ws.getCell(r, i).fill = fill(color);
    r++;
    heads.forEach((t, i) => {
      const c = ws.getCell(r, i + 1);
      c.value = t; c.font = { name: FONT, bold: true, size: 10 }; c.fill = fill(C.band);
      c.border = { bottom: { style: 'medium', color: { argb: C.ink } } };
    });
    const hr = r;
    r++;
    const d0 = r;
    const dayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    for (const l of lines) {
      if (!l.breakPlan) continue;
      const cat = new Map(breaksFor(l.platform, l.media).map((b) => [b.id, b]));
      const di = durationIndex(l.duration ?? 30);
      const tgt = TARGETS.find((x) => x.id === l.breakPlan!.target)?.label ?? '';
      const entries = Object.entries(l.breakPlan.spots).filter(([, n]) => n > 0)
        .map(([k, n]) => { const [id, date, copyId] = k.split('|'); return { b: cat.get(id), date, n, copy: l.breakPlan!.copies?.find((c) => c.id === copyId) }; })
        .filter((e) => e.b).sort((a, b) => a.date.localeCompare(b.date) || a.b!.time.localeCompare(b.b!.time));
      for (const e of entries) {
        const rating = ratingOf(e.b!, l.breakPlan.target, e.date);
        const vals: ExcelJS.CellValue[] = [toDate(e.date), dayNames[new Date(e.date + 'T00:00:00').getDay()], l.platform, e.b!.time, `${e.b!.code} ${e.b!.programme}`, e.b!.daypart, e.copy?.name ?? tgt, e.copy?.duration ?? l.duration ?? 30, e.n, rating / 100,
          { formula: `I${r}*J${r}*100` } as ExcelJS.CellFormulaValue, Math.round(e.b!.price30 * (e.copy ? durationIndex(e.copy.duration) : di)), { formula: `I${r}*L${r}` } as ExcelJS.CellFormulaValue,
          (l.values.discountPct ?? 0) / 100, { formula: `M${r}*(1-N${r})` } as ExcelJS.CellFormulaValue];
        const fmts = ['dd/mm/yyyy', '', '', '', '', '', '', INT, INT, PCT, DEC, EUR, EUR, PCT, EUR];
        vals.forEach((v, i) => { const c = ws.getCell(r, i + 1); c.value = v; if (fmts[i]) c.numFmt = fmts[i]; c.font = { name: FONT, size: 9, color: { argb: C.ink } }; c.border = { bottom: thin }; });
        r++;
      }
    }
    if (r > d0) {
      const tot = ['TOTAL SPOTS', '', '', '', '', '', '', '', `SUBTOTAL(9,I${d0}:I${r - 1})`, '', `SUBTOTAL(9,K${d0}:K${r - 1})`, '', `SUBTOTAL(9,M${d0}:M${r - 1})`, '', `SUBTOTAL(9,O${d0}:O${r - 1})`];
      const fmts = ['', '', '', '', '', '', '', '', INT, '', DEC, '', EUR, '', EUR];
      tot.forEach((v, i) => {
        const c = ws.getCell(r, i + 1);
        c.value = v && v.startsWith('SUBTOTAL') ? ({ formula: v } as ExcelJS.CellFormulaValue) : v || null;
        if (fmts[i]) c.numFmt = fmts[i];
        c.font = { name: FONT, bold: true, size: 10, color: { argb: C.white } }; c.fill = fill(C.total);
      });
      void hr;
    } else {
      ws.getCell(r, 1).value = 'Sem plano de breaks nas inserções deste meio.';
      ws.getCell(r, 1).font = { name: FONT, size: 9, italic: true, color: { argb: C.inkSoft } };
    }
  }
}

/**
 * Sheet banner (rows 1–3): a navy band with the campaign name, a second band with the
 * plan identification, and a thin accent stripe. Spans every used column.
 */
function title(ws: ExcelJS.Worksheet, campaign: Campaign, subtitle: string, span: number) {
  const width = Math.max(span, ws.columns?.length ?? span);
  for (let c = 1; c <= width; c++) {
    ws.getCell(1, c).fill = fill(C.banner);
    ws.getCell(2, c).fill = fill(C.banner);
    ws.getCell(3, c).fill = fill(C.accent);
  }
  ws.mergeCells(1, 1, 1, Math.min(width, Math.max(span, 8)));
  const t = ws.getCell(1, 1);
  t.value = { richText: [
    { text: 'PLANO DE MEIOS   ', font: { name: FONT, size: 10, bold: true, color: { argb: C.bannerSoft } } },
    { text: campaign.name, font: { name: FONT, size: 18, bold: true, color: { argb: C.white } } },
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

const fmtDate = (iso: string) => iso.split('-').reverse().join('/');
const toDate = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };

interface DetailInfo { firstRow: number; lastRow: number; sheet: string }

function buildDetail(wb: ExcelJS.Workbook, campaign: Campaign, lines: PlanLine[]): DetailInfo {
  const ws = wb.addWorksheet('Plano Consolidado', { views: [{ state: 'frozen', xSplit: 6, ySplit: 5, showGridLines: false }], properties: { tabColor: { argb: C.accent } } });
  ws.columns = COLS.map((c) => ({ key: c.key, width: c.width }));
  title(ws, campaign, 'Plano consolidado (todos os meios)', 14);

  // Group header band (row 4)
  const groups: { name: Col['group']; color: string }[] = [
    { name: 'Estratégia', color: C.strat }, { name: 'Investimento', color: C.costs }, { name: 'Métricas', color: C.metrics },
  ];
  let start = 1;
  const groupRanges: [number, number, string, string][] = [];
  for (let i = 1; i <= COLS.length; i++) {
    const g = COLS[i - 1].group;
    const next = COLS[i]?.group;
    if (next !== g) { groupRanges.push([start, i, g, groups.find((x) => x.name === g)!.color]); start = i + 1; }
  }
  for (const [a, b, name, color] of groupRanges) {
    if (b > a) ws.mergeCells(4, a, 4, b);
    const cell = ws.getCell(4, a);
    cell.value = name === 'Estratégia' && a > 1 ? '' : name.toUpperCase();
    for (let i = a; i <= b; i++) ws.getCell(4, i).fill = fill(color);
    cell.font = { name: FONT, bold: true, size: 9, color: { argb: C.white } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  }
  ws.getRow(4).height = 18;

  const hr = ws.getRow(5);
  COLS.forEach((c, i) => {
    const cell = hr.getCell(i + 1);
    cell.value = c.header;
    cell.font = { name: FONT, bold: true, size: 10, color: { argb: C.ink } };
    cell.fill = fill(C.band);
    cell.border = { bottom: { style: 'medium', color: { argb: C.ink } } };
    cell.alignment = { vertical: 'middle', horizontal: c.fmt && c.key !== 'start' && c.key !== 'end' ? 'right' : 'left', wrapText: true };
  });
  hr.height = 30;

  // Sort by media, then channel, to allow subtotals per media
  const sorted = [...lines].sort((a, b) => a.media.localeCompare(b.media) || a.channel.localeCompare(b.channel));
  let r = 6;
  const firstRow = r;
  const subtotalRows: number[] = [];
  const mediaList = [...new Set(sorted.map((l) => l.media))];
  let n = 1;
  for (const media of mediaList) {
    const group = sorted.filter((l) => l.media === media);
    const gStart = r;
    for (const l of group) {
      writeLine(ws, r, l, n++);
      r++;
    }
    const gEnd = r - 1;
    writeTotalRow(ws, r, `Subtotal ${media}`, gStart, gEnd, false);
    subtotalRows.push(r);
    r++;
  }
  const lastRow = r - 1;
  writeTotalRow(ws, r, 'TOTAL DO PLANO', firstRow, lastRow, true);

  ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: lastRow, column: COLS.length } };
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };

  // Legend
  const lg = r + 2;
  ws.getCell(lg, 2).value = 'Legenda';
  ws.getCell(lg, 2).font = { name: FONT, bold: true, size: 10 };
  ws.getCell(lg + 1, 2).value = 'Valores a preto: introduzidos pelo planeador. Valores a cinza itálico: calculados por fórmula.';
  ws.getCell(lg + 2, 2).value = 'Os subtotais usam SUBTOTAL(9,…) e respeitam os filtros aplicados.';
  [lg + 1, lg + 2].forEach((x) => (ws.getCell(x, 2).font = { name: FONT, size: 9, color: { argb: C.inkSoft } }));

  return { firstRow, lastRow, sheet: 'Plano Consolidado' };
}

function writeLine(ws: ExcelJS.Worksheet, r: number, l: PlanLine, n: number) {
  const row = ws.getRow(r);
  const rel = relevantMetrics(l);
  const v = l.values;
  const isManual = (k: string) => (l.manual as string[]).includes(k);
  const set = (k: string, val: ExcelJS.CellValue) => { row.getCell(colIdx(k)).value = val; };
  const ref = (k: string) => `${L(k)}${r}`;
  const f = (k: string, formula: string, result: number | undefined) => set(k, { formula, result: result ?? 0 } as ExcelJS.CellFormulaValue);
  const iferr = (expr: string) => `IFERROR(${expr},"")`;

  set('n', n); set('media', l.media); set('channel', l.channel); set('supplier', l.supplier); set('platform', l.platform);
  set('format', l.format); set('funnel', l.funnel); set('objective', l.objective); set('campaignType', l.campaignType);
  set('buyType', l.buyType); set('theme', l.theme); set('segments', l.segments.join(', '));
  set('start', toDate(l.start)); set('end', toDate(l.end)); set('notes', l.notes);
  set('placement', l.placement ?? ''); if (l.duration) set('duration', l.duration);
  if (rel.has('insertions')) set('insertions', Math.round((v.insertions ?? 0) * 10) / 10);
  if (rel.has('unitPrice')) f('unitPrice', iferr(`${ref('net')}/${ref('insertions')}`), v.unitPrice);
  if (rel.has('grp')) set('grp', v.grp ?? null);
  if (rel.has('cpp')) f('cpp', iferr(`${ref('net')}/${ref('grp')}`), v.cpp);
  if (rel.has('reachPct')) set('reachPct', v.reachPct !== undefined ? v.reachPct / 100 : null);

  // Costs: gross & discount are inputs; net / total are formulas
  set('gross', v.gross ?? 0);
  set('discountPct', (v.discountPct ?? 0) / 100);
  f('net', `${ref('gross')}*(1-${ref('discountPct')})`, v.net);
  set('techCost', v.techCost ?? 0); set('otherCost', v.otherCost ?? 0);
  f('total', `${ref('net')}+${ref('techCost')}+${ref('otherCost')}`, v.total);

  // Volumes are written as values (they come from the solver and may be inputs);
  // ratios and unit costs are live formulas over those volumes.
  for (const k of VOLUME_KEYS) if (rel.has(k)) set(k, Math.round(v[k] ?? 0));
  if (rel.has('frequency')) {
    if (isManual('frequency') || !rel.has('reach')) set('frequency', v.frequency ?? null);
    else f('frequency', iferr(`${ref('impressions')}/${ref('reach')}`), v.frequency);
  }
  const ratio = (k: string, num: string, den: string, mult = '') => {
    if (!rel.has(k as never)) return;
    f(k, iferr(`${ref(num)}/${ref(den)}${mult}`), k === 'ctr' || k === 'vtr' || k === 'cvr' ? (v[k as 'ctr'] ?? 0) / 100 : (v[k as 'cpm'] as number));
  };
  ratio('ctr', 'clicks', 'impressions');
  ratio('vtr', 'views', 'impressions');
  if (l.buyType === 'CPL') ratio('cvr', 'leads', 'clicks'); else ratio('cvr', 'conversions', 'clicks');
  ratio('cpm', 'net', 'impressions', '*1000');
  ratio('cpc', 'net', 'clicks');
  ratio('cpv', 'net', 'views');
  ratio('cpl', 'net', 'leads');
  ratio('cpa', 'net', 'conversions');
  const unitKey = UNIT_COST_FIELD[l.buyType];
  f('unit', unitKey === 'net' ? ref('net') : ref(unitKey), unitKey === 'net' ? v.net : v[unitKey]);

  COLS.forEach((c, i) => {
    const cell = row.getCell(i + 1);
    if (c.fmt) cell.numFmt = c.fmt;
    cell.border = { bottom: thin };
    const formulaCell = typeof cell.value === 'object' && cell.value !== null && 'formula' in (cell.value as object);
    const auto = formulaCell || (c.group === 'Métricas' && !isManual(c.key));
    cell.font = { name: FONT, size: 10, color: { argb: auto ? C.auto : C.ink }, italic: auto && c.group !== 'Estratégia' };
    cell.alignment = { vertical: 'middle', wrapText: c.key === 'segments' || c.key === 'notes' };
  });
  if (n % 2 === 0) COLS.forEach((_, i) => (row.getCell(i + 1).fill = fill('FFFAFBFD')));
}

function writeTotalRow(ws: ExcelJS.Worksheet, r: number, label: string, a: number, b: number, grand: boolean) {
  const row = ws.getRow(r);
  row.getCell(2).value = label;
  const sum = (k: string) => ({ formula: `SUBTOTAL(9,${L(k)}${a}:${L(k)}${b})` } as ExcelJS.CellFormulaValue);
  const R = (k: string) => `${L(k)}${r}`;
  const d = (num: string, den: string, mult = '') => ({ formula: `IFERROR(${R(num)}/${R(den)}${mult},"")` } as ExcelJS.CellFormulaValue);
  ['gross', 'net', 'techCost', 'otherCost', 'total', ...VOLUME_KEYS, 'insertions', 'grp'].forEach((k) => (row.getCell(colIdx(k)).value = sum(k)));
  row.getCell(colIdx('discountPct')).value = { formula: `IFERROR(1-${R('net')}/${R('gross')},"")` } as ExcelJS.CellFormulaValue;
  row.getCell(colIdx('ctr')).value = d('clicks', 'impressions');
  row.getCell(colIdx('vtr')).value = d('views', 'impressions');
  row.getCell(colIdx('cpm')).value = d('net', 'impressions', '*1000');
  row.getCell(colIdx('cpc')).value = d('net', 'clicks');
  row.getCell(colIdx('cpv')).value = d('net', 'views');
  row.getCell(colIdx('cpl')).value = d('net', 'leads');
  row.getCell(colIdx('cpa')).value = d('net', 'conversions');
  COLS.forEach((c, i) => {
    const cell = row.getCell(i + 1);
    if (c.fmt && c.key !== 'start' && c.key !== 'end') cell.numFmt = c.fmt;
    cell.font = { name: FONT, bold: true, size: grand ? 11 : 10, color: { argb: grand ? C.white : C.ink } };
    cell.fill = fill(grand ? C.total : C.subtotal);
    cell.border = grand ? { top: { style: 'medium', color: { argb: C.ink } } } : { top: thin, bottom: thin };
  });
  row.height = grand ? 22 : 18;
}

function buildSummary(ws: ExcelJS.Worksheet, campaign: Campaign, lines: PlanLine[], d: DetailInfo) {
  ws.columns = [{ width: 3 }, { width: 30 }, { width: 18 }, { width: 14 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 3 }, { width: 30 }, { width: 18 }, { width: 14 }];
  title(ws, campaign, 'Resumo executivo do plano', 11);
  const S = `'${d.sheet}'`;
  const rng = (k: string) => `${S}!$${L(k)}$${d.firstRow}:$${L(k)}$${d.lastRow}`;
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

  // KPIs (SUMIFS over detail, excluding subtotal rows via the "#" column being numeric)
  sectionHeader(ws, 4, 9, 'Indicadores-chave', 3);
  const sumAll = (k: string) => `SUMIFS(${rng(k)},${rng('n')},">0")`;
  const kpis: [string, string, string, number][] = [
    ['Investimento total', sumAll('total'), EUR, t.total],
    ['Investimento líquido (media)', sumAll('net'), EUR, t.net],
    ['Investimento bruto', sumAll('gross'), EUR, t.gross],
    ['% do budget aprovado', `IFERROR(J5/C12,"")`, PCT, campaign.budget ? t.total / campaign.budget : 0],
    ['Impressões', sumAll('impressions'), INT, t.impressions],
    ['Cliques', sumAll('clicks'), INT, t.clicks],
    ['Views', sumAll('views'), INT, t.views],
    ['Leads', sumAll('leads'), INT, t.leads],
    ['Conversões', sumAll('conversions'), INT, t.conversions],
    ['CPM médio', `IFERROR(J6/J9*1000,"")`, EUR2, t.cpm ?? 0],
    ['CTR médio', `IFERROR(J10/J9,"")`, PCT, (t.ctr ?? 0) / 100],
  ];
  kpis.forEach(([k, formula, numFmt, result], i) => {
    const r = 5 + i;
    ws.getCell(r, 9).value = k;
    ws.getCell(r, 9).font = { name: FONT, size: 10, color: { argb: C.inkSoft } };
    const c = ws.getCell(r, 10);
    c.value = { formula, result } as ExcelJS.CellFormulaValue;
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
      const crit = `${rng(key as string)},$B${r}`;
      const subset = lines.filter((l) => l[key] === val);
      const st = aggregate(subset);
      ws.getCell(r, 2).value = val;
      ws.getCell(r, 3).value = { formula: `SUMIFS(${rng('total')},${crit},${rng('n')},">0")`, result: st.total } as ExcelJS.CellFormulaValue;
      ws.getCell(r, 4).value = { formula: `IFERROR(C${r}/SUM($C$${first}:$C$${first + values.length - 1}),"")`, result: t.total ? st.total / t.total : 0 } as ExcelJS.CellFormulaValue;
      ws.getCell(r, 5).value = { formula: `SUMIFS(${rng('impressions')},${crit},${rng('n')},">0")`, result: st.impressions } as ExcelJS.CellFormulaValue;
      ws.getCell(r, 6).value = { formula: `SUMIFS(${rng('clicks')},${crit},${rng('n')},">0")`, result: st.clicks } as ExcelJS.CellFormulaValue;
      ws.getCell(r, 7).value = { formula: `IFERROR(SUMIFS(${rng('net')},${crit},${rng('n')},">0")/E${r}*1000,"")`, result: st.cpm ?? 0 } as ExcelJS.CellFormulaValue;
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
  const MEDIA_FILL: Record<string, string> = { Digital: C.accent, TV: 'FFE4572E', Rádio: 'FF0E7C66', Imprensa: 'FF7A5AF8', Exterior: 'FFF2A600', Cinema: 'FF1F2A44' };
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
      if (m.ranges.some((g) => toDate(g.start).getTime() <= we && toDate(g.end).getTime() >= ws0)) cell.fill = fill(MEDIA_FILL[m.media] ?? C.accent);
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
    c.value = h; c.font = { name: FONT, bold: true, size: 10, color: { argb: C.white } }; c.fill = fill(C.strat);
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
    oh.forEach((h, i) => { const c = ws.getCell(r, i + 1); c.value = h; c.font = { name: FONT, bold: true, size: 10, color: { argb: C.white } }; c.fill = fill('FFB54708'); });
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

