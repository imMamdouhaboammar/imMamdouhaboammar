const API_ROOT = 'https://api.github.com';

// https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
export function rateLimitDelay({status,headers,message,attempt,now=Date.now()}) {
  if (![403,429].includes(status)) return null;
  const retryAfter=headers.get('retry-after');
  const retryMs=retryAfter!==null && Number.isFinite(Number(retryAfter)) && Number(retryAfter)>=0 ? Math.max(1000,Number(retryAfter)*1000) : null;
  if (headers.get('x-ratelimit-remaining') === '0') {
    const reset=Number(headers.get('x-ratelimit-reset'));
    const resetMs=Number.isFinite(reset) && reset*1000>now ? reset*1000-now+1000 : 60_000;
    return Math.max(retryMs ?? 0,resetMs);
  }
  if (retryMs!==null) return retryMs;
  if (status===429 || /rate limit|abuse detection/i.test(message)) return 60_000 * 2**attempt;
  return null;
}

export async function githubRequest(path, {
  token,
  method = 'GET',
  body,
  accept = 'application/vnd.github+json',
  logLabel,
  fetcher = fetch,
  sleep = delay=>new Promise(resolve=>setTimeout(resolve,delay)),
} = {}) {
  const url = new URL(path, API_ROOT);
  if (url.origin !== API_ROOT) throw new Error('GitHub API request must stay on api.github.com.');
  const headers = {accept,'x-github-api-version':'2022-11-28','user-agent':'mamdouh-readme-intelligence'};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body) headers['content-type'] = 'application/json';
  const safeTarget = logLabel || (path.startsWith('http') ? 'GitHub resource' : path);
  for (let attempt=0;attempt<=2;attempt+=1) {
    const options={method,headers,signal:AbortSignal.timeout(60_000)};
    if (body) options.body=JSON.stringify(body);
    const response=await fetcher(url,options);
    if (response.ok) return response.json();
    const raw=await response.text();
    let message='';
    try {message=String(JSON.parse(raw).message ?? '');} catch { /* Non-JSON errors stay opaque. */ }
    const delay=rateLimitDelay({status:response.status,headers:response.headers,message,attempt});
    if (delay!==null && attempt<2 && delay<=300_000) {
      console.warn(`GitHub rate-limited ${safeTarget}; waiting ${Math.ceil(delay/1000)} seconds before bounded retry ${attempt+1}/2.`);
      await sleep(delay);
      continue;
    }
    const reason=delay!==null?' (rate-limit wait exhausted or exceeds 5 minutes)':'';
    const error=new Error(`GitHub API ${method} ${safeTarget} failed with HTTP ${response.status}${reason}`);
    error.status=response.status;
    throw error;
  }
  throw new Error('GitHub API retry budget exhausted.');
}

function asDate(value) {
  return value ? new Date(value) : new Date(0);
}

export async function collectPublicProfileStats({ username, token, request = githubRequest }) {
  const profile = await request(`/users/${encodeURIComponent(username)}`, { token });
  for (const field of ['public_repos', 'followers']) {
    if (!Number.isSafeInteger(profile?.[field]) || profile[field] < 0) {
      throw new Error(`GitHub profile response is missing a valid ${field} count.`);
    }
  }
  return { publicRepos: profile.public_repos, followers: profile.followers };
}

export async function collectRepositoryActivity({ repository, token, now = new Date(), primaryWindowDays = 1, fallbackWindowDays = 7 }) {
  const fallbackSince = new Date(now.getTime() - fallbackWindowDays * 86_400_000);
  const primarySince = new Date(now.getTime() - primaryWindowDays * 86_400_000);
  const encoded = encodeURIComponent(fallbackSince.toISOString());

  const [rawCommits, rawPulls, rawIssues, rawReleases] = await Promise.all([
    githubRequest(`/repos/${repository}/commits?since=${encoded}&per_page=100`, { token }),
    githubRequest(`/repos/${repository}/pulls?state=all&sort=updated&direction=desc&per_page=100`, { token }),
    githubRequest(`/repos/${repository}/issues?state=all&since=${encoded}&per_page=100`, { token }),
    githubRequest(`/repos/${repository}/releases?per_page=30`, { token }),
  ]);

  const commits = rawCommits
    .filter((item) => item.author?.type !== 'Bot' && !/\[bot\]/i.test(item.commit?.author?.name || ''))
    .map((item) => ({
      message: String(item.commit?.message || '').split('\n')[0],
      date: item.commit?.author?.date,
      sha: item.sha,
      url: item.html_url,
    }));
  const pullRequests = rawPulls.map((item) => ({
    number: item.number,
    title: item.title,
    state: item.merged_at ? 'merged' : item.state,
    updatedAt: item.updated_at,
    url: item.html_url,
  }));
  const issues = rawIssues
    .filter((item) => !item.pull_request)
    .map((item) => ({ number: item.number, title: item.title, state: item.state, updatedAt: item.updated_at, url: item.html_url }));
  const releases = rawReleases.map((item) => ({ tagName: item.tag_name, name: item.name, publishedAt: item.published_at, url: item.html_url }));

  const select = (since) => ({
    commits: commits.filter((item) => asDate(item.date) >= since),
    pullRequests: pullRequests.filter((item) => asDate(item.updatedAt) >= since),
    issues: issues.filter((item) => asDate(item.updatedAt) >= since),
    releases: releases.filter((item) => asDate(item.publishedAt) >= since),
  });
  const primary = select(primarySince);
  const primaryTotal = Object.values(primary).reduce((sum, items) => sum + items.length, 0);
  return primaryTotal > 0
    ? { ...primary, windowDays: primaryWindowDays }
    : { ...select(fallbackSince), windowDays: fallbackWindowDays };
}

const CONTRIBUTIONS_QUERY = `
query($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    contributionsCollection(from: $from, to: $to) {
      totalCommitContributions
      totalIssueContributions
      totalPullRequestContributions
      totalPullRequestReviewContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
  }
}`;

export async function collectContributionWindows({ username, token, now = new Date(), request = githubRequest }) {
  if (!token) throw new Error('PROFILE_METRICS_TOKEN is required.');
  const user = await request(`/users/${encodeURIComponent(username)}`, { token });
  const firstYear = new Date(user.created_at).getUTCFullYear();
  const lastYear = now.getUTCFullYear();
  if (!Number.isInteger(firstYear) || firstYear > lastYear) throw new Error('Invalid GitHub account creation date.');
  const windows = [];

  for (let year = firstYear; year <= lastYear; year += 1) {
    const from = new Date(Date.UTC(year, 0, 1));
    const endOfYear = new Date(Date.UTC(year + 1, 0, 1) - 1_000);
    const to = endOfYear < now ? endOfYear : now;
    const payload = await request('/graphql', {
      token,
      method: 'POST',
      logLabel: 'contribution collection',
      body: { query: CONTRIBUTIONS_QUERY, variables: { login: username, from: from.toISOString(), to: to.toISOString() } },
    });
    if (payload.errors?.length) throw new Error(`GitHub GraphQL contribution query failed for ${year}.`);
    const collection = payload.data?.user?.contributionsCollection;
    if (!collection) throw new Error(`No contribution collection returned for ${year}.`);
    for (const field of ['totalCommitContributions','totalIssueContributions','totalPullRequestContributions','totalPullRequestReviewContributions','restrictedContributionsCount']) {
      if (!Number.isSafeInteger(collection[field]) || collection[field] < 0) throw new Error(`Invalid contribution count: ${field} for ${year}.`);
    }
    const calendar = collection.contributionCalendar;
    if (!Number.isSafeInteger(calendar?.totalContributions) || calendar.totalContributions < 0 || !Array.isArray(calendar.weeks)) throw new Error(`Invalid contribution calendar for ${year}.`);
    const days = calendar.weeks.flatMap(week => week.contributionDays);
    if (days.some(day => !day || !/^\d{4}-\d{2}-\d{2}$/.test(day.date) || !Number.isSafeInteger(day.contributionCount) || day.contributionCount < 0)) throw new Error(`Invalid contribution day for ${year}.`);
    windows.push({
      year,
      commits: collection.totalCommitContributions,
      issues: collection.totalIssueContributions,
      pullRequests: collection.totalPullRequestContributions,
      reviews: collection.totalPullRequestReviewContributions,
      restricted: collection.restrictedContributionsCount,
      calendarTotal: calendar.totalContributions,
      days: days.filter(day => day.date >= from.toISOString().slice(0, 10) && day.date <= to.toISOString().slice(0, 10)),
    });
  }
  return windows;
}
