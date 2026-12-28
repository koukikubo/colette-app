#!/bin/sh
set -eu
# 依存導入は明示的なinstallに限定し、通常起動では既存の依存を使う。
node -e 'if (process.versions.node !== "22.23.4") throw new Error("Node 22.23.4 required; rebuild the development image")'
expected="$(node -p 'require("./package.json").packageManager.split("@").pop()')"
if [ "$(pnpm --version)" != "$expected" ] || [ ! -x node_modules/.bin/next ]; then
  echo "Dependencies or pnpm version mismatch. Run bash scripts/dev.sh build and install." >&2
  exit 1
fi
exec pnpm run dev --hostname 0.0.0.0
