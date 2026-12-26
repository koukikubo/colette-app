# 開発環境と検証コマンド

## 通常起動と環境準備の分離（#272）

通常起動は `bash scripts/dev.sh up`。依存導入・DB準備・seed・migrationは起動時に実行しない。Ruby/Node/pnpm不一致や依存不足は停止して準備方法を表示する。

- イメージ更新：`bash scripts/dev.sh build`（Ruby/Nodeは設定・CIと一致させる。backendはlibvipsも導入）
- 依存の明示導入：`bash scripts/dev.sh install`。既存のbundle・pnpm store volumeを利用し、削除しない。
- DBサービスだけ起動：`docker compose up -d db`
- 開発DBの更新：接続先とバックアップを確認してから `COLETTE_CONFIRM_DEV_MIGRATION=1 bash scripts/dev.sh migrate`。新規DB作成やseedはこの操作に含めない。
- 専用test DBの準備は接続先を確認した上で `docker compose run --rm --no-deps -e RAILS_ENV=test backend bundle exec rails db:prepare` を明示実行する。

`python3 scripts/diagnose-dev.py` はGit読込・主要ファイル・Compose設定・コンテナのバージョン/共有ライブラリを各10秒で確認する。タイムアウトは環境障害として扱い、テスト成功/失敗と区別する。秘密情報や接続URLは出力しない。

2026-12-06の調査では `backend/log/test.log` にmacOSの `compressed,dataless` 属性を確認し、同じbind mountへのログ出力で `Resource deadlock avoided` を観測した。ファイルプロバイダーからの実体読込との関連が疑われるが、OSの根本原因・Git破損は未確定。自動的なファイル削除・reset/clean・OS設定変更は行わない。必要ならユーザー変更をバックアップし、ローカル実体を保持する作業場所へ移すことを別途検討する。

ComposeのRailsログは `RAILS_LOG_TO_STDOUT=1` でコンテナ出力へ送る。既存の個人情報フィルターを維持し、ログファイルの再読込待ちを避ける。test検証でも同じ環境変数を明示できる。未指定時のファイル出力は維持する。

この端末では旧Rubyコンテナがamd64、新しい3.4.13イメージがarm64であることを実測した。ネイティブgemを混在させないため、backendは新しい`backend_ruby3413_bundle`へ明示インストールする。旧`backend_bundle`は削除せず保持する。以後は同じvolumeを再利用し、単なる起動で再導入しない。DB volumeは変更しない。

Rackの2026-12公開multipart脆弱性3件は、修正版3.2.9以上の3.2系を使用する。公式根拠：[Rack advisory](https://github.com/rack/rack/security/advisories/GHSA-58mf-c3jj-277p)。通常CIの依存監査と、本番配置先の受入（#273）は別々に判定する。

参考：[Docker Compose run](https://docs.docker.com/reference/cli/docker/compose/run/)、[Rails logger設定](https://guides.rubyonrails.org/configuring.html#rails-general-configuration)。

環境の具体値は .github/workflows/ci.yml、docker-compose.yml、各package.json/lockfile、backend/.ruby-versionを参照する。変更時には相互の一致を確認する。

## pnpmの導入

パッケージ管理はpackage.jsonの`packageManager`で固定する。npm同梱tarを使わないよう、公式バイナリの公開SHA-256を検証する共通スクリプトを使う。

```sh
sh frontend/scripts/install-pnpm.sh /tmp/colette-pnpm
export PATH="/tmp/colette-pnpm:$PATH"
pnpm install --frozen-lockfile
(cd frontend && pnpm install --frozen-lockfile)
```

rootの整形ツールとfrontendは独立したlockfileで管理する。フロントのoverride・インストールスクリプト許可は`frontend/pnpm-workspace.yaml`に置く。通常の更新でlockfileを省略したり、全スクリプトを無条件に許可したりしない。

Dockerは新しい`frontend_pnpm_node_modules`と`frontend_pnpm_store`を使い、Next.jsの生成物は`frontend_next`へ分離する。旧`frontend_node_modules`は復旧用に残し、DB用volumeとともに削除しない。切替は`docker compose up -d --no-deps --build frontend`でフロントだけを対象にする。ホスト起動が3010番を使っている場合は、Dockerの疎通を別ポートで確認してからホスト起動を終了する。

## 検証入口

- `bash scripts/check.sh frontend`: typecheck / lint / Vitest
- `bash scripts/check.sh backend`: Rubyバージョン確認 / RuboCop / RSpec
- `bash scripts/check.sh full`: 両方とNext build
- `pnpm run format:check`: リポジトリ全体の整形確認

Node・pnpmはCI設定、Rubyはbackend/.ruby-versionの指定に合わせる。frontendとrootでそれぞれpnpm install --frozen-lockfile。バックエンドはbundle install後、専用test DBを設定する。
DB準備は明示して実行する。スクリプトはdb:prepare、seed、既存DBの削除を自動実行しない。DATABASE_URLがある場合は専用test DBであることを実行者が確認する。

## 既存Docker環境での検証

ホストのRubyやnode_modulesが揃わない場合は、起動済みの開発コンテナを使える。

```sh
docker exec -e RAILS_ENV=test colette_backend bundle exec rspec
docker exec colette_frontend sh -lc 'pnpm run typecheck && pnpm run lint && pnpm run test:run'
```

コンテナ名と実行先はdocker-compose.ymlで確認する。ホストとコンテナはnode_modulesを共有していないため、ホストの依存不足をそのままアプリの欠陥と判断しない。

## 変更後の起動確認

起動済みコンテナは、ソースを更新しても新しいmigrationを自動適用しない。
`PendingMigrationError`があると、ログイン候補・認証確認を含むAPIが500となる。
DBバックアップ後、対象が開発DBであることを確認して明示的に実行する。

```sh
docker exec -e RAILS_ENV=development colette_backend bundle exec rails db:migrate
bash scripts/check-running-app.sh
```

`check-running-app.sh`はDBを変更せず、Railsの`/up`に加えてNext経由のログイン候補と未認証401を確認する。
フロントを3010、Railsを3011以外で起動した場合は`COLETTE_FRONTEND_URL`と`COLETTE_BACKEND_URL`を指定する。
その後ブラウザでログイン・対象機能を操作する。テストDBだけでの成功や`/up`の200だけを、開発画面への反映確認としない。

## 実サービスE2E

`bash scripts/check.sh e2e` は、起動済みの専用E2Eサービスに対してChromiumでログイン→顧客→予約→RF計算・適用を検証する。DB準備やseedは自動実行しない。`COLETTE_E2E=1`、`E2E_PASSWORD`、localhostの`E2E_BASE_URL`が必要。

DB名・環境・実接続先のガード、最小fixture、standalone起動とCIの手順は [core-flow-e2e-2026-11-14.md](core-flow-e2e-2026-11-14.md) と `.github/workflows/e2e.yml` を参照する。本番や通常の開発DBを指定しない。

## Rails由来のAPI契約

`bash scripts/check.sh contracts` は、専用test DBでのRSpec実レスポンスを生成し、フロントの既存型へ照合する。`full`も同じ契約検査を含めるため、Railsを先に実行する。`frontend`だけの成功をRails契約一致とは扱わない。

対応表、nullableの修正、実キー改名での失敗確認とartifactの流れは [api-contract-gate-2026-11-15.md](api-contract-gate-2026-11-15.md) を参照する。DB準備・seed・DB削除は自動実行しない。
