#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# DB・依存の変更を単なる起動から分離する。volume削除・seedは行わない。
case "${1:-}" in
  build) docker compose build backend frontend ;;
  install)
    docker compose run --rm --no-deps backend bundle install
    docker compose run --rm --no-deps frontend pnpm install --frozen-lockfile --store-dir /pnpm/store
    ;;
  up) docker compose up -d --no-build ;;
  migrate)
    echo "開発DBの接続先確認とバックアップ後、COLETTE_CONFIRM_DEV_MIGRATION=1で実行してください。" >&2
    [[ "${COLETTE_CONFIRM_DEV_MIGRATION:-}" == "1" ]] || exit 2
    docker compose run --rm --no-deps -e RAILS_ENV=development backend bundle exec rails runner 'abort "development DB only" unless Rails.env.development? && ActiveRecord::Base.connection_db_config.database == "backend_development"; puts ActiveRecord::Base.connection_db_config.database'
    docker compose run --rm --no-deps -e RAILS_ENV=development backend bundle exec rails db:migrate
    ;;
  *) echo "usage: bash scripts/dev.sh [build|install|up|migrate]" >&2; exit 2 ;;
esac
