# #228 予約比較グラフ

日別の予約日（JST）で今年と前年同月同日を比較する。予約数はキャンセルを除き、キャンセルと積み上げると対象日の予約全体になる。未来予約を含み、キャンセル操作日・退店済みの実来店・RF判定とは別の集計。

前年0件の前年比はnull、前年同日なし（2/29）の前年日付・件数・差・比率はnullとする。既存月別API、KPI、RF集計は維持し、reservation_comparisonを追加する。日ごとにSQLを実行せず、各年の対象月を一括集計する。

## 表示と操作

日別は今年/前年の各積み上げ縦棒。Tooltip、日付選択による詳細、代替表で件数・前年差・前年比を確認する。月別は従来の予約/実来店・期間切替・表を維持する。ページの横はみ出しを避け、必要なスクロールはグラフ領域内に限定する。表示は独立した部品で、将来のグラフ形式選択は集計を再実装せず拡張できる。

公式shadcn/uiの既存radix-novaレジストリからchart.tsxを導入。既存Radix構成を置き換えず、Recharts3.8.0（React19対応）とReact本体に合わせたreact-is19.3.1を固定する。

- https://ui.shadcn.com/docs/components/radix/chart
- https://ui.shadcn.com/r/styles/radix-nova/chart.json
- https://recharts.github.io/en-US/api/Bar/

配色プリセットはIssue #228のPR-B。RFランク固有色の反映は#231。本PRでは本番デプロイ・DB構造・認証方式を変更しない。
