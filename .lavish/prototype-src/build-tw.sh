#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
export NODE_PATH="${MEETSCRIPT_NODE_MODULES:-$HOME/.hermes/hermes-agent/node_modules}"
esbuild="$NODE_PATH/.bin/esbuild"
"$esbuild" tw/entry.mjs --bundle --format=iife --minify --legal-comments=none --target=es2020 --log-level=warning --outfile=tw/bundle.js
"$esbuild" landing-motion.js --bundle --jsx=automatic --loader:.jsx=jsx --format=iife --minify --define:process.env.NODE_ENV='"production"' --legal-comments=none --target=es2020 --log-level=warning --outfile=motion/landing-motion.bundle.js
node build.mjs
