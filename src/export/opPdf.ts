import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { InsertionOrder } from '../domain/orders';
import type { Campaign, Client, PlanLine, PurchaseOrder } from '../domain/types';
import { breakRows } from '../domain/broadcastEval';
import { mediaColor } from '../domain/media';

/**
 * Ordem de publicidade em PDF, com o aspeto de uma fatura: cabeçalho com o número da OP, as
 * partes (fornecedor, anunciante, faturar a), as linhas compradas, os totais com IVA, as
 * condições e as assinaturas. Em TV e Rádio segue o mapa de spots por dia.
 */
interface Ctx { order: InsertionOrder; lines: PlanLine[]; client: Client; campaign: Campaign; agency: string; po?: PurchaseOrder; costCenter?: string; issuer?: string }

const VAT = 0.23;
const nf = (d: number) => new Intl.NumberFormat('pt-PT', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);
// jsPDF's standard fonts do not have the narrow no-break space used by pt-PT grouping
const clean = (s: string) => s.replace(/[  ]/g, ' ');
const eur = (n: number, d = 2) => clean(`${nf(d).format(n)} €`);
const num = (n: number, d = 0) => clean(nf(d).format(n));
const date = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
const hex = (h: string): [number, number, number] => { const m = h.replace('#', ''); return [parseInt(m.slice(0, 2), 16), parseInt(m.slice(2, 4), 16), parseInt(m.slice(4, 6), 16)]; };

function bought(l: PlanLine): { q: string; price: string } {
  const v = l.values;
  const per = (n?: number, k = 1) => (n ? ((v.gross ?? 0) / n) * k : undefined);
  const p = (x?: number, d = 2) => (x === undefined ? '—' : eur(x, d));
  switch (l.buyType) {
    case 'CPM': case 'vCPM': return { q: `${num(v.impressions ?? 0)} impr.`, price: `${p(per(v.impressions, 1000))} ${l.buyType}` };
    case 'CPC': return { q: `${num(v.clicks ?? 0)} cliques`, price: `${p(per(v.clicks), 3)} CPC` };
    case 'CPV': case 'CPCV': return { q: `${num(v.views ?? 0)} views`, price: `${p(per(v.views), 3)} ${l.buyType}` };
    case 'CPL': return { q: `${num(v.leads ?? 0)} leads`, price: `${p(per(v.leads))} CPL` };
    case 'CPA': return { q: `${num(v.conversions ?? 0)} conv.`, price: `${p(per(v.conversions))} CPA` };
    case 'CPP': return { q: `${num(v.grp ?? 0, 1)} GRP`, price: `${p(per(v.grp))} CPP` };
    case 'Flat Fee': return { q: '1', price: p(v.gross) };
    default: return { q: `${num(v.insertions ?? 0)} ${l.media === 'TV' || l.media === 'Rádio' || l.media === 'Cinema' ? 'spots' : 'ins.'}`, price: p(v.unitPrice ?? per(v.insertions)) };
  }
}

export function orderPdfBytes(x: Ctx): Uint8Array {
  const { order: o, lines, client, campaign, agency, po } = x;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, M = 16;
  const accent = hex(mediaColor(o.media).startsWith('#') ? mediaColor(o.media) : '#3d5ee0');
  const ink: [number, number, number] = [26, 32, 44], soft: [number, number, number] = [104, 113, 130], line: [number, number, number] = [222, 226, 233];
  const gross = lines.reduce((a, l) => a + (l.values.gross ?? 0), 0);
  const net = lines.reduce((a, l) => a + (l.values.net ?? 0), 0);
  const start = lines.map((l) => l.start).sort()[0] ?? campaign.start;
  const end = lines.map((l) => l.end).sort().slice(-1)[0] ?? campaign.end;

  // ---- header: agency on the left, document and number on the right (like an invoice)
  doc.setFillColor(...accent); doc.rect(0, 0, W, 4, 'F');
  doc.setTextColor(...ink); doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.text(agency, M, 20);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...accent); doc.text('ORDEM DE PUBLICIDADE', W - M, 15, { align: 'right' });
  doc.setFontSize(16); doc.setTextColor(...ink); doc.text(`${o.ref}${o.version > 1 ? `  v${o.version}` : ''}`, W - M, 22, { align: 'right' });
  const meta: [string, string][] = [['Data de emissão', date(o.issuedAt)], ['Campanha', `Nº ${campaign.number}`], ['PO do cliente', po?.clientPoNumber ?? (po ? 'por receber' : '—')]];
  doc.setFontSize(8.5);
  meta.forEach(([k, v], i) => { doc.setFont('helvetica', 'normal'); doc.setTextColor(...soft); doc.text(k, W - M - 38, 29 + i * 4.6, { align: 'right' }); doc.setFont('helvetica', 'bold'); doc.setTextColor(...ink); doc.text(v, W - M, 29 + i * 4.6, { align: 'right' }); });

  // ---- parties
  const boxY = 46, boxH = 34, gap = 5, bw = (W - 2 * M - 2 * gap) / 3;
  const box = (i: number, title: string, rows: string[]) => {
    const bx = M + i * (bw + gap);
    doc.setDrawColor(...line); doc.setFillColor(248, 249, 252); doc.roundedRect(bx, boxY, bw, boxH, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...accent); doc.text(title, bx + 4, boxY + 6);
    doc.setTextColor(...ink); doc.setFontSize(9);
    let y = boxY + 12;
    rows.filter(Boolean).forEach((r, k) => {
      doc.setFont('helvetica', k === 0 ? 'bold' : 'normal'); doc.setFontSize(k === 0 ? 9.5 : 8.3); doc.setTextColor(...(k === 0 ? ink : soft));
      const wrapped = doc.splitTextToSize(r, bw - 8) as string[];
      wrapped.slice(0, 2).forEach((w) => { if (y < boxY + boxH - 2) { doc.text(w, bx + 4, y); y += 4.2; } });
    });
  };
  box(0, 'FORNECEDOR', [o.supplier, `Meio: ${o.media}`, `Suportes: ${[...new Set(lines.map((l) => l.platform))].join(', ')}`]);
  box(1, 'ANUNCIANTE', [client.legalName || client.name, client.nif ? `NIF ${client.nif}` : '', campaign.brand ? `Marca: ${campaign.brand}` : '', client.billingAddress ?? '']);
  box(2, 'FATURAR A', [agency, `Indicar na fatura: ${o.ref}`, po?.clientPoNumber ? `PO do cliente: ${po.clientPoNumber}` : '', x.costCenter ? `Centro de custo: ${x.costCenter}` : '']);

  // ---- campaign line
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(...ink);
  doc.text(`${campaign.name}`, M, boxY + boxH + 10);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...soft);
  doc.text(`Período: ${date(start)} a ${date(end)}   ·   ${lines.length} ${lines.length === 1 ? 'formato' : 'formatos'}   ·   Valores em euros, sem IVA salvo indicação`, M, boxY + boxH + 15);

  // ---- lines
  autoTable(doc, {
    startY: boxY + boxH + 19,
    margin: { left: M, right: M },
    head: [['Descrição', 'Período', 'Quantidade', 'Preço tabela', 'Bruto', 'Desc.', 'Líquido']],
    body: lines.map((l) => {
      const b = bought(l);
      const desc = `${l.platform} · ${l.format}${l.duration ? ` · ${l.duration}"` : ''}${l.placement ? `\n${l.placement}` : ''}`;
      const g = l.values.gross ?? 0, n = l.values.net ?? 0;
      return [desc, `${date(l.start)}\n${date(l.end)}`, b.q, b.price, eur(g), g ? `${num((1 - n / g) * 100, 1)}%` : '—', eur(n)];
    }),
    styles: { font: 'helvetica', fontSize: 8.2, cellPadding: { top: 2.2, bottom: 2.2, left: 2, right: 2 }, textColor: ink, lineColor: line, lineWidth: { bottom: 0.2 } as unknown as number, valign: 'top' },
    headStyles: { fillColor: [243, 245, 250], textColor: ink, fontStyle: 'bold', fontSize: 7.8, lineWidth: 0 },
    columnStyles: { 0: { cellWidth: 56 }, 1: { cellWidth: 19 }, 2: { halign: 'right', cellWidth: 24 }, 3: { halign: 'right', cellWidth: 24 }, 4: { halign: 'right' }, 5: { halign: 'right', cellWidth: 12 }, 6: { halign: 'right', fontStyle: 'bold' } },
    didParseCell: (d) => { if (d.section === 'head' && d.column.index >= 2) d.cell.styles.halign = 'right'; },
  });

  // ---- totals (right, like an invoice)
  let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  if (y > 240) { doc.addPage(); y = 20; }
  const tx = W - M - 72;
  const tot: [string, string, boolean?][] = [['Total bruto', eur(gross)], ['Desconto', `- ${eur(gross - net)}`], ['Total líquido (sem IVA)', eur(net), true], [`IVA ${Math.round(VAT * 100)}%`, eur(net * VAT)], ['Total com IVA', eur(net * (1 + VAT)), true]];
  tot.forEach(([k, v, strong], i) => {
    const yy = y + i * 6.2;
    if (i === 4) { doc.setFillColor(...accent); doc.rect(tx - 3, yy - 4.4, W - M - tx + 3 + 2, 7, 'F'); doc.setTextColor(255, 255, 255); } else doc.setTextColor(...(strong ? ink : soft));
    doc.setFont('helvetica', strong ? 'bold' : 'normal'); doc.setFontSize(strong ? 9.5 : 8.8);
    doc.text(k, tx, yy); doc.text(v, W - M - (i === 4 ? 1.5 : 0), yy, { align: 'right' });
    if (i === 1) { doc.setDrawColor(...line); doc.line(tx - 3, yy + 2.4, W - M, yy + 2.4); }
  });
  y += tot.length * 6.2 + 8;

  // ---- conditions
  const conditions = [
    `Faturação à ${agency}, com a referência ${o.ref}${po?.clientPoNumber ? ` e a PO do cliente ${po.clientPoNumber}` : ''}. Faturas sem a referência da OP não são aceites.`,
    'Valores já com os descontos negociados. Bónus e posições preferenciais conforme o acordo em vigor.',
    o.media === 'Digital' ? 'Entrega: relatório por formato no fim da campanha (impressões, cliques, visualizações).' : 'Entrega: certificado de emissão/publicação com datas, horários e posições, enviado com a fatura.',
    'Alterações e cancelamentos são comunicados por escrito e dão origem a uma nova versão desta ordem.',
    'Pedimos a confirmação desta ordem, assinada ou por email, no prazo de 2 dias úteis.',
  ];
  if (y > 230) { doc.addPage(); y = 20; }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...accent); doc.text('CONDIÇÕES', M, y); y += 4.5;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8); doc.setTextColor(...soft);
  for (const c of conditions) { const w = doc.splitTextToSize(`•  ${c}`, W - 2 * M) as string[]; doc.text(w, M, y); y += w.length * 3.6 + 1; }

  // ---- signatures
  y = Math.max(y + 16, 250);
  if (y > 275) { doc.addPage(); y = 40; }
  doc.setDrawColor(...ink); doc.line(M, y, M + 70, y); doc.line(W - M - 70, y, W - M, y);
  doc.setFontSize(8); doc.setTextColor(...soft);
  doc.text(`Pela agência · ${agency}${x.issuer ? ` (${x.issuer})` : ''}`, M, y + 4.5);
  doc.text(`Pelo fornecedor · ${o.supplier} · data e carimbo`, W - M - 70, y + 4.5);

  // ---- TV / radio: spot schedule by day
  const br = breakRows(lines);
  if (br.rows.length) {
    doc.addPage();
    doc.setFillColor(...accent); doc.rect(0, 0, W, 4, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...ink); doc.text(`Mapa de spots · ${o.ref}`, M, 16);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...soft); doc.text(`${o.supplier} · ${campaign.name} · ${date(start)} a ${date(end)}`, M, 21);
    const body: string[][] = [];
    for (const d of br.days) for (const r of br.rows) if (r.perDay[d]) body.push([date(d), r.station, r.b.time, r.b.programme, r.copy, `${r.duration}"`, String(r.perDay[d])]);
    autoTable(doc, {
      startY: 26, margin: { left: M, right: M },
      head: [['Data', 'Canal / estação', 'Hora', 'Programa', 'Spot', 'Duração', 'Spots']],
      body,
      styles: { font: 'helvetica', fontSize: 7.8, cellPadding: 1.6, textColor: ink, lineColor: line, lineWidth: 0.1 },
      headStyles: { fillColor: [243, 245, 250], textColor: ink, fontStyle: 'bold' },
      columnStyles: { 5: { halign: 'right' }, 6: { halign: 'right', fontStyle: 'bold' } },
      foot: [['Total', '', '', '', '', '', String(br.rows.reduce((a, r) => a + r.spots, 0))]],
      showFoot: 'lastPage',
      footStyles: { fillColor: [243, 245, 250], textColor: ink, fontStyle: 'bold', halign: 'right' },
    });
  }

  // ---- footer on every page
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...soft);
    doc.text(`${o.ref}${o.version > 1 ? ` v${o.version}` : ''} · ${client.name} · ${campaign.name}`, M, 290);
    doc.text(`Página ${i} de ${pages}`, W - M, 290, { align: 'right' });
  }
  return new Uint8Array(doc.output('arraybuffer'));
}
