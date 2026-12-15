#!/usr/bin/env bash
set -euo pipefail
version="${1:?Expected a package version}"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
mkdir -p dist
stage="$(mktemp -d "$PWD/dist/bundle.XXXXXXXX")"
trap 'rm -rf "$stage"' EXIT
packages="$stage/gonja-packages"
mkdir -p "$packages"
for manifest in packages/*/package.json; do
  jq -e '.private != true' "$manifest" >/dev/null || continue
  pnpm --dir "$(dirname "$manifest")" pack --pack-destination "$packages" >/dev/null
  file="gonja-$(basename "$(dirname "$manifest")")-$version.tgz"
  echo "Verifying $file"
  tar -tzf "$packages/$file" > "$stage/contents"
  if grep -Ev '^package/(README\.md|package\.json|LICENSE|NOTICE|dist/.*)$' "$stage/contents" ||
    grep -E '(/(src|tests?)/|\.map$|\.(spec|test)\.)' "$stage/contents"; then
    echo "Unexpected files in $file" >&2
    exit 1
  fi
  for entry in README.md dist/LICENSE dist/NOTICE dist/index.js dist/index.d.ts; do
    grep -Fxq "package/$entry" "$stage/contents"
  done
  tar -xOzf "$packages/$file" package/dist/LICENSE | cmp - LICENSE
  tar -xOzf "$packages/$file" package/dist/NOTICE | cmp - NOTICE
  if [[ "$manifest" == packages/ui/package.json ]]; then
    tar -xOzf "$packages/$file" package/dist/payload.css | cmp - packages/ui/src/payload.css
    grep -Fxq package/dist/pdfjs-LICENSE "$stage/contents"
  fi
done
cp LICENSE NOTICE README.md CHANGELOG.md docs/INSTALL.md "$packages/"
(
  cd "$packages"
  sha256sum ./*.tgz > SHA256SUMS
  cd ..
  zip -qr "gonja-v$version.zip" gonja-packages
  sha256sum "gonja-v$version.zip" > SHA256SUMS
  cat gonja-packages/SHA256SUMS >> SHA256SUMS
)
node --input-type=module -e '
  import { verifyArchives } from "./scripts/publish-npm.mjs"
  verifyArchives(process.argv[1], process.argv[2])
' "$version" "$packages"
rm -rf dist/release
mkdir dist/release
cp "$stage/gonja-v$version.zip" "$stage/SHA256SUMS" "$packages/"*.tgz dist/release/
