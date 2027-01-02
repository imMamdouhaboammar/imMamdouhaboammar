#!/usr/bin/env bash
set -euo pipefail
[[ "${GITHUB_REF_TYPE:-}" == branch ]] || { echo "Ref must be a branch"; exit 1; }
files=(README.md REPOSITORIES.md llms.txt llms-full.txt index.html assets/portfolio/repos-data.js portfolio/index.html portfolio/ar/index.html readme-system/generated/push-lines.json readme-system/generated/profile-snapshot.json)
if git diff --quiet -- "${files[@]}"; then
  echo "Profile snapshot unchanged."
  exit 0
fi
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add -- "${files[@]}"
git commit -m "$1"
# Never rebase a snapshot over concurrent changes to the curated inputs.
git push origin "HEAD:${GITHUB_REF_NAME:?Missing target ref}"
