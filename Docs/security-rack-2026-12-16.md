# Rackの既知脆弱性対応

mainのCI（[run 49253254908](https://github.com/koukikubo/colette-app/actions/runs/49253254908)）では、Rack 3.2.8に対して5件の既知脆弱性が検出された。依存を3.2.9へ更新し、Gemfileにも修正版を下限として指定する。未マージの#276に含まれる依存修正と同じバージョンを使い、今回のPRはmainへ適用できるセキュリティ修正だけを扱う。

## 公式アドバイザリ

- [GHSA-frgv-948x-h96g](https://github.com/rack/rack/security/advisories/GHSA-frgv-948x-h96g): multipartのパラメータ名への改行混入。
- [GHSA-f7cc-57h7-qrcg](https://github.com/rack/rack/security/advisories/GHSA-f7cc-57h7-qrcg): クエリ解析によるメモリ消費。
- [GHSA-58mf-c3jj-277p](https://github.com/rack/rack/security/advisories/GHSA-58mf-c3jj-277p): multipartのcharset解析によるCPU消費。
- [GHSA-mhj6-xc86-54m8](https://github.com/rack/rack/security/advisories/GHSA-mhj6-xc86-54m8): シンボリックリンクを経由した公開範囲外のディレクトリ一覧取得。
- [GHSA-r243-pfwh-7rpx](https://github.com/rack/rack/security/advisories/GHSA-r243-pfwh-7rpx): multipart境界の解釈差。

いずれも3.2系の修正版は3.2.9。独自のRackパッチや検査の除外は追加しない。

## 検証

`backend/spec/lib/rack_security_spec.rb`は、小さな合成リクエストで実パーサーを検証する。DB・外部サーバーへ接続せず、負荷をかける入力は使用しない。

- 旧3.2.8: 4件中3件失敗。偽の境界の受理、引用符内のカンマの欠落、Content-ID由来の改行混入を再現した。
- 修正3.2.9: 同じ4件が成功。通常の入力の解析も維持した。
- 変更したRSpecのRuboCop: 成功。

3件の再現テストは、5件すべての悪用可能性を実証したという意味ではない。依存監査・通常CIの結果は対応PRで確認する。

## 残る範囲

本番イメージのOSパッケージ、配置先での監視・復元検証は#273で追跡する。このRack修正だけで本番公開可能とは判定しない。個人情報の保存時暗号化やHP向け予約APIは別途設計する。既存の認証・権限・CSRF・DB・API契約は変更しない。
