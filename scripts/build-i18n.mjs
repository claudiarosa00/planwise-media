// Builds src/i18n/en.json from the editable sources in src/i18n/src/*.txt ("pt ⇒ en" per line).
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const dir = 'src/i18n/src';
const dict = {}, templates = {};
for (const f of readdirSync(dir).filter((x) => x.endsWith('.txt')).sort()) {
  for (const line of readFileSync(`${dir}/${f}`, 'utf8').split('\n')) {
    const i = line.indexOf(' ⇒ ');
    if (i < 0) continue;
    const pt = line.slice(0, i).trim(), en = line.slice(i + 3).trim();
    if (!pt || !en) continue;
    (pt.includes('{n}') ? templates : dict)[pt] = en;
  }
}
writeFileSync('src/i18n/en.json', JSON.stringify({ dict, templates }, null, 0) + '\n');
console.log(`i18n: ${Object.keys(dict).length} strings, ${Object.keys(templates).length} templates`);
