function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatNumber(value) {
  return new Intl.NumberFormat('en-US').format(Number(value || 0));
}

function formatUsd(value) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
}

const PROJECT_BADGES = 'https://raw.githubusercontent.com/imMamdouhaboammar/imMamdouhaboammar/main/assets/profile/project-badges.svg';

export function renderProjectBlock({ project, bullets }) {
  const keywords = (project.keywords || []).map(escapeHtml).join(' · ');
  const bulletHtml = bullets.map((bullet) => `      <li>${escapeHtml(bullet)}</li>`).join('\n');
  const logo = escapeHtml(project.logo);
  const name = escapeHtml(project.name);

  return `<details open>
  <summary><strong>Problem to project: Why I built ${name}</strong></summary>
  <br />
  <p align="center"><img src="${PROJECT_BADGES}" width="488" alt="Real friction, building in public, daily pulse" /></p>
  <table>
    <tr>
      <td width="104" align="center" valign="middle"><img src="${logo}" width="76" alt="${name} repository mark" /></td>
      <td valign="middle"><strong>${name}</strong><br />${escapeHtml(project.description || project.goal)}</td>
    </tr>
  </table>
  <table>
    <tr>
      <td width="50%" valign="top"><strong>Recurring problem</strong><br />${escapeHtml(project.problem)}</td>
      <td width="50%" valign="top"><strong>Practical goal</strong><br />${escapeHtml(project.goal)}</td>
    </tr>
    <tr>
      <td width="50%" valign="top"><strong>Built for</strong><br />${escapeHtml(project.audience)}</td>
      <td width="50%" valign="top"><strong>Search terms</strong><br />${keywords}</td>
    </tr>
  </table>
  <p><strong>Daily build pulse</strong></p>
  <ul>
${bulletHtml}
  </ul>
</details>`;
}

export function renderProfileMetricsBlock({ commits, currentStreak, longestStreak, yearContributions, publicRepos, followers, updatedAt, publicUpdatedAt = updatedAt }) {
  const snapshotDate = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(updatedAt));
  return `<div align="center">
  <table>
    <tr>
      <td align="center" width="25%"><strong>${formatNumber(commits)}</strong><br /><sub>Commit contributions</sub></td>
      <td align="center" width="25%"><strong>${formatNumber(currentStreak)} days</strong><br /><sub>Current streak</sub></td>
      <td align="center" width="25%"><strong>${formatNumber(longestStreak)} days</strong><br /><sub>Longest streak</sub></td>
      <td align="center" width="25%"><strong>${formatNumber(yearContributions)}</strong><br /><sub>Contributions this year</sub></td>
    </tr>
  </table>
  <table>
    <tr>
      <td align="center" width="50%"><strong>${formatNumber(publicRepos)}</strong><br /><sub>Public repositories</sub></td>
      <td align="center" width="50%"><strong>${formatNumber(followers)}</strong><br /><sub>Followers</sub></td>
    </tr>
  </table>
  <p><sub>Activity snapshot: ${escapeHtml(snapshotDate)} UTC (${escapeHtml(updatedAt)}) · Public counts snapshot: ${escapeHtml(publicUpdatedAt)} · Contribution metrics reflect token-visible history</sub></p>
</div>`;
}

export function renderPushonomicsBlock({
  additions,
  deletions,
  changedLines,
  estimatedInputTokens,
  estimatedOutputTokens,
  estimatedSessionTokens,
  tokensPerChangedLine,
  sessionMultiplier,
  models,
  commitsScanned,
  mergesExcluded,
  updatedAt,
  pricingCheckedOn,
  pricingBasis,
}) {
  const modelCells = Object.entries(models).map(([name, rate]) =>
    `      <td align="center"><strong>${escapeHtml(name)}</strong><br />${formatUsd(rate.estimatedCostUsd)}<br /><sub>${formatUsd(rate.inputUsdPerMillion)}/M input · ${formatUsd(rate.outputUsdPerMillion)}/M output</sub></td>`).join('\n');

  const footnote = [
    `${formatNumber(commitsScanned)} commits scanned`,
    `${formatNumber(mergesExcluded)} merges excluded`,
    `${formatNumber(estimatedInputTokens)} input + ${formatNumber(estimatedOutputTokens)} output tokens`,
    `${escapeHtml(String(tokensPerChangedLine))} tokens per changed line`,
    `${escapeHtml(String(sessionMultiplier))}x session factor`,
    `estimate, not an invoice; GitHub-indexed authored commits, not every push event`,
  ].join(' · ');

  return `<details open>
  <summary><strong>Pushonomics: Every line has a token tab</strong></summary>
  <br />
  <p><sub>I keep a tab on what agent-assisted building costs, because the bill is part of the engineering decision.</sub></p>
  <table>
    <tr>
      <td width="25%" align="center"><strong>${formatNumber(additions)}</strong><br /><sub>Lines added</sub></td>
      <td width="25%" align="center"><strong>${formatNumber(deletions)}</strong><br /><sub>Lines deleted</sub></td>
      <td width="25%" align="center"><strong>${formatNumber(changedLines)}</strong><br /><sub>Lines changed</sub></td>
      <td width="25%" align="center"><strong>${formatNumber(estimatedSessionTokens)}</strong><br /><sub>Estimated tokens</sub></td>
    </tr>
  </table>
  <table>
    <tr>
${modelCells}
    </tr>
  </table>
  <p align="center"><strong>Estimate model:</strong> ${footnote}</p>
  <p align="center"><sub>Line scan: ${escapeHtml(updatedAt || 'not recorded')} · Rates reviewed: ${escapeHtml(pricingCheckedOn || 'not recorded')} · ${escapeHtml(pricingBasis || 'Illustrative API rates')}</sub></p>
</details>`;
}
