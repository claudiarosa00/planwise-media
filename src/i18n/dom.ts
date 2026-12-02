import data from './en.json';
import { getLang, onLang } from './index';

/**
 * English interface. The app is written in Portuguese; in English mode this layer translates the
 * interface text on screen (text, placeholders, tooltips and accessible names) from a dictionary,
 * as React renders it. Data (clients, campaigns, namings, values) is never translated.
 */
const DICT = (data as { dict: Record<string, string> }).dict;
const TPL = (data as { templates: Record<string, string> }).templates;
const NUM = /(€\s?)?(\d[\d\s  .,]*\d|\d)(\s?[€%])?/g;

type Rule = [RegExp, (m: RegExpMatchArray, t: (s: string) => string) => string];
const RULES: Rule[] = [
  [/^Remover (.+)$/, (m) => `Remove ${m[1]}`],
  [/^Código para (.+)$/, (m) => `Code for ${m[1]}`],
  [/^Selecionar (.+)$/, (m, t) => `Select ${t(m[1])}`],
  [/^Adicionar a (.+)$/, (m, t) => `Add to ${t(m[1])}`],
  [/^Abrir (.+)$/, (m, t) => `Open ${t(m[1])}`],
  [/^Recolher (.+)$/, (m) => `Collapse ${m[1]}`],
  [/^Expandir (.+)$/, (m) => `Expand ${m[1]}`],
  [/^Descarregar (.+)$/, (m) => `Download ${m[1]}`],
  [/^Exportar OP de (.+)$/, (m) => `Export IO of ${m[1]}`],
  [/^OP de (.+) exportada$/, (m) => `IO of ${m[1]} exported`],
  [/^Ver condições de (.+)$/, (m) => `See terms of ${m[1]}`],
  [/^Esconder condições de (.+)$/, (m) => `Hide terms of ${m[1]}`],
  [/^Estado de (.+)$/, (m) => `Status of ${m[1]}`],
  [/^Tipo de deal de (.+)$/, (m) => `Deal type of ${m[1]}`],
  [/^Deal ID de (.+)$/, (m) => `Deal ID of ${m[1]}`],
  [/^Ad sets de (.+)$/, (m) => `Ad sets of ${m[1]}`],
  [/^Temas de (.+)$/, (m) => `Themes of ${m[1]}`],
  [/^Ad sets e temas · formato (\d+): (.+)$/, (m) => `Ad sets and themes · format ${m[1]}: ${m[2]}`],
  [/^plataformas de (.+)$/, (m) => `platforms of ${m[1]}`],
  [/^canais de (.+)$/, (m) => `channels of ${m[1]}`],
  [/^meios de (.+)$/, (m) => `media of ${m[1]}`],
  [/^Acesso de (.+)$/, (m) => `Access of ${m[1]}`],
  [/^Resumo de (.+)$/, (m) => `Summary of ${m[1]}`],
  [/^Antecedência de (.+)$/, (m) => `Lead time of ${m[1]}`],
  [/^Duração de (.+) \(segundos\)$/, (m) => `Length of ${m[1]} (seconds)`],
  [/^Inserir (.+) neste break nos dias escolhidos$/, (m) => `Insert ${m[1]} in this break on the chosen days`],
  [/^Ficha de (.+)$/, (m) => `${m[1]} client file`],
  [/^(.+) \(account responsável\)$/, (m) => `${m[1]} (account lead)`],
  [/^(.+) não se aplica a (.+)$/, (m, t) => `${t(m[1])} does not apply to ${m[2]}`],
  [/^(Cliques|Impressões|Leads|Views|Conversões|Real) (.+)$/, (m, t) => `${t(m[1])} ${m[2]}`],
  [/^utm_source por plataforma (.+)$/, (m) => `utm_source by platform ${m[1]}`],
  [/^utm_medium por canal (.+)$/, (m) => `utm_medium by channel ${m[1]}`],
  [/^Falta: (.+)$/, (m) => `Missing: ${m[1].split(', ').map((x) => DICT[x] ?? x).join(', ')}`],
  [/^falta: (.+)$/, (m) => `missing: ${m[1].replace(/…$/, '').split(', ').map((x) => DICT[x] ?? x).join(', ')}${m[1].endsWith('…') ? '…' : ''}`],
  [/^Plano de (.+)$/, (m, t) => `${t(m[1])} plan`],
  [/^Prazo de (.+)$/, (m) => `Due date of ${m[1]}`],
  [/^Meios de (.+)$/, (m) => `Media of ${m[1]}`],
  [/^Negociação (.+)$/, (m) => `Negotiation ${m[1]}`],
  [/^([\s\S]+)\n\nClique para copiar$/, (m) => `${m[1]}\n\nClick to copy`],
  [/^(.+) Rat (.+)$/, (m, t) => `${t(m[1])} Rat ${m[2]}`],
  [/^(.+) · (.+)$/, (m, t) => { const a = t(m[1]), b = t(m[2]); return a === m[1] && b === m[2] ? m[0] : `${a} · ${b}`; }],
  // "label: value" and "a, b, c" lists: translated when a part is known
  [/^([^:]{2,40}): (.+)$/, (m, t) => { const a = t(m[1]), b = t(m[2]); return a === m[1] && b === m[2] ? m[0] : `${a}: ${b}`; }],
  [/^[^,]+(, [^,]+)+$/, (m, t) => { const parts = m[0].split(', '); const tr = parts.map((x) => t(x)); return tr.every((x, i) => x === parts[i]) ? m[0] : tr.join(', '); }],
];

const cache = new Map<string, string | null>();
/** Translation of one string, or null when there is none. */
export function translate(s: string): string | null {
  const core = s.trim();
  if (!core || !/[A-Za-zÀ-ÿ]/.test(core)) return null;
  if (cache.has(core)) { const v = cache.get(core)!; return v === null ? null : s.replace(core, v); }
  let out: string | null = DICT[core] ?? null;
  if (out === null) {
    const nums: string[] = [];
    const key = core.replace(NUM, (x) => { nums.push(x); return '{n}'; });
    if (nums.length && TPL[key]) { let i = 0; out = TPL[key].replace(/\{n\}/g, () => nums[i++] ?? ''); }
  }
  if (out === null) {
    for (const [re, fn] of RULES) {
      const m = core.match(re);
      if (m) { const r = fn(m, (x) => translate(x) ?? x); if (r !== core) { out = r; break; } }
    }
  }
  if (cache.size > 20000) cache.clear();
  cache.set(core, out);
  return out === null ? null : s.replace(core, out);
}

const ATTRS = ['placeholder', 'title', 'aria-label'];
const textRec = new WeakMap<Text, { pt: string; en: string }>();
const attrRec = new WeakMap<Element, Record<string, { pt: string; en: string }>>();
// text inside these is content (what people typed, namings, code), never interface
const skip = (el: Element | null) => !el || !!el.closest('script,style,textarea,[contenteditable="true"],.mono,[data-no-translate]');
// attributes (placeholder, tooltip, accessible name) of any element are interface, except in no-translate areas
const skipAttrs = (el: Element) => !!el.closest('[data-no-translate],.mono');

function doText(n: Text) {
  const cur = n.nodeValue ?? '';
  const rec = textRec.get(n);
  if (rec && cur === rec.en) return;
  if (skip(n.parentElement)) return;
  const t = translate(cur);
  if (t !== null && t !== cur) { textRec.set(n, { pt: cur, en: t }); n.nodeValue = t; } else textRec.delete(n);
}
function doAttrs(el: Element) {
  if (skipAttrs(el)) return;
  for (const a of ATTRS) {
    const cur = el.getAttribute(a);
    if (cur === null) continue;
    const recs = attrRec.get(el) ?? {};
    if (recs[a] && recs[a].en === cur) continue;
    const t = translate(cur);
    if (t !== null && t !== cur) { recs[a] = { pt: cur, en: t }; attrRec.set(el, recs); el.setAttribute(a, t); }
  }
}
function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) { doText(root as Text); return; }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  doAttrs(root as Element);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n: Node | null;
  while ((n = w.nextNode())) { if (n.nodeType === Node.TEXT_NODE) doText(n as Text); else doAttrs(n as Element); }
}
function restore() {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n: Node | null;
  while ((n = w.nextNode())) {
    if (n.nodeType === Node.TEXT_NODE) { const r = textRec.get(n as Text); if (r && n.nodeValue === r.en) n.nodeValue = r.pt; textRec.delete(n as Text); }
    else { const recs = attrRec.get(n as Element); if (recs) { for (const [a, r] of Object.entries(recs)) if ((n as Element).getAttribute(a) === r.en) (n as Element).setAttribute(a, r.pt); attrRec.delete(n as Element); } }
  }
}

let observer: MutationObserver | null = null;
function start() {
  if (observer) return;
  observer = new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === 'characterData') doText(m.target as Text);
      else if (m.type === 'attributes') doAttrs(m.target as Element);
      else m.addedNodes.forEach(walk);
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  walk(document.body);
}
function stop() { observer?.disconnect(); observer = null; restore(); }

// used by the automated coverage check of the dictionary
(globalThis as unknown as { __plwTranslate?: typeof translate }).__plwTranslate = translate;

/** Starts translating when the language is English, and follows language changes. */
export function installTranslator() {
  document.documentElement.lang = getLang();
  if (getLang() === 'en-US') start();
  onLang(() => { if (getLang() === 'en-US') start(); else stop(); });
}
