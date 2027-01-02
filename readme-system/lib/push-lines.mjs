import { githubRequest } from './github.mjs';

const MAX_SEARCH_RESULTS = 1000;
const SEARCH_PAGE_SIZE = 100;
const SEARCH_INTERVAL_MS = 4000;
const GRAPHQL_BATCH_SIZE = 100;

let lastSearchRequestAt = 0;

function toIso(date) {
  return new Date(date).toISOString();
}

function chunk(items, size) {
  const groups = [];
  for (let index = 0; index < items.length; index += size) {
    groups.push(items.slice(index, index + size));
  }
  return groups;
}

async function waitForSearchSlot() {
  const elapsed = Date.now() - lastSearchRequestAt;
  const delay = Math.max(0, SEARCH_INTERVAL_MS - elapsed);
  if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
  lastSearchRequestAt = Date.now();
}

async function searchCommitPage({ username, token, from, to, page }) {
  await waitForSearchSlot();
  const query = `author:${username} committer-date:${toIso(from)}..${toIso(to)}`;
  const result = await githubRequest(`/search/commits?q=${encodeURIComponent(query)}&sort=committer-date&order=asc&per_page=${SEARCH_PAGE_SIZE}&page=${page}`, {
    token,
    accept: 'application/vnd.github+json',
    logLabel: 'commit search',
  });
  if (!Array.isArray(result.items) || (result.incomplete_results===false && result.items.some(item=>{
    const date=Date.parse(item.commit?.committer?.date);
    return !Number.isFinite(date) || date < from.getTime() || date > to.getTime();
  }))) throw new Error('Commit search response contains a missing or out-of-range committer date.');
  return result;
}

function uniqueCommits(items) {
  return [...new Map(items.map((item) => [item.node_id || `${item.repository?.id || 'repo'}:${item.sha}`, item])).values()];
}

export async function searchCommitsInRange({ username, token, from, to, search = searchCommitPage }) {
  // GitHub commit search is second-granular. Divide inclusive ranges without gaps or overlaps.
  const firstSecond = Math.floor(from.getTime() / 1000);
  const lastSecond = Math.floor(to.getTime() / 1000);
  const range = { username, token, from: new Date(firstSecond * 1000), to: new Date(lastSecond * 1000) };
  if (!Number.isSafeInteger(firstSecond) || !Number.isSafeInteger(lastSecond) || firstSecond > lastSecond) throw new Error('Invalid commit search dates.');
  const first = await search({ ...range, page: 1 });
  if (!Number.isSafeInteger(first.total_count) || first.total_count < 0 || !Array.isArray(first.items)) throw new Error('Invalid commit search response.');
  const divide = async () => {
    if (firstSecond === lastSecond) throw new Error('Commit search range cannot split further; refusing partial results.');
    const split = Math.floor((firstSecond + lastSecond) / 2);
    const left = await searchCommitsInRange({ ...range, to: new Date(split * 1000), search });
    const right = await searchCommitsInRange({ ...range, from: new Date((split + 1) * 1000), search });
    const leftIds = new Set(left.map(item=>item.node_id));
    if (right.some(item=>leftIds.has(item.node_id))) throw new Error('Commit search returned overlapping commits across disjoint date ranges.');
    return [...left, ...right];
  };
  // Stable pagination is faster than splitting every 100-result range. If the
  // index changes between pages, discard that range entirely and subdivide.
  if (first.incomplete_results!==false || first.total_count > MAX_SEARCH_RESULTS) return divide();
  if (first.items.length !== Math.min(SEARCH_PAGE_SIZE,first.total_count)) {
    if (firstSecond < lastSecond) return divide();
    throw new Error('GitHub commit search count did not match first page.');
  }

  const items = [...first.items];
  const pageCount = Math.ceil(first.total_count / SEARCH_PAGE_SIZE);
  for (let page = 2; page <= pageCount; page += 1) {
    const result = await search({ ...range, page });
    if (result.incomplete_results!==false || result.total_count !== first.total_count || !Array.isArray(result.items)
      || result.items.length !== Math.min(SEARCH_PAGE_SIZE, first.total_count - (page - 1) * SEARCH_PAGE_SIZE)) {
      return divide();
    }
    items.push(...result.items);
  }
  if (items.length !== first.total_count) {
    if (firstSecond < lastSecond) return divide();
    throw new Error('GitHub commit search count did not match.');
  }
  if (items.some(item=>!item.node_id || !item.sha)) throw new Error('GitHub commit search node IDs did not match.');
  const locations = new Set(items.map(item=>`${item.repository?.id || 'repo'}:${item.sha}`));
  if (locations.size !== items.length) return divide();
  return uniqueCommits(items);
}

export function validateCommitStats(commits, nodes) {
  if (!Array.isArray(nodes) || nodes.length !== commits.length) throw new Error('GitHub commit stats count mismatch.');
  return nodes.map((node,index) => {
    if (!node || node.oid !== commits[index].sha) throw new Error('GitHub commit stats identity mismatch.');
    for (const [field,value] of [['additions',node.additions],['deletions',node.deletions],['parent count',node.parents?.totalCount]]) {
      if (!Number.isSafeInteger(value) || value < 0) throw new Error(`Invalid commit stats ${field}.`);
    }
    return node;
  });
}

const COMMIT_STATS_QUERY = `
query($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on Commit {
      oid
      additions
      deletions
      parents(first: 2) { totalCount }
    }
  }
}`;

async function collectCommitStats({ commits, token }) {
  const stats = [];
  for (const group of chunk(commits, GRAPHQL_BATCH_SIZE)) {
    const ids = group.map((item) => item.node_id).filter(Boolean);
    if (ids.length !== group.length) {
      throw new Error('GitHub commit search omitted one or more commit node IDs.');
    }
    const payload = await githubRequest('/graphql', {
      token,
      method: 'POST',
      body: { query: COMMIT_STATS_QUERY, variables: { ids } },
      logLabel: 'commit stats batch',
    });
    if (payload.errors?.length) {
      throw new Error(`GitHub commit stats query failed; refusing incomplete statistics.`);
    }
    stats.push(...validateCommitStats(group, payload.data?.nodes));
  }
  return stats;
}

async function scanYear({ username, token, year, now }) {
  const from = new Date(Date.UTC(year, 0, 1));
  const endOfYear = new Date(Date.UTC(year + 1, 0, 1) - 1000);
  const to = endOfYear < now ? endOfYear : now;
  const commits = await searchCommitsInRange({ username, token, from, to });
  const details = await collectCommitStats({ commits, token });

  let additions = 0;
  let deletions = 0;
  let countedCommits = 0;
  let mergesExcluded = 0;

  for (const detail of details) {
    if (detail.parents.totalCount > 1) {
      mergesExcluded += 1;
      continue;
    }
    additions += detail.additions;
    deletions += detail.deletions;
    countedCommits += 1;
  }

  return {
    year,
    additions,
    deletions,
    commits: countedCommits,
    mergesExcluded,
    complete: year < now.getUTCFullYear(),
    scannedThrough: now.toISOString(),
  };
}

export async function collectPushedLineWindows({
  username,
  token,
  now = new Date(),
  cache = { version: 1, years: {} },
} = {}) {
  if (!username) throw new Error('A GitHub username is required for pushed line metrics.');
  if (!token) throw new Error('PROFILE_METRICS_TOKEN is required for pushed line metrics.');

  const user = await githubRequest(`/users/${username}`, { token, logLabel: 'profile lookup' });
  const firstYear = new Date(user.created_at).getUTCFullYear();
  const lastYear = now.getUTCFullYear();
  if (!Number.isInteger(firstYear) || firstYear > lastYear) throw new Error('Invalid GitHub account creation date.');
  const windows = [];

  for (let year = firstYear; year <= lastYear; year += 1) {
    const cached = cache?.years?.[String(year)];
    if (cache.version === 2 && cache.username === username && year < lastYear && cached?.complete && cached.year === year && Number.isFinite(Date.parse(cached.scannedThrough)) && now.getTime()-Date.parse(cached.scannedThrough)>=0 && now.getTime()-Date.parse(cached.scannedThrough)<=30*86_400_000 && [cached.additions,cached.deletions,cached.commits,cached.mergesExcluded].every(value=>Number.isSafeInteger(value) && value >= 0)) {
      windows.push({ ...cached, year });
      continue;
    }
    const window=await scanYear({ username, token, year, now });
    console.log(`Completed line scan for ${year}: ${window.commits} non-merge commits, ${window.mergesExcluded} merges excluded.`);
    windows.push(window);
  }

  return {
    windows,
    cache: {
      version: 2,
      username,
      updatedAt: now.toISOString(),
      years: Object.fromEntries(windows.map((window) => [String(window.year), window])),
    },
  };
}
