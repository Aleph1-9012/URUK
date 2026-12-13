#!/bin/sh
set -eu

if [ "${URUK_DRAFTS:-}" = 1 ]; then
  echo "Refusing to publish drafts." >&2
  exit 1
fi

# Workers Builds may check out a single commit without configuring a remote.
if [ "$(git rev-parse --is-shallow-repository)" = true ]; then
  remote=origin
  if ! git remote get-url origin >/dev/null 2>&1; then
    remote=https://github.com/Aleph1-9012/URUK.git
  fi
  git fetch --no-tags --unshallow "$remote" "$(git rev-parse HEAD)"
fi

if [ "$(git rev-parse --is-shallow-repository)" != false ]; then
  echo "Production needs full Git history for publication and modification dates." >&2
  exit 1
fi

bun run build
bun run check:seo --require-dates
