# 依存関係の脆弱性対応（2026-12-03）

## 追加監査（2026-12-27）

mainの定期検査で、修正版のある指摘を次の範囲で解消する。監査基準・除外設定・直接依存の指定は変更しない。

- `action_text-trix`: 2.1.19 → 2.1.21。[GHSA-gvfx-pgvh-w672](https://github.com/advisories/GHSA-gvfx-pgvh-w672)。
- `crass`: 1.0.8 → 1.0.10。bundler-auditの指摘。
- `kamal`: 2.11.0 → 2.13.0。[GHSA-4php-9m4f-pxp7](https://github.com/basecamp/kamal/security/advisories/GHSA-4php-9m4f-pxp7)。既定で起動するkamal-proxyの脆弱性。
- `puma`: 8.0.4 → 8.0.5。GHSA-7q89-p6pc-544r / 9v95-fm6g-2gj5 / r3wq-wqc8-m4pv / rhp6-mwcq-4p4c / w67v-xw8r-x55m。既存指定`~> 8.0.3`の範囲内。
- `bootsnap`: 1.26.1 → 1.27.1。GHSA-g89x-j74c-fw84。
- `rdoc`: 8.0.0 → 8.2.0。GHSA-f2h7-gh53-jh39 / r7hm-9qmr-qfh4。
- `parse5`: 8.0.1 → 8.1.1（必須依存の`entities`は8.0.0 → 9.0.0）。[GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84)。テスト用jsdom 29.1.1の許容範囲`^8.0.1`に収まるため、jsdomの更新やoverrideは行わない。
- gosuのビルド用Go: 1.27.4 → 1.27.5。CVE-2026-97044 / 97048 / 97049 / 97050 / 97053。

Kamalで配備する場合は、2.13.0がkamal-proxy 0.10.5以上を必要とするため、各ホストでproxyの再起動が必要になる。現在の`backend/config/deploy.yml`は雛形の値のままで、本番手順は[production-runbook.md](production-runbook.md)に従う。

PostgreSQLイメージのOSパッケージには、修正版が提供されていないHIGH・CRITICALが残る。Runtime securityのレポートで追跡を続け、解消済みとは扱わない。既存の`colette_db`の再作成は行わない。

## 追加監査（2026-12-16）

PR #299の再検査で、12月15日公開の[GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6)を検出した。semverの範囲解析におけるReDoSで、6系の修正版は6.3.2。frontendの推移依存6.3.1だけを6.3.2へ更新し、公式npmレジストリのSHA-512でlockfileの完全性情報を合わせた。7系はすでに修正版7.8.6を使用している。直接依存・メジャーバージョン・監査基準・除外設定は変更しない。

導入時は`pnpm install --frozen-lockfile`でlockfileを検証し、パッケージ監査・Lint・型検査・Vitest・ビルドをCIで確認する。長大な攻撃入力を使う負荷試験は実施しない。

## 修正範囲

- `websocket-driver`: 0.8.2 → 0.9.2。GHSA-pf93-24xc-xgxc。旧draft75/76を既定で拒否し、通常のRFC6455メッセージを受信するRSpecを追加。
- `websocket-extensions`: 0.1.5 → 0.3.0。上記gemの必須依存。
- フロントの`minimatch`: 既存overrideの11.0.1 → 11.0.10。GHSA-cf2h-pxjq-68xw / GHSA-c859-jr93-m5j4。override対象の範囲は広げない。
- `cross-spawn`: lockfileを7.0.6 → 7.1.2へ更新。GHSA-ghv9-86vm-4v8m。既存の`^7.0.6`の範囲内で、8系への強制更新はしない。

認証・DB・業務機能・監査の合格基準は変更しない。検証結果はPR #257に記録する。

## npm同梱tarへの後続対応（pnpm移行）

開発用フロントイメージのRuntime security（run 46999547893、artifact 15668143444）で、`/usr/local/lib/node_modules/npm/node_modules/tar/package.json`の7.5.22に修正版ありのHIGHが17件検出された。アプリのlockfile内の依存とは別であり、`npm audit`だけではこの指摘の解消確認にならない。

確認時点の公式npm最新版12.2.3の配布tarballもtar 7.5.22を同梱し、依存宣言は`^7.5.22`。最新版へ上げるだけでは17件を解消しない。tar側の修正版には8.0.0 / 8.0.2、1件には7.5.24が案内されているが、7.5.24への更新だけで17件すべてが解消するとは判断しない。

tar 8系はNode.jsストリーム・callback・syncオプション等を変更している。npmが使うpacote 22.0.1はtar 7系のストリームAPIへ依存するため、npm内部のtarを8系へ強制置換しない。公式npm/pacoteが互換性を持つ修正版を提供した時点で、開発イメージとCIのnpmを合わせて更新し、空キャッシュでのnpm ci・ビルド・E2E・Trivyを再確認する。7系の追加バックポートが出た場合も対象告知と実イメージで評価する。

その後、ユーザーの了承を得てnpmからpnpm 12.25.1へ移行する方針とした。公式ネイティブ配布物に同梱されたtarは8.0.2で、対象17件の修正版を含む。npmの依存だけを強制置換せず、パッケージ管理ツール全体を公式配布物へ交換する。Dockerから不要になったnpm・Corepack・Yarnを取り除き、アプリの依存管理・整形・CI・E2E・ビルドをpnpmへ揃える。検査の閾値・除外設定は変えない。実イメージでのTrivyと機能検証結果は後続PRへ記録する。

npm lockfileからのimport後、rootのPrettierとfrontendの直接依存は同じ版を維持した。推移依存の6名称（@emnapi/runtime、@napi-rs/wasm-runtime、@tybys/wasm-util、picomatch、semver、tinyglobby）は、元lockfileにも存在する版へ重複が整理された。未承認の新しいアプリ依存バージョンは導入しない。

旧Dockerフロントの依存volumeは保持し、新しいpnpm用node_modules/store volumeで復旧・検証する。本番デプロイは行わず、既存のProduction imagesの残件も完了扱いにしない。

## 公式根拠

- [websocket-driver告知](https://github.com/faye/websocket-driver-ruby/security/advisories/GHSA-pf93-24xc-xgxc)
- [minimatchの計算量に関する告知](https://github.com/isaacs/minimatch/security/advisories/GHSA-cf2h-pxjq-68xw)
- [minimatch.escapeの告知](https://github.com/isaacs/minimatch/security/advisories/GHSA-c859-jr93-m5j4)
- [cross-spawn告知](https://github.com/moxystudio/node-cross-spawn/security/advisories/GHSA-ghv9-86vm-4v8m)
- [tarの告知例](https://github.com/isaacs/node-tar/security/advisories/GHSA-wpwg-r92p-fjjh)
- [tar 8移行時の破壊的変更](https://github.com/isaacs/node-tar/blob/v8.0.2/CHANGELOG.md)
- [npm 12.2.3の依存宣言](https://github.com/npm/cli/blob/v12.2.3/package.json)
- [npm同梱pacoteの呼び出し](https://github.com/npm/cli/blob/v12.2.3/node_modules/pacote/lib/fetcher.js)

- [pnpm公式インストール手順](https://pnpm.io/installation)
- [pnpm公式配布物12.25.1](https://github.com/pnpm/pnpm/releases/tag/v12.25.1)
- [pnpm import](https://pnpm.io/cli/import)
