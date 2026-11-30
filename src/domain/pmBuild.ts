import type { Campaign, Client, PlanLine, Settings } from './types';
import { buildNamingTree, finalName } from '../engine/naming';
import { buildUtms } from '../engine/utm';
import { itemsFromPlan, nextPmRef, workingDaysBefore, type FormatSpec, type MaterialRequest } from './specs';

/** Pieces to produce for each insertion, named by the naming rules (ads for digital, pieces/spots offline). */
export function pieceNamer(campaign: Campaign, lines: PlanLine[], settings: Settings) {
  const ls = lines.filter((l) => l.campaignId === campaign.id);
  const tree = buildNamingTree(campaign, ls, settings);
  const utms = new Map(buildUtms(campaign, ls.filter((l) => l.media === 'Digital'), tree, settings).map((u) => [u.adId, u.url]));
  return (l: PlanLine) => {
    if (l.media === 'Digital') {
      return tree.nodes.filter((n) => n.level === 'ad' && n.lineIds.includes(l.id)).map((n) => ({ name: finalName(n), creative: n.context.creative ?? '', theme: n.context.theme, url: utms.get(n.id) }));
    }
    // TV / radio spots of the plan (name and length), otherwise the offline pieces of the naming
    const copies = l.breakPlan?.copies;
    if (copies?.length) {
      const pieces = tree.nodes.filter((n) => n.level === 'offlinePiece' && n.lineIds.includes(l.id));
      return copies.map((c) => ({ name: `${pieces[0] ? finalName(pieces[0]).split('_').slice(0, 2).join('_') + '_' : ''}${c.name.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '')}_${c.duration}S`, creative: `${c.name} · ${c.duration}"` }));
    }
    return tree.nodes.filter((n) => n.level === 'offlinePiece' && n.lineIds.includes(l.id)).map((n) => ({ name: finalName(n), creative: n.context.creative ?? '' }));
  };
}

/** A complete material request built from a campaign's plan. */
export function pmFromPlan(client: Client, campaign: Campaign, lines: PlanLine[], settings: Settings, specs: FormatSpec[], existing: MaterialRequest[], by: string, media?: string[]): MaterialRequest {
  const ls = lines.filter((l) => l.campaignId === campaign.id && (!media?.length || media.includes(l.media)));
  const items = itemsFromPlan(campaign, ls, specs, pieceNamer(campaign, lines, settings));
  const due = items.map((i) => i.due).filter(Boolean).sort()[0] ?? workingDaysBefore(campaign.start, 5);
  return {
    id: `pm_${campaign.id}_${Date.now().toString(36)}`, ref: nextPmRef(client, existing, Number(campaign.start.slice(0, 4))), clientId: client.id, campaignId: campaign.id,
    title: `Materiais · ${campaign.name}${media?.length ? ` · ${media.join(', ')}` : ''}`, brand: campaign.brand, status: 'Rascunho', due, items, createdBy: by, createdAt: new Date().toISOString(),
  };
}
