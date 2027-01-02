# README Intelligence System

This directory powers the managed project cards and aggregate contribution metrics used across Mamdouh Aboammar's public GitHub repositories.

## What it does

- Explains the recurring real-world problem behind each project.
- Produces a three-to-five point public activity summary.
- Uses the OpenAI Responses API only when an optional key is available.
- Falls back to deterministic wording when AI is unavailable.
- Counts GitHub-recognized commit contributions across yearly windows.
- Calculates current and longest streaks from commits, pull requests, issues, and reviews.
- Refreshes public repository and follower counts and the selected catalog from GitHub’s public API. Activity, public metadata and the last completed line scan each keep their own honest UTC snapshot.
- Never writes private repository names or private activity details.

## Required profile secret

Create a repository secret named `PROFILE_METRICS_TOKEN` in the profile repository. Use a token owned by `imMamdouhaboammar` that can read the private repositories whose aggregate contributions should count. For a classic personal access token, `repo` plus `read:user` provides the required private repository and contribution visibility. Authorize the token for organization SSO where applicable.

Do not paste the token into a workflow file, README, issue, pull request, or command history.

## Optional project secret

Each project may define `OPENAI_API_KEY`. When absent, the workflow still succeeds with the tested deterministic summarizer. The AI prompt contains only public activity from the target public repository.

## Managed markers

Project repositories must contain exactly one pair:

```html
<!-- project-story:start -->
<!-- project-story:end -->
```

The profile README must contain exactly one pair:

```html
<!-- profile-metrics:start -->
<!-- profile-metrics:end -->
```

The updater refuses to write when markers are missing, duplicated, or reversed.

## Local verification and publishing

Run from the repository root (Node 22+ and Bun):

```bash
bun install --frozen-lockfile
bun test
node --test readme-system/test/*.test.mjs
node readme-system/update-profile.mjs --check
node portfolio/build.mjs
git diff --exit-code -- portfolio/index.html portfolio/ar/index.html
```

The public-only mode needs no GitHub token. It updates public metadata and the curated catalog, preserving the authentic activity and Pushonomics snapshot dates rather than treating historical values as fresh:

```bash
node readme-system/update-profile.mjs --public-only --dry-run
node readme-system/update-profile.mjs --public-only
node portfolio/build.mjs
```

For the full scan, using the owner’s authorized GitHub token:

```bash
PROFILE_METRICS_TOKEN="$(gh auth token)" node readme-system/update-profile.mjs --dry-run
PROFILE_METRICS_TOKEN="$(gh auth token)" node readme-system/update-profile.mjs
node portfolio/build.mjs
```

Do not run the full mode with a different account or a token that cannot see the intended private contribution history. The authenticated scan publishes only numeric aggregates; GitHub indexing and token visibility limit coverage. Search uses author and committer-date; incomplete ranges split down to whole seconds. A partial response or invalid commit statistic fails the run before output is written. Retry only confirmed rate limits, honor GitHub reset/Retry-After, and use a bounded wait budget. Completed historical years are cached for up to 30 days; the current year is always scanned. The workflow publishes verified activity/public metadata first using `--activity-only`, then publishes a completed line scan using `--push-only`. If the scan fails, the workflow remains failed and the existing line-scan timestamp and counts are retained; activity does not have to wait for commit-search indexing. The scanner paginates only when all page counts match the reported total; any incomplete or duplicated range is discarded and split by inclusive UTC seconds. The workflow allows up to 120 minutes for the initial historical scan. The v1 cache is not reused as a completed historical year after the migration to v2. No old cache is labeled as a current scan.

Canonical inputs:

- `focus.json`: editorial selection and ordering of highlighted projects. Public metadata is fetched, never inferred.
- `assets/portfolio/repos-data.js`: curated historical records, plus publicly verified metadata from the last refresh. Historical non-publicly-verified entries are preserved and explicitly identified; no current private metadata is fetched.
- `generated/profile-snapshot.json`: separate verified public snapshot, activity snapshot, line scan and derived catalog counts.
- `model-pricing.json`: carefully labeled, dated standard list-rate scenarios with official sources; not actual model usage, costs, or a live pricing feed.

The script owns the README managed blocks, catalog, both LLM files, website catalog summary and snapshot. `--check` rebuilds those projections in memory and fails on drift without requiring a token or doing network requests. The portfolio generator reads the same snapshot, not independent hardcoded numbers.
