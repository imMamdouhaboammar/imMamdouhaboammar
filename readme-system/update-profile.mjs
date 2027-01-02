import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectContributionWindows, collectPublicProfileStats, githubRequest } from './lib/github.mjs';
import { collectPushedLineWindows } from './lib/push-lines.mjs';
import { aggregateContributionWindows, calculateStreaks } from './lib/streaks.mjs';
import { mergeLineWindows } from './lib/tokenomics.mjs';
import { buildCatalog, collectExternalRepositories, collectPublicRepositories, parseCatalog } from './lib/catalog.mjs';
import { generateProfileFiles, validateSnapshot } from './lib/profile-docs.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const token=process.env.PROFILE_METRICS_TOKEN;
const username=process.env.PROFILE_USERNAME || 'imMamdouhaboammar';
const flags=new Set(process.argv.slice(2));
for (const flag of flags) if (!['--public-only','--activity-only','--push-only','--check','--dry-run'].includes(flag)) throw new Error(`Unknown option ${flag}.`);
const check=flags.has('--check');
const dryRun=flags.has('--dry-run');
const publicOnly=flags.has('--public-only');
const activityOnly=flags.has('--activity-only');
const pushOnly=flags.has('--push-only');
if ([publicOnly,activityOnly,pushOnly,check].filter(Boolean).length>1) throw new Error('Choose at most one refresh mode.');
if (!check && !publicOnly && !token) throw new Error('PROFILE_METRICS_TOKEN is required for token-visible contribution and pushed-line metrics. Use --public-only for public counts/catalog only.');
const read=relative=>fs.readFile(path.join(root,relative),'utf8');
const cachePath='readme-system/generated/push-lines.json';
const snapshotPath='readme-system/generated/profile-snapshot.json';
const snapshot=JSON.parse(await read(snapshotPath));
validateSnapshot(snapshot);
const focus=JSON.parse(await read('readme-system/focus.json'));
const initialRows=parseCatalog(await read('assets/portfolio/repos-data.js'));
let rows=initialRows;
let cache;
const existingCache=JSON.parse(await read(cachePath));
const previousTotals=mergeLineWindows(Object.values(existingCache.years));
for (const field of ['additions','deletions','commits','mergesExcluded']) {
  if (previousTotals[field] !== snapshot.push[field]) throw new Error(`Published pushed-line totals differ from cache: ${field}.`);
}
if (existingCache.updatedAt !== snapshot.push.updatedAt) throw new Error('Published line snapshot date differs from cache.');
const now=new Date();
if (!check) {
  if (!pushOnly) {
    // Never collect or publish private repo records.
    const publicStats=await collectPublicProfileStats({username});
    const live=await collectPublicRepositories({username,publicRepos:publicStats.publicRepos});
    const externalUrls=[...initialRows,...focus].map(row=>row.url).filter(url=>url.split('/')[3].toLowerCase()!==username.toLowerCase());
    const external=await collectExternalRepositories(externalUrls);
    rows=buildCatalog(initialRows,[...live,...external],focus);
    snapshot.public={...publicStats,updatedAt:now.toISOString()};
  }
  if (!publicOnly) {
    const owner=await githubRequest('/user',{token,logLabel:'profile token owner'});
    if (owner.login?.toLowerCase()!==username.toLowerCase()) throw new Error('Token must belong to the profile owner.');
    if (!pushOnly) {
      const windows=await collectContributionWindows({username,token,now});
      const totals=aggregateContributionWindows(windows);
      const streaks=calculateStreaks(totals.days,now);
      const year=windows.find(window=>window.year===now.getUTCFullYear());
      if (!year) throw new Error('Current contribution year is missing.');
      snapshot.activity={commits:totals.commits,currentStreak:streaks.current,longestStreak:streaks.longest,yearContributions:year.calendarTotal,updatedAt:now.toISOString()};
    }
    if (!activityOnly) {
      // A failed scan must not relabel an old cache as freshly measured.
      const lineCollection=await collectPushedLineWindows({username,token,now,cache:existingCache});
      cache=lineCollection.cache;
      const lines=mergeLineWindows(lineCollection.windows);
      snapshot.push={additions:lines.additions,deletions:lines.deletions,commits:lines.commits,mergesExcluded:lines.mergesExcluded,updatedAt:now.toISOString()};
    }
  }
}

const original={snapshot,rows,focus,username,readme:await read('README.md'),index:await read('index.html')};
const outputs=generateProfileFiles(original);
if (cache) outputs.set(cachePath,JSON.stringify(cache,null,2)+'\n');
const changed=[];
for (const [relative,content] of outputs) {
  if (await read(relative)!==content) changed.push([relative,content]);
}
if (check && changed.length) throw new Error(`Generated files are out of sync: ${changed.map(([name])=>name).join(', ')}`);
if (!check && !dryRun) {
  // All API calls, calculations, and marker validation have succeeded before writing any file.
  for (const [relative,content] of changed) await fs.writeFile(path.join(root,relative),content);
}
console.log(JSON.stringify({mode:check?'check':publicOnly?'public-only':activityOnly?'activity-only':pushOnly?'push-only':'full',dryRun,activity:snapshot.activity,public:snapshot.public,push:snapshot.push,catalog:JSON.parse(outputs.get(snapshotPath)).catalog,changed:changed.map(([relative])=>relative)},null,2));
