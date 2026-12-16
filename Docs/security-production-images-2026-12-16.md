# 本番イメージの脆弱性削減と実行環境の検証

## 変更理由と範囲

mainの[Production images run 49257068315](https://github.com/koukikubo/colette-app/actions/runs/49257068315)では、frontendにHIGH 8件・CRITICAL 1件、backendにHIGH 47件が検出された。backendの1件はRackで、残る55件はそのレポート時点でDebianの修正版が未提供だった。同じCVEが複数パッケージに含まれる場合は別の検出行として数えている。

Ruby 3.4.13とNode 22.23.4は維持し、本番用イメージだけを公式Alpine 3.23へ変更する。ビルドと実行時のlibcをmuslへ揃え、`apk upgrade --no-cache`で配布済みの修正版を取り込む。不要なnpm・Corepack・Yarnを最終イメージから除く処理と、非rootでの実行を維持する。通常の開発コンテナ・DB・volumeは置き換えない。

pnpmは[公式v12.25.1の配布物](https://github.com/pnpm/pnpm/releases/tag/v12.25.1)からmusl用を選び、公式のSHA-256で検証する。glibc用・musl用の選択と改ざんアーカイブの拒否を、ネットワークを使わない6件のテストで確認した。

## 最終イメージの確認

`bash scripts/check-production-runtime.sh backend|frontend IMAGE`はネットワークを無効にした一時コンテナを使う。DBの準備・migration・seedは実行しない。

- backend: Railsの本番モード起動、非root、店舗タイムゾーン、OSのtzdata、VipsでのPNG生成と読み込みを確認する。
- frontend: 非root、不要なnpmの不在、Sharpの実画像変換、Nextの起動とログイン画面のHTTP 200を確認する。

Production imagesのCIへ上記の確認を追加する。続いて、最終イメージをHIGH/CRITICALと秘密情報の検出で判定する。修正版未提供の指摘も失敗させる従来の基準と、全件レポートの保存を維持する。

## 完了判定

ビルド成功だけでは完了としない。最終イメージの実行確認・Trivy・通常CI・E2E・Codexレビューを対応PRで照合する。ローカルとCIのCPUアーキテクチャの違いも区別する。配置先でのTLS・Basic認証・監視・バックアップ復元は#273の残件として保持する。OS移行だけを理由に実顧客情報の投入や本番デプロイを行わない。
