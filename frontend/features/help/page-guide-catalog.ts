import {
  canWrite,
  type WriteResource,
} from "@/features/staff-auth/components/session/PermissionGate";
import { guideForPath } from "./guide-catalog";

export type PageGuideStep = {
  target: string;
  title: string;
  text: string;
  resource?: WriteResource;
};
const step = (
  target: string,
  title: string,
  text: string,
  resource?: WriteResource,
): PageGuideStep => ({ target: `page:${target}`, title, text, resource });

// 実際の画面のセクションと基本操作を対応させる。登録・保存・タブ変更は代行しない。
const pages: Record<string, PageGuideStep[]> = {
  notices: [
    step(
      "notice-bell",
      "通知を確認する",
      "ベルを開くと新規・更新・リマインドの対象を確認できます。詳細を読むまで全件を既読にはしません。",
    ),
    step(
      "notices-search",
      "条件を選ぶ",
      "件名・内容を検索し、未読や取消済みへ切り替えます。",
    ),
    step(
      "notices-list",
      "お知らせを開く",
      "件名のリンクから詳細を開くと、本人が読んだ版だけが既読になります。",
    ),
  ],
  "notice-new": [
    step(
      "notice-form",
      "連絡を登録する",
      "件名・内容を入力し、必要な場合だけ対象日や日本時間のリマインド日時を指定して保存します。",
      "notices",
    ),
  ],
  "notice-detail": [
    step(
      "notice-content",
      "連絡内容を読む",
      "件名・内容・登録者・更新日時を確認します。",
    ),
    step(
      "notice-reminder",
      "対象日と再確認日時を見る",
      "対象日はカレンダーに表示する日、リマインドは再確認を促す日時です。",
    ),
    step(
      "notice-actions",
      "編集・取消する",
      "変更操作は確認して行います。取消後も過去の履歴は残ります。",
      "notices",
    ),
  ],
  dashboard: [
    step(
      "dashboard-kpi",
      "お店の状況を確認する",
      "この画面では来店や顧客の傾向を確認できます。各カードの数値と、その下の集計対象・期間を一緒に見てください。",
    ),
    step(
      "dashboard-trend",
      "予約・キャンセルと前年を比較する",
      "横軸は日付、左が今年・右が前年です。予約とキャンセルを積み上げて表示します。日付を選ぶと件数・前年比を読めます。月別の欄を開くと従来の予約・来店の推移も確認できます。",
    ),
    step(
      "dashboard-rf",
      "ランク別のお客様を確認する",
      "現在適用中のRFランクごとの人数です。人数のリンクを押すと、そのランクのお客様を一覧で確認できます。",
    ),
    step(
      "dashboard-insights",
      "気になるお客様を見つける",
      "ご無沙汰などの目安に該当するお客様を確認します。顧客名のリンクから詳細・予約履歴へ進めます。判定の目安は各欄の説明で確認してください。",
    ),
    step(
      "dashboard-today",
      "本日の予約状況を開く",
      "見出しを押すと本日の予約件数・予定人数・未割当・キャンセルなどを確認できます。『本日の予約一覧』から予約画面へ進めます。",
    ),
    step(
      "dashboard-refresh",
      "必要なときに最新情報へ更新する",
      "他の担当者の操作などを確認したいときは、このボタンで最新の数値を取得します。",
    ),
  ],
  reservations: [
    step(
      "reservation-date",
      "確認する日付を選ぶ",
      "日付を指定して表示日を切り替えます。『月別カレンダーへ』から月全体の予約状況も確認できます。",
    ),
    step(
      "reservation-summary",
      "その日の件数・人数を確認する",
      "選択した日の予約件数・来店予定人数・席未割当を確認します。キャンセル済みは別枠です。今日を選ぶと当日の状況になります。",
    ),
    step(
      "reservation-timeline",
      "空き枠から新規予約を作る",
      "縦が席、横が時刻です。登録したい席と時刻の空き枠を選ぶと、日時と席が入った予約フォームが開きます。",
      "reservations",
    ),
    step(
      "reservation-timeline",
      "登録済みの予約を確認する",
      "予約カードから詳細を開き、予約内容と来店結果を確認できます。時刻が過ぎただけでは退店済みになりません。",
    ),
    step(
      "reservation-timeline",
      "退店やキャンセルを記録する",
      "予約カードの三点メニューから内容確認・退店・キャンセルなどを操作します。実際の来店結果を確認してから確定してください。",
      "reservations",
    ),
    step(
      "reservation-canceled",
      "キャンセルした予約を確認する",
      "このカードのボタンを押すと、表示日のキャンセル済み予約一覧が開きます。誰の予約か・人数・来店結果を一覧で確認できます。",
    ),
    step(
      "reservation-pending",
      "退店未処理を確認する",
      "この欄を開いて未処理の予約を確認します。一括操作では対象をチェックし、処理の種類を選んで内容を確認してから確定します。",
    ),
  ],
  "reservation-calendar": [
    step(
      "calendar-month",
      "表示する月を選ぶ",
      "表示月を変更して対象月へ切り替えます。最新内容を確認したいときは更新を押します。",
    ),
    step(
      "calendar-days",
      "日付から予約へ進む",
      "各日付の予約件数・予定人数を確認します。色の面が濃いほど予約が多い日です。日付を押すとその日のタイムラインへ進みます。",
    ),
  ],
  "reservation-form": [
    step(
      "reservation-person",
      "予約者を入力する",
      "顧客を検索して選ぶか、予約者名・電話番号を直接入力します。",
    ),
    step(
      "reservation-time",
      "日時と人数を確認する",
      "予約の開始・終了予定日時と人数を入力します。空き枠から開いた場合も、希望どおりか確認してください。",
    ),
    step(
      "reservation-content",
      "受付状態と席を決める",
      "通常は予約確定のまま進め、必要な場合だけ仮予約を選びます。希望席種と実際に割り当てる席を確認してください。",
    ),
    step(
      "reservation-memo",
      "要望を残す",
      "アレルギー・ご要望・店舗メモなど、対応するスタッフに伝えたい内容を入力します。",
    ),
    step(
      "reservation-save",
      "入力内容を保存する",
      "内容を確認して登録・更新ボタンを押します。保存中は連打せず、画面の完了・エラー表示を確認してください。",
    ),
  ],
  "reservation-detail": [
    step(
      "reservation-detail-summary",
      "予約者と予約内容を確認する",
      "予約者・連絡先・日時・人数などを確認します。予定終了時刻と退店を記録した時刻は別の情報です。",
    ),
    step(
      "reservation-detail-content",
      "内容と来店結果を確認する",
      "受付状態・割当席・要望・来店結果を確認できます。変更が必要な場合は編集や来店結果の操作を選びます。誤った結果は訂正操作から直せます。",
    ),
  ],
  customers: [
    step(
      "customer-search",
      "条件を組み合わせて検索する",
      "名前などのキーワードと、ランク・来店条件を組み合わせて検索します。条件を変更したら検索を実行してください。更新権限がある担当者は『顧客を登録』から新規登録できます。",
    ),
    step(
      "customer-results",
      "一覧から顧客詳細へ進む",
      "検索結果の顧客名から詳細を開きます。ページを切り替えて続きも確認できます。",
    ),
    step(
      "customer-pages",
      "検索結果の続きを見る",
      "ページ番号で続きへ進み、1ページの表示件数を変更できます。",
    ),
    step(
      "customer-analytics",
      "顧客の傾向を確認する",
      "分析を開くと顧客の傾向を確認できます。数値を見る際は対象期間・集計対象の説明も確認してください。",
    ),
  ],
  "customer-detail": [
    step(
      "customer-profile",
      "基本情報とランクを確認する",
      "上部で顧客名・連絡先・顧客ランク・RFランクを確認できます。顧客ランクとRFランクは異なる分類です。",
    ),
    step(
      "customer-tabs",
      "確認したい内容へ切り替える",
      "詳細情報・予約／来店履歴・スタッフメモ・RF分析をタブで切り替えます。ガイドを閉じてから、確認したいタブを選んでください。",
    ),
    step(
      "customer-tab-content",
      "選んだタブの内容を見る",
      "詳細情報では店舗独自の項目、履歴では予約内容や来店結果、メモでは共有事項、RF分析では来店傾向を確認できます。編集時は保存ボタンで確定します。",
    ),
  ],
  "rf-analysis": [
    step(
      "rf-overview",
      "RFランク表で確認できること",
      "現在適用中のランク構成と前年の変化を確認します。計算・適用履歴がない場合は、この画面の案内を確認してください。",
    ),
    step(
      "rf-breakdown-back",
      "分析の条件を保持して戻る",
      "この一覧は分析画面で選んだ条件の内訳です。『分析画面に戻る』から元の分析へ戻れます。",
    ),
    step(
      "rf-current",
      "今のランク構成を見る",
      "ランク別の人数・割合とR／Fの表を確認します。人数リンクから、その条件のお客様へ進めます。",
    ),
    step(
      "rf-year",
      "前年と比較する",
      "前年同月と現在の人数・割合を見比べます。比較履歴がない場合は、その旨が表示されます。",
    ),
    step(
      "rf-customers",
      "内訳から顧客を確認する",
      "選択した計算履歴の対象顧客です。顧客名から詳細と予約履歴へ進み、分析へ戻るリンクで元の条件へ戻れます。",
    ),
  ],
  "rf-transitions": [
    step(
      "rf-compare-conditions",
      "比較する2つの月を選ぶ",
      "比較元と比較先の月を選び、比較を実行します。",
    ),
    step(
      "rf-matrix",
      "ランクの上昇・低下を見る",
      "行が比較元、列が比較先のランクです。人数を押すと、その移動に該当するお客様を確認できます。",
    ),
  ],
  "rf-drops": [
    step(
      "rf-drops-period",
      "今月のランク低下を確認する",
      "当月の初日から今日までにランクが下がったお客様を確認する画面です。低下予定は別のタブで確認できます。",
    ),
    step(
      "rf-drops-results",
      "対象の顧客を見る",
      "変化前後のランクと対象顧客を確認します。顧客名から詳細や予約履歴へ進めます。",
    ),
  ],
  "rf-predictions": [
    step(
      "rf-predict-conditions",
      "いつまでの予測を見るか選ぶ",
      "予測期限を選んで表示します。今後来店がなく同じルールを使う場合の予測で、予約の有無は反映しません。",
    ),
    step(
      "rf-predict-results",
      "最初にランクが下がる日を見る",
      "初回低下予定日と残り日数を確認できます。顧客名から詳細へ進み、来店状況を確認してください。",
    ),
  ],
  "rf-management": [
    step(
      "rf-settings",
      "適用中の設定を確認する",
      "現在使っているRFルールを確認します。",
    ),
    step(
      "rf-execute",
      "RF計算を行う",
      "基準日などを確認して計算します。計算と適用は別の操作です。",
      "masters",
    ),
    step(
      "rf-rules",
      "ルール一覧を確認する",
      "設定するルールを選ぶと編集画面へ進めます。変更可能かは状態によって異なります。",
    ),
    step(
      "rf-history",
      "計算結果と適用履歴を確認する",
      "履歴から計算結果を確認します。適用や復元ができる場合は確認画面を読んでから確定してください。",
    ),
    step(
      "rf-colors",
      "ランクの色を確認する",
      "各ランクの表示色を確認できます。色の変更はオーナーが行います。",
    ),
    step(
      "rf-rule-editor",
      "順番にルールを設定する",
      "画面の手順に沿って基本設定・R条件・F条件・対応表を設定します。各段階で保存し、最後に検証内容を確認してください。",
    ),
  ],
  "standard-codes": [
    step(
      "standard-base",
      "基本コードを選ぶ",
      "基本コードを検索して選びます。店舗独自項目は使用場所と入力方法を設定し、有効にすると対象画面で使えます。",
    ),
    step(
      "standard-base",
      "選択肢を確認する",
      "基本コードを選ぶと、右側に選択肢が表示されます。追加や編集はそこで行い、編集を保存すると閉じます。無効な項目は一覧条件を切り替えて確認できます。",
    ),
  ],
  seats: [
    step(
      "seat-controls",
      "席を管理する",
      "席種・定員と予約に使う席を確認する画面です。オーナーは『席を登録』から追加できます。",
    ),
    step(
      "seat-table",
      "席を確認する",
      "席名・席種・コード・定員を確認します。オーナーは『席を登録』で追加し、各行の編集から変更します。使用中の席の変更には制約があります。",
    ),
  ],
  staff: [
    step(
      "staff-controls",
      "一覧を切り替える",
      "在籍中・退職者リストを切り替えられます。オーナーは新規登録から担当者を追加できます。",
    ),
    step(
      "staff-table",
      "担当者を確認する",
      "在籍中と退職者リストを切り替えて確認します。オーナーは新規登録や各担当者の操作から編集・ログイン管理を行います。",
    ),
  ],
  password: [
    step(
      "password-form",
      "自分のパスワードを変更する",
      "現在のパスワード、新しいパスワード、確認入力を指定し、変更ボタンで保存します。忘れた場合は管理者へ再設定を依頼してください。",
    ),
  ],
  login: [
    step(
      "login-form",
      "担当者を選んでログインする",
      "自分の担当者を選び、本人のパスワードを入力してログインします。共有端末でも自分の担当者を使ってください。",
    ),
  ],
};
export function pageGuideSteps(
  pathname: string,
  role?: string,
): PageGuideStep[] {
  return (pages[guideForPath(pathname)?.id ?? ""] ?? []).filter(
    (s) => !s.resource || canWrite(role, s.resource),
  );
}
// セレクタを一元化し、隠れたタブや未ロードの対象を別の場所で代用しない。
export function guideTarget(target: string): HTMLElement | null {
  const attribute = target.startsWith("page:")
    ? "data-page-guide"
    : "data-guide-target";
  const value = target.replace(/^page:/, "");
  const visible = Array.from(
    document.querySelectorAll<HTMLElement>(`[${attribute}="${value}"]`),
  ).find((el) =>
    Array.from(el.getClientRects()).some(
      (rect) => rect.width > 0 && rect.height > 0,
    ),
  );
  // ページの実セクションは代用しない。閉じたメニューの概要だけ開閉入口を示す。
  return (
    visible ??
    (!target.startsWith("page:") && target !== "navigation"
      ? guideTarget("navigation")
      : null)
  );
}
