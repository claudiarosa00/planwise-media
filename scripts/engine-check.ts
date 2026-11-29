// Sanity checks for the calculation engine, naming generator and Excel export.
// Run: npm run check
import { solve, recalc, editValue, aggregate } from '../src/engine/calc';
import { buildNamingTree, toTSV } from '../src/engine/naming';
import { sampleLines, sampleCampaigns, defaultSettings } from '../src/domain/sampleData';
import { workbookBytes } from '../src/export/excel';
import { writeFileSync } from 'node:fs';

let fails = 0;
const ok = (cond: boolean, msg: string) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const near = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b));

const base = { buyType: 'CPM' as const, campaignType: 'Branding' as const, format: 'Banner', channel: 'Display' };
let r = solve({ ...base, values: { gross: 10000, discountPct: 10, cpm: 5, ctr: 0.5 }, manual: ['gross', 'discountPct', 'cpm', 'ctr'] });
ok(near(r.values.net, 9000), 'net = gross × (1 − disc)');
ok(near(r.values.impressions, 1_800_000), 'impressions = net / CPM × 1000');
ok(near(r.values.clicks, 9000), 'clicks = impressions × CTR');
ok(near(r.values.cpc, 1), 'CPC = net / clicks');
r = solve({ ...base, values: { impressions: 2_000_000, cpm: 4 }, manual: ['impressions', 'cpm'] });
ok(near(r.values.net, 8000) && near(r.values.gross, 8000), 'reverse: net from impressions × CPM');
r = solve({ ...base, values: { gross: 1000, cpm: 0 }, manual: ['gross', 'cpm'] });
ok(r.warnings.some((w) => w.message.includes('divisão por zero')), 'division by zero flagged');
r = solve({ ...base, values: { gross: 1000, discountPct: 0, cpm: 5, impressions: 100 }, manual: ['gross', 'discountPct', 'cpm', 'impressions'] });
ok(r.warnings.some((w) => w.severity === 'error' && w.message.includes('incompatíveis')), 'over-determined inputs flagged');
r = solve({ ...base, buyType: 'CPL', values: { gross: 5000, cpl: 10, cvr: 5 }, manual: ['gross', 'cpl', 'cvr'] });
ok(near(r.values.leads, 500) && near(r.values.clicks, 10000), 'CPL: leads & clicks from CVR');
const l0 = sampleLines[0];
const l1 = editValue(l0, 'impressions', 5_000_000);
ok(l1.manual.includes('impressions'), 'editing makes field manual');
ok(recalc(l1).values.impressions === 5_000_000, 'manual value preserved');
const t = aggregate(sampleLines.filter((l) => l.campaignId === 'cmp_vela5g'));
console.log('     campaign 1 total', Math.round(t.total), 'impr', Math.round(t.impressions), 'clicks', Math.round(t.clicks));
ok(t.total > 300000 && t.total < 540000, 'sample plan within budget');
for (const l of sampleLines) {
  const w = solve(l).warnings.filter((x) => x.severity === 'error');
  if (w.length) console.log('     sample line error', l.platform, l.format, w.map((x) => x.message));
}
ok(sampleLines.every((l) => solve(l).warnings.every((x) => x.severity !== 'error')), 'sample lines have no errors');

const c = sampleCampaigns[0];
const tree = buildNamingTree(c, sampleLines.filter((l) => l.campaignId === c.id), defaultSettings, {});
console.log('     namings', tree.byLevel.campaign.length, tree.byLevel.adgroup.length, tree.byLevel.ad.length, 'issues', tree.issues.length);
console.log(toTSV(tree).split('\n').slice(0, 6).join('\n'));
tree.issues.slice(0, 5).forEach((i) => console.log('     issue', i.severity, i.message));
ok(tree.byLevel.ad.length >= tree.byLevel.adgroup.length && tree.byLevel.adgroup.length >= tree.byLevel.campaign.length, 'one-to-many hierarchy');

const bytes = await workbookBytes(c, sampleLines.filter((l) => l.campaignId === c.id), defaultSettings, {});
writeFileSync(process.argv[2] ?? 'sample-export.xlsx', bytes);
ok(bytes.length > 5000, `excel written (${bytes.length} bytes)`);
if (fails) { console.log(fails, 'failure(s)'); process.exit(1); }
