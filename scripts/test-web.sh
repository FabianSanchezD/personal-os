#!/bin/sh
# Bundles and runs the tests of web/src/lib.
set -e
cd "$(dirname "$0")/.."
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
npx esbuild web/test/*.test.ts --bundle --platform=node --format=esm --outdir="$out" --out-extension:.js=.mjs --log-level=warning \
  --banner:js='globalThis.window ??= globalThis; globalThis.location ??= { protocol: "http:" };'
node --test "$out"/*.mjs
