# 本番導入・復旧の手順

## リリース判定

配置先・公開ドメイン・DB・バックアップ先は未定。コードのテスト成功と、本番運用開始の承認を区別する。以下の実証記録が揃うまでは実顧客情報を投入しない。

## 構成

compose.production.ymlを単独利用する。フロントのみlocalhostへ公開し、TLS終端を通す。Rails・DB・workerをインターネットへ直接公開しない。開発用docker-compose.ymlと重ねない。
入口を店舗のVPN/認証付きアクセスプロキシ等で制限する。未認証の担当者選択APIが存在するため、インターネットへ直接公開する場合は選択式ログインの仕様自体を変更してから公開する。
TLS終端がクライアント由来の転送ヘッダーを除去し、信頼できる接続元情報を設定することを確認する。ログイン制限はRailsが認識するIPで20回/分、アカウントで5回/分。Next proxy経由ではIPが共有される場合があるため、入口側でも送信元ごとの試行制限を実施する。

## 環境変数とDB

SECRET_KEY_BASE、DATABASE_URLを秘密管理基盤で設定する。RAILS_ASSUME_SSL=trueはTLS終端の背後だけで使用する。
RAILS_ALLOWED_HOSTSに許可する内部ホスト/公開ホストをカンマ区切りで設定する。Host制限も配置先で検証する。
CACHE_DATABASE_URL/QUEUE_DATABASE_URL/CABLE_DATABASE_URLも設定し、四つの論理DBを用意する。同じURLを使い回さない。DBスキーマの初期化を確実に分離する。DBユーザーには必要なスキーマ権限だけを付与する。
リリース前に別環境へバックアップを復旧し、同じイメージでdb:prepareを検証する。既存の短いパスワードは自動変更されないため、導入時に12文字以上へ更新する。初回展開後は旧Cookieが無効となり、全スタッフが再ログインする。
本番seedは基本マスタとRFルールだけを作り、デモ顧客・予約・共通パスワードのスタッフは投入しない。初回ownerはBOOTSTRAP_OWNER_CODE/BOOTSTRAP_OWNER_NAME/BOOTSTRAP_OWNER_PASSWORDを秘密管理から渡し、security:bootstrap_ownerを一度実行して作成する。

## 必須の実環境チェック

- 完成したfrontend/backendイメージをビルドし、そのイメージをTrivyで検査する。未修正の指摘は影響・受容判断を記録する。
- HTTPSでSecure/HttpOnly/SameSite Cookieを確認する。
- 正規CSRFでログイン/顧客登録/予約作成を成功させ、不正CSRFは拒否する。
- owner/operator/viewerで操作権限を確認する。viewerは閲覧のみ、operatorは顧客・予約更新とマスタ閲覧、ownerは全操作。
- ログアウト後の旧Cookie再送、無操作4時間・絶対12時間の失効を確認する。
- Next経由で顧客→予約→RF計算→適用→顧客表示まで確認する。
- backend /upを内部監視する。DB疎通・worker処理の遅延・長時間processingを別監視し、外部通知先へテスト通知する。/upだけをDB/workerの正常判定に使わない。

workerのDB接続はセッション固定の直接接続を使用する。RFの実行中ロックはsession advisory lockを使うため、トランザクションプーリングの接続先はworkerに使用しない。

## セッション・アカウント復旧

最後の有効ownerの降格・退職・ログイン停止を拒否する。全ownerがロックされた場合、DB実行権限を持つ運用者だけが以下を実行する。

```sh
OWNER_CODE=対象コード RAILS_ENV=production bundle exec rake security:recover_owner
```

復旧時は既存セッションを失効する。操作者・理由・時刻をアクセス制限された監査記録に残す。外部から呼べる復旧APIを作らない。
security:cleanupで期限切れセッション・古い試行履歴を毎日削除する。配置先のスケジューラーで実行し、失敗を通知する。

## RF処理の復旧

```sh
RUN_ID=対象ID RAILS_ENV=production bundle exec rake rf:recover
```

手動計算はprocessing状態のみ、日次/月次計算はpending/processing/failed状態を再配信する。日次は保存した実行日、旧月次は保存した対象月・同じ履歴IDで再試行する。実行中workerがDBロックを保持している間は重複計算しない。強制終了した接続のロックはDBが解放する。手動計算のfailedは原因を解消後、新規計算として再作成する。現在適用中の結果は維持する。
新方式の初回導入時は旧workerを全て停止してから新workerを起動する。

## バックアップ・復旧・切戻し

配置先に合わせて、暗号化・別障害ドメインのバックアップと復旧目標を決める。運用開始前の目標案はRPO24時間/RTO4時間。運用責任者が承認する。

1. 書込を停止し、DBと必要なファイルのバックアップを取得する。
2. 本番から分離したDBへ復旧する。送信・定期Jobを停止し実顧客への通知を防ぐ。
3. 顧客・予約・RF履歴の件数と関連、ログイン、主要導線を確認する。
4. 復旧時間、バックアップ時刻、使用イメージ、結果を記録する。
5. 切戻しは旧イメージだけで動くDBスキーマか確認する。破壊的migrationではDB復旧が必要。未確認のrails db:rollbackを本番で実行しない。

## ログ

個人情報・検索語はパラメータフィルターで除外する。アプリ独自ログとproxy/アクセスログは別途ダミー入力で確認する。URLクエリに検索語を記録するアクセスログは無効化またはマスクする。
閲覧は運用責任者に限定し、保持30日を初期案として配置先で設定・承認する。秘密値や実顧客情報を検証成果物へ保存しない。

## RF日次自動更新

本番のSolid Queue scheduler/workerを起動し、`config/recurring.yml`の`daily_rf_update`を登録する。
実行時刻は日本時間の毎日03:00、当日基準。公開中の有効なRFルールが必要。
開発用composeのRails起動だけでは、本番の定期scheduler/workerは起動しない。

同じ実行日は`scheduled_on`の一意制約で履歴を一つにし、翌日は別の履歴を作る。
計算失敗は30秒間隔で最大3回試行する。再試行で日付が変わっても最初の実行日を使う。
計算中の手動適用・復元は設定の版番号で検出し、上書きせず`conflict`にする。
RF計算履歴で`failed`/`conflict`を確認し、ジョブ遅延・失敗を監視する。ダッシュボードにはRF実行状態を表示しない。
停止中に実行時刻を逃した場合、日付を明示して補完する（自動catch-upは行わない）。

```sh
RAILS_ENV=production bundle exec rails runner 'DailyRfUpdateJob.perform_later("2026-11-14")'
```

対象日は今日以前。上記は例なので補完する日へ置き換える。適用済み日の再配信は再適用しない。
`conflict`はRF計算履歴の結果を確認して手動適用する。日次化migration適用後、Railsとworkerを同じ版で再起動する。
既存の月次履歴とMonthlyRfUpdateJob/MonthlyUpdaterは旧ジョブの再配信のため保持するが、月次スケジュールは廃止した。
`execution_source`へ`daily`と`scheduled_on`を追加し、既存の`monthly_apply_state`/`monthly_apply_error`は互換性のため日次でも共用する。
日次履歴があるDBでの旧版への切戻しは、`daily`を扱える版の使用など、互換性の確認が必要。

## 公式HP向けのWeb予約

- 公式HPは公開用のHTTPSホストの `/book` へリンクする。スタッフ用の入口とホストを分ける。公開プロキシでは `/book`、`/api/v1/public_booking`、`/api/v1/public_booking/lookup`、`/api/v1/public_booking/cancel`、`/_next/static/`、`/favicon.ico` のみを許可し、スタッフ画面・スタッフAPIは既存のアクセス制限を通す。Nextにも公開ホストの経路制限がある。
- 公開プロキシは元の公開ホストの `Host` を保持し、外部からの `X-Colette-Client-IP` は削除して確実に判定した接続元の単一IPで上書きする。入口でリクエスト回数・サイズを制限する。Next/Railsのポートを直接インターネットに出さない。
- `PUBLIC_BOOKING_ORIGIN` は公開HTTPSオリジンのみ（末尾スラッシュなし）を使う。`PUBLIC_BOOKING_PROXY_SECRET` は32文字以上のランダムな同じ値をNextとRailsに秘密管理から渡す。公開予約POSTのOriginを照合し、NextからRailsにはスタッフのCookieとCSRFヘッダーを転送しない。
- `PUBLIC_BOOKING_RULES` はRailsの受付条件。未設定・不正値は受付停止となる。次は設定の形式を示す例で、実際の受付時間・人数や席構成は店舗が確定する。曜日は日曜0〜土曜6、時刻は24時間表記、日付は店舗の日本時間。
  ```json
  {
    "weekdays": [2, 3, 4, 5, 6],
    "start_times": ["18:00", "19:30"],
    "duration_minutes": 90,
    "max_guests": 6,
    "lead_minutes": 120,
    "advance_days": 30,
    "closed_dates": [],
    "table_codes": ["T01", "T02", "T03"],
    "table_combinations": [
      { "codes": ["T01", "T02"], "max_guests": 6 },
      { "codes": ["T02", "T03"], "max_guests": 6 }
    ],
    "cancel_lead_minutes": 1440
  }
  ```
- `cancel_lead_minutes` は、お客様がWebで取り消せる締切を来店の何分前までかで指定する（例は24時間前、0なら来店直前まで）。省略するとWeb取り消しの入口を出さず、受付もしない。締切後でも、予約から30分以内かつ来店前なら取り消せる。Web取り消しを店舗へ知らせる通知はないため、当日も予約一覧を確認する。`PUBLIC_BOOKING_RULES` を外して緊急停止した間は、Web取り消しも止まる。
- `table_combinations` は、隣り合い実際に寄せて使える席だけを登録する（省略・空配列なら組み合わせない）。席コードは `table_codes` にも含め、席種は揃える。組み合わせの `max_guests` は寄せた状態で座れる人数とし、席定員の合計を超える分は受け付けない。全体の `max_guests` はWebで選べる人数の上限なので、組み合わせで受ける最大人数以上にする。席種が異なる組み合わせと、停止中の席を含む組み合わせは空き枠に出ない。
- DBマイグレーションを適用し、「予約確定」と「公式HP」の基本コードを有効にする。公開受付で使う実席を明示する。緊急停止は `PUBLIC_BOOKING_RULES` を外して反映する。すでに成立した予約は台帳に残る。
- 専用ホストではHTTPをHTTPSへリダイレクトし、HSTSを設定する。TLS終端後のNext/Rails間は同一の隔離済みコンテナネットワークに置く。ホストをまたぐ場合は保護された通信経路を用いる。HTTPS、送信本文・プロキシログの個人情報フィルター、DB・バックアップの保存時暗号化、復旧手順を、合成データで確認してから公開する。
- 予約情報は既存予約と同じDBに保存する。DB・バックアップの保存時暗号化は配置先で有効にする。公開URL・プロキシ・監視ツールに本文や内部認証ヘッダーを保存しない。受付件数・制限・エラー率を監視する。
