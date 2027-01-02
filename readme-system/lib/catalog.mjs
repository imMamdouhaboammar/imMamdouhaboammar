import { githubRequest } from './github.mjs';

export function parseCatalog(source) {
  const prefix = 'window.REPOS_DATA = ';
  const start = source.indexOf(prefix);
  if (start < 0) throw new Error('Missing catalog data assignment.');
  const rows = JSON.parse(source.slice(start + prefix.length).trim().replace(/;$/, ''));
  if (!Array.isArray(rows) || rows.some(row => !row.name || !row.owner || !row.category || row.url.toLowerCase() !== `https://github.com/${row.owner}/${row.name}`.toLowerCase())) throw new Error('Invalid curated catalog row.');
  if (new Set(rows.map(row => row.url.toLowerCase())).size !== rows.length) throw new Error('Duplicate curated catalog repository.');
  return rows;
}

function validatePublicRepo(repo) {
  if (!repo || repo.private !== false || !repo.owner?.login || !repo.name || !Number.isSafeInteger(repo.id)
    || repo.full_name.toLowerCase() !== `${repo.owner.login}/${repo.name}`.toLowerCase()
    || repo.html_url.toLowerCase() !== `https://github.com/${repo.full_name}`.toLowerCase()
    || ![repo.stargazers_count,repo.forks_count].every(value=>Number.isSafeInteger(value) && value >= 0)
    || ![repo.archived,repo.fork].every(value=>[true,false].includes(value))
    || ![repo.created_at,repo.updated_at,repo.pushed_at].every(value=>Number.isFinite(Date.parse(value)))) throw new Error('Invalid public repository response.');
  return repo;
}

export async function collectPublicRepositories({ username, publicRepos, request = githubRequest }) {
  const rows = [];
  for (let page = 1; page <= Math.ceil(publicRepos / 100) + 1; page += 1) {
    const data = await request(`/users/${encodeURIComponent(username)}/repos?type=owner&per_page=100&page=${page}`);
    if (!Array.isArray(data)) throw new Error('Invalid public repository page.');
    for (const repo of data) {
      validatePublicRepo(repo);
      if (repo.owner.login.toLowerCase() !== username.toLowerCase()) throw new Error('Public repository owner mismatch.');
      rows.push(repo);
    }
    if (data.length < 100) break;
  }
  if (rows.length !== publicRepos || new Set(rows.map(row=>row.id)).size !== rows.length) throw new Error('Public repository count does not match unique owner listing.');
  return rows;
}

export async function collectExternalRepositories(urls, request = githubRequest) {
  const rows = [];
  for (const url of new Set(urls)) {
    const fullName = url.replace('https://github.com/', '');
    try {
      const repo = await request(`/repos/${fullName}`);
      if (repo?.private === false) rows.push(validatePublicRepo(repo));
    } catch (error) {
      if (error.status !== 404) throw error;
    }
  }
  return rows;
}

function applyPublic(row, repo, focus) {
  return {
    ...row, name:repo.name, owner:repo.owner.login, url:repo.html_url, private:false,
    visibility:'public', archived:repo.archived, fork:repo.fork,
    description:repo.description ?? 'No public description supplied.',
    language:repo.language ?? null, stars:repo.stargazers_count, forks:repo.forks_count,
    createdAt:repo.created_at, updatedAt:repo.updated_at, pushedAt:repo.pushed_at,
    previouslyFeatured:row.previouslyFeatured ?? row.isFeatured ?? false,
    isFeatured:Boolean(focus),
    activeFocus:Boolean(focus && !repo.archived),
  };
}

export function buildCatalog(existing, publicRepos, focus) {
  const publicMap = new Map(publicRepos.map(repo=>[repo.html_url.toLowerCase(),validatePublicRepo(repo)]));
  const selected = new Map(focus.map(item=>[item.url.toLowerCase(),item]));
  const rows = existing.map(row=>{
    const key = row.url.toLowerCase();
    const repo=publicMap.get(key);
    if (repo) return applyPublic(row,repo,selected.get(key));
    // This entry was already published. Retain its editorial history, not a claim of current private access.
    return {...row, previouslyFeatured:row.previouslyFeatured ?? row.isFeatured ?? false, isFeatured:false,visibility:'unverified',activeFocus:false,archived:null};
  });
  const recorded = new Set(rows.map(row=>row.url.toLowerCase()));
  for (const [key,item] of selected) {
    if (recorded.has(key)) continue;
    const repo = publicMap.get(key);
    if (!repo) throw new Error(`New focus repository is not publicly verified: ${item.slug}.`);
    if (!item.category) throw new Error(`Define a curated category for ${item.slug}.`);
    rows.push(applyPublic({category:item.category,isFeatured:true,funnyFact:'',whyCrafted:'',snippetsHistory:''},repo,item));
  }
  return rows;
}

export function catalogCounts(rows, username) {
  const publicRows=rows.filter(row=>row.visibility==='public');
  const owned=rows.filter(row=>row.owner.toLowerCase()===username.toLowerCase()).length;
  return {entries:rows.length,owned,external:rows.length-owned,public:publicRows.length,unverified:rows.length-publicRows.length,
    featured:publicRows.filter(row=>row.isFeatured).length,categories:new Set(rows.map(row=>row.category)).size,
    active:publicRows.filter(row=>row.activeFocus).length};
}

function md(text) {
  return String(text ?? '').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\n',' ').trim();
}

export function renderCatalog(rows, counts, snapshot) {
  const out = ['# Repositories catalog · Mamdouh Aboammar','',
    `> **${counts.entries} curated entries**: **${counts.owned}** owned-account entries and **${counts.external}** external-account entries. **${counts.public}** currently verified public catalog entries; **${counts.unverified}** historical entries not publicly verified. **${counts.categories}** categories. Selected catalog, not a count of all owned public repositories.`,
    `> GitHub account: **${snapshot.publicRepos} public repositories**, **${snapshot.followers} followers** · public metadata snapshot **${snapshot.updatedAt}** · **${counts.active} active-focus repositories** (selected, public and non-archived).`,
    '> Historical descriptions are retained from the previous catalog, not refreshed claims. No private repository API data is collected. Public metadata does not imply an open-source license, production readiness or active maintenance.','',
    '## Flagship projects',''];
  for (const row of rows.filter(item=>item.isFeatured && item.visibility==='public')) out.push(`- [${md(row.name)}](${row.url})${row.archived?' (archived)':''} — ${md(row.description)}`);
  for (const category of new Set(rows.map(row=>row.category))) {
    const items=rows.filter(row=>row.category===category);
    out.push('',`## ${category}`, '',`*${items.length} curated entries.*`);
    for (const row of items) {
      const available=row.visibility==='public';
      out.push('',`### ${available?`[${md(row.name)}](${row.url})`:md(row.name)}`,
        `- **Access & Tech:** ${available?`Public${row.archived?' · archived':''} | ${md(row.language || 'Not specified')} | ${row.stars} stars`:'Historical entry · current public access unverified'}`,
        `- **Description:** ${md(row.description)}`);
      if (row.funnyFact) out.push(`- **Wordplay:** ${md(row.funnyFact)}`);
      if (row.whyCrafted) out.push(`- **Original rationale:** ${md(row.whyCrafted)}`);
      if (row.snippetsHistory) out.push(`- **Historical notes:** ${md(row.snippetsHistory)}`);
    }
  }
  return out.join('\n')+'\n';
}

export function renderCatalogData(rows) {
  return '// Curated catalog; public metadata verified by readme-system/update-profile.mjs.\nwindow.REPOS_DATA = ' + JSON.stringify(rows,null,2) + ';\n';
}

export function focusWithStatus(focus, rows) {
  const byUrl = new Map(rows.map(row=>[row.url.toLowerCase(),row]));
  return focus.map(project=>{
    const row=byUrl.get(project.url.toLowerCase());
    return {...project,status:row?.visibility==='public'?(row.archived?'archived':'active'):'unverified'};
  });
}
