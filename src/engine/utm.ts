import type { Campaign, NamingField, PlanLine, Settings, UtmParam } from '../domain/types';
import { finalName, render, type NamingTree } from './naming';

/**
 * UTM builder. Every ad in the naming tree gets a full set of UTM parameters, rendered
 * with the same token engine as the namings (rules in Settings › Regras de UTM), and a
 * final URL = landing page + parameters. Each theme of a format is a separate ad, so it
 * gets its own utm_content.
 */

export const UTM_PARAMS: UtmParam[] = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id'];

export interface UtmRow {
  adId: string;
  lineId: string;
  campaignName: string;
  adGroupName: string;
  adName: string;
  theme: string;
  landingUrl: string;
  params: Record<UtmParam, string>;
  url: string;
  issues: string[];
}

const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

export function isValidUrl(u: string) {
  try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:'; } catch { return false; }
}

export function buildUrl(base: string, params: Record<string, string>) {
  const q = Object.entries(params).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  if (!base) return `?${q}`;
  const [noHash, hash] = base.split('#');
  return `${noHash}${noHash.includes('?') ? '&' : '?'}${q}${hash ? '#' + hash : ''}`;
}

export function buildUtms(campaign: Campaign, lines: PlanLine[], tree: NamingTree, settings: Settings): UtmRow[] {
  const cfg = settings.utm;
  const byId = new Map(lines.map((l) => [l.id, l]));
  const nodes = new Map(tree.nodes.map((n) => [n.id, n]));
  const rows: UtmRow[] = [];
  for (const ad of tree.byLevel.ad) {
    const l = byId.get(ad.lineIds[0]);
    const g = ad.parentId ? nodes.get(ad.parentId) : undefined;
    const c = g?.parentId ? nodes.get(g.parentId) : undefined;
    if (!l || !g || !c) continue;
    const ctx: Partial<Record<NamingField, string>> = {
      ...ad.context,
      utmSource: cfg.sourceMap[l.platform] ?? slug(l.platform),
      utmMedium: cfg.mediumMap[l.channel] ?? slug(l.channel),
      // segment = the ad group as finally named (including manual edits)
      segment: ad.context.segment || finalName(g),
    };
    const issues: string[] = [];
    const params = {} as Record<UtmParam, string>;
    for (const p of UTM_PARAMS) {
      const r = render(cfg.params[p], ctx, settings.abbreviations);
      params[p] = r.name;
      if (!r.name && p !== 'utm_term' && p !== 'utm_id') issues.push(`${p} vazio`);
    }
    const landing = (l.landingUrl || campaign.landingUrl || '').trim();
    if (!landing) issues.push('sem URL de destino');
    else if (!isValidUrl(landing)) issues.push('URL de destino inválido');
    rows.push({
      adId: ad.id, lineId: l.id, campaignName: finalName(c), adGroupName: finalName(g), adName: finalName(ad), theme: ad.context.theme ?? '',
      landingUrl: landing, params, url: buildUrl(landing, params), issues,
    });
  }
  // the same final URL on two different ads means the analytics cannot tell them apart
  const seen = new Map<string, UtmRow[]>();
  rows.forEach((r) => seen.set(r.url, [...(seen.get(r.url) ?? []), r]));
  for (const group of seen.values()) if (group.length > 1) group.forEach((r) => r.issues.push(`URL repetido em ${group.length} ads (diferencie utm_content)`));
  return rows;
}

export function utmTSV(rows: UtmRow[]) {
  return [['Campaign', 'Ad Group', 'Ad', ...UTM_PARAMS, 'URL final'].join('\t'), ...rows.map((r) => [r.campaignName, r.adGroupName, r.adName, ...UTM_PARAMS.map((p) => r.params[p]), r.url].join('\t'))].join('\n');
}
