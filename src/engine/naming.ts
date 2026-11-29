import type {
  Campaign, NamingField, NamingIssue, NamingLevel, NamingNode, NamingTemplate, PlanLine, Settings,
} from '../domain/types';

/**
 * Naming generator.
 *
 * Plan lines are expanded into the platform hierarchy:
 *   Campaign  (1)  ──<  Ad Group / Ad Set  (N)  ──<  Ad / Creative  (N)
 *
 * - A platform Campaign groups every line whose campaign-level tokens resolve to the
 *   same values (e.g. same platform + objective + funnel stage).
 * - Each line produces one Ad Group per segment.
 * - Each Ad Group produces one Ad per creative × version.
 */

export const FIELD_LABELS: Record<NamingField, string> = {
  client: 'Cliente', brand: 'Marca', campaign: 'Campanha', campaignNumber: 'Nº campanha', year: 'Ano', quarter: 'Trimestre',
  media: 'Meio', channel: 'Canal', supplier: 'Fornecedor', platform: 'Plataforma', objective: 'Objetivo',
  funnel: 'Fase do funil', buyType: 'Tipo de compra', campaignType: 'Tipo de campanha', theme: 'Tema',
  segment: 'Segmentação', audienceType: 'Audiência', format: 'Formato', creative: 'Criatividade',
  version: 'Versão', startMonth: 'Mês de início', endMonth: 'Mês de fim', placement: 'Programa / posição / local', duration: 'Duração', utmSource: 'UTM source (mapa)', utmMedium: 'UTM medium (mapa)', free: 'Texto livre',
};

/** Fields that only exist below a given level. */
export const LEVEL_FIELDS: Record<NamingLevel, NamingField[]> = {
  campaign: ['client', 'brand', 'campaign', 'campaignNumber', 'year', 'quarter', 'media', 'channel', 'supplier', 'platform', 'objective', 'funnel', 'buyType', 'campaignType', 'theme', 'startMonth', 'free'],
  adgroup: ['client', 'brand', 'campaign', 'campaignNumber', 'year', 'quarter', 'media', 'channel', 'supplier', 'platform', 'objective', 'funnel', 'buyType', 'campaignType', 'theme', 'segment', 'audienceType', 'format', 'startMonth', 'free'],
  ad: ['client', 'brand', 'campaign', 'campaignNumber', 'theme', 'year', 'media', 'channel', 'platform', 'objective', 'funnel', 'segment', 'format', 'creative', 'version', 'free'],
  offline: ['client', 'brand', 'campaign', 'campaignNumber', 'year', 'quarter', 'media', 'channel', 'supplier', 'platform', 'format', 'duration', 'placement', 'objective', 'funnel', 'campaignType', 'theme', 'buyType', 'startMonth', 'endMonth', 'free'],
  offlinePiece: ['client', 'brand', 'campaign', 'campaignNumber', 'year', 'media', 'platform', 'format', 'duration', 'creative', 'version', 'theme', 'free'],
};

export const LEVEL_LABELS: Record<NamingLevel, string> = {
  campaign: 'Campaign', adgroup: 'Ad Group / Ad Set', ad: 'Ad / Creative', offline: 'Inserção offline', offlinePiece: 'Peça / spot',
};

type Ctx = Partial<Record<NamingField, string>>;

function baseContext(c: Campaign, l: PlanLine): Ctx {
  const d = new Date(l.start + 'T00:00:00');
  return {
    client: c.client, brand: c.brand, campaign: c.code || c.name, campaignNumber: c.number ? String(c.number) : '', year: String(c.year),
    quarter: `Q${Math.floor(d.getMonth() / 3) + 1}`,
    startMonth: `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}`,
    media: l.media, channel: l.channel, supplier: l.supplier, platform: l.platform, objective: l.objective,
    funnel: l.funnel, buyType: l.buyType, campaignType: l.campaignType, theme: l.theme,
    audienceType: l.audienceType, format: l.format,
    endMonth: (() => { const e = new Date(l.end + 'T00:00:00'); return `${String(e.getFullYear()).slice(2)}${String(e.getMonth() + 1).padStart(2, '0')}`; })(),
    placement: l.placement ?? '', duration: l.duration ? `${l.duration}s` : '',
  };
}

const stripAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

export function abbreviate(value: string, dict: Record<string, string>): string {
  const hit = Object.entries(dict).find(([k]) => k.toLowerCase() === value.toLowerCase());
  return hit ? hit[1] : value;
}

export function formatToken(raw: string, t: NamingTemplate, useAbbr: boolean, dict: Record<string, string>): string {
  let v = useAbbr ? abbreviate(raw, dict) : raw;
  v = stripAccents(v).trim();
  v = v.replace(/\s+/g, t.spaceReplacement);
  // structural characters inside a value (e.g. an audience name RMK_SITE_30D) become hyphens
  v = v.replace(/[_|/]+/g, '-');
  // keep only safe characters; the separator itself is removed from values to keep tokens parseable
  const sepEsc = t.separator.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  v = v.replace(/[^A-Za-z0-9\-+.&]/g, (ch) => (ch === t.spaceReplacement ? ch : ''));
  if (t.separator) v = v.replace(new RegExp(sepEsc, 'g'), t.spaceReplacement === t.separator ? '' : t.spaceReplacement);
  if (t.casing === 'upper') v = v.toUpperCase();
  if (t.casing === 'lower') v = v.toLowerCase();
  return v;
}

export function render(t: NamingTemplate, ctx: Ctx, dict: Record<string, string>): { name: string; missing: NamingField[] } {
  const missing: NamingField[] = [];
  const parts = t.tokens.map((tok) => {
    const raw = tok.field === 'free' ? tok.text ?? '' : ctx[tok.field] ?? '';
    if (!raw.trim()) {
      if (tok.field !== 'free') missing.push(tok.field);
      return '';
    }
    // mapped UTM values (e.g. paid_social) are used exactly as defined in the maps
    if (tok.field === 'utmSource' || tok.field === 'utmMedium') return raw.trim().toLowerCase();
    return formatToken(raw, t, tok.abbreviate, dict);
  });
  return { name: parts.filter(Boolean).join(t.separator), missing };
}

export interface NamingTree {
  nodes: NamingNode[];
  byLevel: Record<NamingLevel, NamingNode[]>;
  children: Map<string, NamingNode[]>;
  issues: NamingIssue[];
}

export function buildNamingTree(
  campaign: Campaign,
  lines: PlanLine[],
  settings: Settings,
  overrides: Record<string, string>,
): NamingTree {
  const { templates, abbreviations: dict } = settings;
  const nodes: NamingNode[] = [];
  const issues: NamingIssue[] = [];
  const campaignNodes = new Map<string, NamingNode>();
  const missingByNode = new Map<string, NamingField[]>();

  // Digital: platform hierarchy campaign › ad group › ad.
  for (const l of lines.filter((x) => x.media === 'Digital')) {
    const ctx = baseContext(campaign, l);
    const cr = render(templates.campaign, ctx, dict);
    const cKey = `c:${campaign.id}:${cr.name}`;
    let cNode = campaignNodes.get(cKey);
    if (!cNode) {
      cNode = { id: cKey, level: 'campaign', lineIds: [], generated: cr.name, context: ctx, override: overrides[cKey] };
      campaignNodes.set(cKey, cNode);
      nodes.push(cNode);
      missingByNode.set(cKey, cr.missing);
    }
    cNode.lineIds.push(l.id);

    const segments = l.segments.length ? l.segments : [''];
    for (const seg of segments) {
      const gctx = { ...ctx, segment: seg };
      const gr = render(templates.adgroup, gctx, dict);
      const gId = `g:${l.id}:${seg}`;
      const gNode: NamingNode = { id: gId, level: 'adgroup', parentId: cNode.id, lineIds: [l.id], generated: gr.name, context: gctx, override: overrides[gId] };
      nodes.push(gNode);
      missingByNode.set(gId, gr.missing);

      const creatives = l.creatives.length ? l.creatives : [''];
      const themes = l.themes?.length ? l.themes : [l.theme];
      for (const cr2 of creatives) {
        for (let v = 1; v <= Math.max(1, l.versions); v++) {
          for (const th of themes) {
          // one ad per creative × version × theme (the theme suffix keeps ids stable for single-theme lines)
          const actx = { ...gctx, creative: cr2, version: `V${v}`, theme: th };
          const ar = render(templates.ad, actx, dict);
          const aId = `a:${l.id}:${seg}:${cr2}:${v}` + (themes.length > 1 ? `:${th}` : '');
          nodes.push({ id: aId, level: 'ad', parentId: gId, lineIds: [l.id], generated: ar.name, context: actx, override: overrides[aId] });
          missingByNode.set(aId, ar.missing);
          }
        }
      }
    }
  }

  // Offline media: one name per insertion (the order booked with the station/publisher)
  // and one per piece (spot or creative × version) — with their own templates.
  for (const l of lines.filter((x) => x.media !== 'Digital')) {
    const ctx = baseContext(campaign, l);
    const r = render(templates.offline, ctx, dict);
    const oId = `o:${l.id}`;
    nodes.push({ id: oId, level: 'offline', lineIds: [l.id], generated: r.name, context: ctx, override: overrides[oId] });
    missingByNode.set(oId, r.missing);
    for (const cr of l.creatives) {
      for (let v = 1; v <= Math.max(1, l.versions); v++) {
        const pctx = { ...ctx, creative: cr, version: `V${v}` };
        const pr = render(templates.offlinePiece, pctx, dict);
        const pId = `op:${l.id}:${cr}:${v}`;
        nodes.push({ id: pId, level: 'offlinePiece', parentId: oId, lineIds: [l.id], generated: pr.name, context: pctx, override: overrides[pId] });
        missingByNode.set(pId, pr.missing);
      }
    }
  }

  const byLevel: NamingTree['byLevel'] = { campaign: [], adgroup: [], ad: [], offline: [], offlinePiece: [] };
  const children = new Map<string, NamingNode[]>();
  for (const n of nodes) {
    byLevel[n.level].push(n);
    if (n.parentId) children.set(n.parentId, [...(children.get(n.parentId) ?? []), n]);
  }

  // Validation
  for (const n of nodes) {
    const t = templates[n.level];
    const name = finalName(n);
    const missing = missingByNode.get(n.id) ?? [];
    if (!n.override && missing.length) {
      issues.push({ nodeId: n.id, severity: 'error', message: `Campos em falta: ${missing.map((m) => FIELD_LABELS[m]).join(', ')}` });
    }
    if (!name.trim()) issues.push({ nodeId: n.id, severity: 'error', message: 'Naming vazio.' });
    if (name.length > t.maxLength) issues.push({ nodeId: n.id, severity: 'warning', message: `Excede ${t.maxLength} caracteres (${name.length}).` });
    if (n.override && /[^A-Za-z0-9_\-+.&|]/.test(n.override)) {
      issues.push({ nodeId: n.id, severity: 'warning', message: 'Edição manual contém espaços, acentos ou caracteres especiais.' });
    }
    if (n.override && t.separator && n.override.split(t.separator).length !== n.generated.split(t.separator).length) {
      issues.push({ nodeId: n.id, severity: 'warning', message: 'Edição manual não segue a estrutura do template (nº de blocos diferente).' });
    }
  }
  // Duplicates: a name must be unique among its siblings (same parent). Campaign names are
  // global siblings. The same ad name under different ad groups is normal and not flagged.
  const siblings = new Map<string, NamingNode[]>();
  for (const n of nodes) {
    const k = `${n.level}|${n.parentId ?? ''}|${finalName(n).toLowerCase()}`;
    siblings.set(k, [...(siblings.get(k) ?? []), n]);
  }
  for (const group of siblings.values()) {
    if (group.length < 2) continue;
    for (const n of group) {
      issues.push({ nodeId: n.id, severity: 'error', message: `Duplicado: ${group.length} ${LEVEL_LABELS[n.level]} com o mesmo nome no mesmo nível.` });
    }
  }

  return { nodes, byLevel, children, issues };
}

export const finalName = (n: NamingNode) => n.override ?? n.generated;

/** Tab-separated export (Campaign / Ad Group / Ad per row) for pasting into spreadsheets or bulk upload sheets. */
export function toTSV(tree: NamingTree): string {
  const rows = [['Campaign', 'Ad Group / Ad Set', 'Ad'].join('\t')];
  for (const c of tree.byLevel.campaign) {
    for (const g of tree.children.get(c.id) ?? []) {
      for (const a of tree.children.get(g.id) ?? []) rows.push([finalName(c), finalName(g), finalName(a)].join('\t'));
    }
  }
  if (tree.byLevel.offline.length) {
    rows.push('', ['Inserção offline', 'Peça / spot'].join('\t'));
    for (const o of tree.byLevel.offline) {
      const kids = tree.children.get(o.id) ?? [];
      if (!kids.length) rows.push(finalName(o));
      for (const k of kids) rows.push([finalName(o), finalName(k)].join('\t'));
    }
  }
  return rows.join('\n');
}
