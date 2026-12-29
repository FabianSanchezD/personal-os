#!/bin/sh
# Builds the web app into the Rust binary and leaves only ./fabian-os behind.
# With the argument "web" it stops after web/dist (the Dockerfile compiles the server in another image).
set -e
cd "$(dirname "$0")/.."
[ -d node_modules ] || npm ci

rm -rf web/dist && mkdir -p web/dist && cp web/static/* web/dist/
npm run --silent check
npx tailwindcss -i web/src/app.css -o web/dist/app.css --minify
npx esbuild web/src/main.tsx --bundle --minify --format=esm --target=safari17,chrome120 --loader:.webp=dataurl \
  --define:process.env.NODE_ENV='"production"' --outfile=web/dist/app.js
# The binary carries these two compressed. -n leaves out the date, so equal code gives equal files.
gzip -9nf web/dist/app.js web/dist/app.css
[ "$1" != web ] || exit 0

(cd server && cargo build --release)
# Replacing the file (not writing into it) is safe while the old binary is running.
cp server/target/release/fabian-os fabian-os.new && mv fabian-os.new fabian-os

# Compiler leftovers take ~150 MB. KEEP=1 keeps them for faster rebuilds.
[ -n "$KEEP" ] || rm -rf server/target
ls -lh fabian-os
