#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# DB・依存の変更を単なる起動から分離する。volume削除・seedは行わない。
case "${1:-}" in
  build) docker compose build db backend frontend ;;
  install)
    docker compose run --rm --no-deps backend bundle install
    docker compose run --rm --no-deps frontend pnpm install --frozen-lockfile --store-dir /pnpm/store
    ;;
  up) docker compose up -d --no-build ;;
  migrate)
    echo "開発DBの接続先確認とバックアップ後、COLETTE_CONFIRM_DEV_MIGRATION=1で実行してください。" >&2
    [[ "${COLETTE_CONFIRM_DEV_MIGRATION:-}" == "1" ]] || exit 2
    docker compose run --rm --no-deps -e RAILS_ENV=development -e COLETTE_CONFIRM_DEV_MIGRATION=1 backend bundle exec rails runner bin/migrate-development.rb
    ;;
  *) echo "usage: bash scripts/dev.sh [build|install|up|migrate]" >&2; exit 2 ;;
esac
