import { replaceManagedBlock } from './markers.mjs';
import { catalogCounts, focusWithStatus, renderCatalog, renderCatalogData } from './catalog.mjs';
import { renderProfileMetricsBlock, renderPushonomicsBlock } from './render.mjs';
import { estimatePushonomics } from './tokenomics.mjs';

const fmt = value => new Intl.NumberFormat('en-US').format(value);
const safeText = value => String(value).replaceAll('|','\\|').replaceAll('\n',' ');
function numberFields(data, fields) {
  for (const field of fields) if (!Number.isSafeInteger(data?.[field]) || data[field] < 0) throw new Error(`Invalid snapshot metric ${field}.`);
  if (!Number.isFinite(Date.parse(data.updatedAt))) throw new Error('Invalid snapshot timestamp.');
}
export function validateSnapshot(snapshot) {
  if (snapshot.version !== 1) throw new Error('Unsupported profile snapshot version.');
  numberFields(snapshot.activity,['commits','currentStreak','longestStreak','yearContributions']);
  numberFields(snapshot.public,['publicRepos','followers']);
  numberFields(snapshot.push,['additions','deletions','commits','mergesExcluded']);
  if (snapshot.activity.currentStreak > snapshot.activity.longestStreak) throw new Error('Current streak exceeds longest streak.');
}
function renderFocus(projects) {
  const out = ['Selected projects, not a claim that all are under daily development. Stars, language, archive status and last push are GitHub metadata from the public snapshot.',''];
  for (const group of new Set(projects.map(project=>project.group))) {
    out.push(`### ${group}`, '', '| Repository | What it does | GitHub metadata |','|---|---|---|');
    for (const project of projects.filter(item=>item.group===group)) {
      const link=project.status==='unverified'?project.name:`[${project.name}](${project.url})`;
      const meta=project.status==='unverified'?'Public access unverified':`${project.archived?'Archived':'Not archived'} · ${project.language || 'Language not specified'} · ★ ${project.stars} · ${project.pushedAt.slice(0,10)}`;
      out.push(`| ${safeText(link)} | ${safeText(project.en)} | ${safeText(meta)} |`);
    }
    out.push('');
  }
  return out.join('\n');
}
function metricText(snapshot, counts, estimate) {
  return [
    '## Snapshot and measurement scope',
    '',
    `- Public snapshot: ${snapshot.public.updatedAt}; ${snapshot.public.publicRepos} public repositories, ${snapshot.public.followers} followers (GitHub user API).`,
    `- Curated entries: ${counts.entries}; ${counts.owned} owned-account entries, ${counts.external} external entries; ${counts.public} currently verified public entries, ${counts.unverified} historical entries; ${counts.categories} categories.`,
    `- Active-focus count: ${counts.active} selected public, non-archived repositories; not evidence of ongoing daily development.`,
    `- Activity snapshot: ${snapshot.activity.updatedAt} (UTC); ${fmt(snapshot.activity.commits)} commit contributions, current streak ${snapshot.activity.currentStreak} days, longest streak ${snapshot.activity.longestStreak} days, ${fmt(snapshot.activity.yearContributions)} contributions in that snapshot's calendar year.`,
    `- Last completed line scan: ${snapshot.push.updatedAt}; ${fmt(snapshot.push.additions)} added, ${fmt(snapshot.push.deletions)} deleted, ${fmt(estimate.changedLines)} changed lines; ${fmt(snapshot.push.commits)} non-merge commits scanned, ${fmt(snapshot.push.mergesExcluded)} merges excluded.`,
    `- Illustrative tokens: ${fmt(estimate.estimatedSessionTokens)} (${fmt(estimate.estimatedInputTokens)} input + ${fmt(estimate.estimatedOutputTokens)} output); ${estimate.tokensPerChangedLine} tokens/changed line × ${estimate.sessionMultiplier} session factor. Not measured usage or actual spending. Commit search covers GitHub-indexed matching authored commits, not every push event.`,
    `- API rate scenarios (reviewed ${estimate.pricingCheckedOn}): ${Object.entries(estimate.models).map(([name,rate])=>`${name} $${rate.estimatedCostUsd.toFixed(2)} ($${rate.inputUsdPerMillion}/M input, $${rate.outputUsdPerMillion}/M output)`).join('; ')}.`,
  ].join('\n');
}
function renderLlms(projects, metric) {
  const out = ['# Mamdouh Aboammar','',
    '> Chief of the Deterministic Tribe · Product Architecture in training. Marketing and business background; learning engineering by building, documenting, testing and maintaining software in public.','',
    '## PrePilot','',
    'Founder of [PrePilot](https://app.prepilot-system-agency.space/), marketing workflows for teams working with ChatGPT and Claude in Arabic and English.','',
    '## How I can help your team','',
    'Product research and PRDs, technical documentation, issue discovery and bounded pull requests, acceptance and test design, AI-assisted workflows, cost and context discipline. Available for freelance, full-time and part-time opportunities across Egypt, Saudi Arabia, UAE and the GCC.','',
    'إزاي أقدر أفيد فريقك: Product Research، PRDs، التوثيق، مراجعة المتطلبات، الاختبارات، وتحويل احتياجات الشغل لمهام قابلة للتحقق.','',
    '## Highlighted repositories',''];
  for (const project of projects) out.push(`- ${project.status==='unverified'?project.name:`[${project.name}](${project.url})`} · ${project.group}: ${project.en}${project.status==='archived'?' (archived)':project.status==='unverified'?' (public access unverified)':` (GitHub: ${project.language || 'language not specified'}, ${project.stars} stars, last push ${project.pushedAt.slice(0,10)})`}`);
  out.push('',metric,'','## Portfolio and documentation','',
    '- [Full catalog](https://github.com/imMamdouhaboammar/imMamdouhaboammar/blob/main/REPOSITORIES.md)',
    '- [English portfolio](https://immamdouhaboammar.github.io/imMamdouhaboammar/portfolio/)',
    '- [Arabic portfolio](https://immamdouhaboammar.github.io/imMamdouhaboammar/portfolio/ar/)',
    '- [Extended knowledge base](https://immamdouhaboammar.github.io/imMamdouhaboammar/llms-full.txt)',
    '- [GitHub](https://github.com/imMamdouhaboammar) · [LinkedIn](https://www.linkedin.com/in/mamdouh-aboammar/) · [Personal site](https://mamdouhaboammar.com/) · Email: mamdouhfces1997@gmail.com');
  return out.join('\n')+'\n';
}
function renderIndexStats(c) {
  const metrics = [['ALL',c.entries,'entries','Curated entries'],['FEATURED',c.featured,'projects','Public flagships'],['PUBLIC',c.public,'public','Verified public entries'],['PRIVATE',c.unverified,'historical','Public access unverified'],['DOMAINS',c.categories,'domains','Specialized categories'],['UPDATED',c.active,'selected','Non-archived focus']];
  return metrics.map(([filter,value,unit,label])=>`      <button class="metric-card" data-metric-filter="${filter}" aria-label="${label}: ${value}">\n        <div class="metric-number">${value} <span class="sub">${unit}</span></div>\n        <div class="metric-label">${label}</div>\n      </button>`).join('\n');
}

export function generateProfileFiles({snapshot,rows,focus,username,readme,index}) {
  validateSnapshot(snapshot);
  const counts=catalogCounts(rows,username);
  const byUrl=new Map(rows.map(row=>[row.url.toLowerCase(),row]));
  const projects=focusWithStatus(focus,rows).map(project=>{
    const row=byUrl.get(project.url.toLowerCase());
    if (project.status==='unverified') return project;
    return {...project, url:row.url, stars:row.stars, language:row.language, archived:row.archived, pushedAt:row.pushedAt};
  });
  const estimate=estimatePushonomics(snapshot.push);
  const next={...snapshot,catalog:counts,projects};
  const metric=metricText(snapshot,counts,estimate);
  const hero=`**Start here:** ${projects.filter(project=>project.status==='active' && ['whatsapp-agent','motion-graphics-skills','chatgpt-codex-plugin-autopilot','nope'].includes(project.slug)).map(project=>`[${project.name}](${project.url})`).join(' · ')}\n\n${counts.entries} curated entries · ${counts.active} selected non-archived projects · ${snapshot.public.publicRepos} owned public repositories\n\n<sub>Public snapshot: ${snapshot.public.updatedAt}</sub>`;
  let updated=replaceManagedBlock(readme,'profile-hero',hero);
  updated=replaceManagedBlock(updated,'profile-focus',renderFocus(projects));
  updated=replaceManagedBlock(updated,'profile-metrics',renderProfileMetricsBlock({...snapshot.activity,...snapshot.public,updatedAt:snapshot.activity.updatedAt,publicUpdatedAt:snapshot.public.updatedAt}));
  updated=replaceManagedBlock(updated,'pushonomics',renderPushonomicsBlock({...estimate,commitsScanned:snapshot.push.commits,mergesExcluded:snapshot.push.mergesExcluded,updatedAt:snapshot.push.updatedAt}));
  const catalog=renderCatalog(rows,counts,snapshot.public)+'\n'+metric+'\n';
  const llms=renderLlms(projects,metric);
  return new Map([
    ['README.md',updated], ['REPOSITORIES.md',catalog], ['llms.txt',llms], ['llms-full.txt',llms+'\n---\n\n'+catalog],
    ['assets/portfolio/repos-data.js',renderCatalogData(rows)],
    ['index.html',replaceManagedBlock(index,'catalog-summary',renderIndexStats(counts))],
    ['readme-system/generated/profile-snapshot.json',JSON.stringify(next,null,2)+'\n'],
  ]);
}
