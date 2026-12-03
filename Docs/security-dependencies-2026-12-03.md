# 依存関係の脆弱性対応（2026-12-03）

## 修正範囲

- `websocket-driver`: 0.8.2 → 0.9.2。GHSA-pf93-24xc-xgxc。旧draft75/76を既定で拒否し、通常のRFC6455メッセージを受信するRSpecを追加。
- `websocket-extensions`: 0.1.5 → 0.3.0。上記gemの必須依存。
- フロントの`minimatch`: 既存overrideの11.0.1 → 11.0.10。GHSA-cf2h-pxjq-68xw / GHSA-c859-jr93-m5j4。override対象の範囲は広げない。
- `cross-spawn`: lockfileを7.0.6 → 7.1.2へ更新。GHSA-ghv9-86vm-4v8m。既存の`^7.0.6`の範囲内で、8系への強制更新はしない。

認証・DB・業務機能・監査の合格基準は変更しない。検証結果はPR #257に記録する。

## 未解決: npm同梱tar

開発用フロントイメージのRuntime security（run 46999547893、artifact 15668143444）で、`/usr/local/lib/node_modules/npm/node_modules/tar/package.json`の7.5.22に修正版ありのHIGHが17件検出された。アプリのlockfile内の依存とは別であり、`npm audit`だけではこの指摘の解消確認にならない。

確認時点の公式npm最新版12.2.3の配布tarballもtar 7.5.22を同梱し、依存宣言は`^7.5.22`。最新版へ上げるだけでは17件を解消しない。tar側の修正版には8.0.0 / 8.0.2、1件には7.5.24が案内されているが、7.5.24への更新だけで17件すべてが解消するとは判断しない。

tar 8系はNode.jsストリーム・callback・syncオプション等を変更している。npmが使うpacote 22.0.1はtar 7系のストリームAPIへ依存するため、npm内部のtarを8系へ強制置換しない。公式npm/pacoteが互換性を持つ修正版を提供した時点で、開発イメージとCIのnpmを合わせて更新し、空キャッシュでのnpm ci・ビルド・E2E・Trivyを再確認する。7系の追加バックポートが出た場合も対象告知と実イメージで評価する。

この残件を除外設定・検査対象からの削除で成功扱いにしない。Runtime securityのフロント側ゲートは未解決のまま残る。本番デプロイは行わず、既存のProduction imagesの残件も完了扱いにしない。

## 公式根拠

- [websocket-driver告知](https://github.com/faye/websocket-driver-ruby/security/advisories/GHSA-pf93-24xc-xgxc)
- [minimatchの計算量に関する告知](https://github.com/isaacs/minimatch/security/advisories/GHSA-cf2h-pxjq-68xw)
- [minimatch.escapeの告知](https://github.com/isaacs/minimatch/security/advisories/GHSA-c859-jr93-m5j4)
- [cross-spawn告知](https://github.com/moxystudio/node-cross-spawn/security/advisories/GHSA-ghv9-86vm-4v8m)
- [tarの告知例](https://github.com/isaacs/node-tar/security/advisories/GHSA-wpwg-r92p-fjjh)
- [tar 8移行時の破壊的変更](https://github.com/isaacs/node-tar/blob/v8.0.2/CHANGELOG.md)
- [npm 12.2.3の依存宣言](https://github.com/npm/cli/blob/v12.2.3/package.json)
- [npm同梱pacoteの呼び出し](https://github.com/npm/cli/blob/v12.2.3/node_modules/pacote/lib/fetcher.js)
