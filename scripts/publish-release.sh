#!/usr/bin/env bash
set -euo pipefail
version="${1:?Expected a package version}"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$GITHUB_REF" == refs/heads/main && "$GITHUB_ACTIONS" == true ]]
tag="v$version"
gh auth setup-git
export GIT_AUTHOR_NAME='github-actions[bot]' GIT_COMMITTER_NAME='github-actions[bot]'
export GIT_AUTHOR_EMAIL='41898282+github-actions[bot]@users.noreply.github.com'
export GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"
git fetch origin main --tags
if git show-ref --verify --quiet "refs/tags/$tag"; then
  # A retry may resume the same release after Git accepted the push but an upload failed.
  [[ "$(git rev-parse "$tag^")" == "$GITHUB_SHA" ]]
  [[ "$(git log -1 --format=%s "$tag")" == "chore(release): $tag" ]]
  git diff --exit-code "$tag" -- packages/*/package.json
  git show "$tag:CHANGELOG.md" > CHANGELOG.md
else
  [[ "$(git rev-parse FETCH_HEAD)" == "$GITHUB_SHA" ]]
  git add CHANGELOG.md packages/*/package.json
  git commit -m "chore(release): $tag"
  git tag -a "$tag" -m "Gonja $tag"
  git push --atomic origin HEAD:refs/heads/main "refs/tags/$tag"
fi

if draft="$(gh release view "$tag" --json isDraft --jq .isDraft)"; then
  if [[ "$draft" == false ]]; then
    # A rebuild can produce a different ZIP timestamp. Pin the original assets on retries.
    gh release download "$tag" --pattern SHA256SUMS --dir dist/release --clobber
    echo "$tag is already published."
    exit 0
  fi
else
  gh release create "$tag" --verify-tag --title "Gonja $tag" --notes-file dist/release-notes.md --draft
fi
gh release upload "$tag" dist/release/*-"$version".tgz "dist/release/gonja-$tag.zip" dist/release/SHA256SUMS --clobber
gh release edit "$tag" --draft=false --latest
