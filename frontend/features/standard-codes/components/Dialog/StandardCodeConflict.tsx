"use client";
import { Button } from "@/components/ui/button";

const labels: Record<string, string> = {
  name: "名称",
  label: "表示名",
  description: "説明",
  active: "有効",
  usage_place_id: "使用場所ID",
  input_type: "入力方法",
  input_group: "グループ",
  display_color: "表示色",
};
// 入力はフォームに残したまま、明示的に最新の版を採用してから再編集する。
export function StandardCodeConflict({
  input,
  latest,
  onAccept,
}: {
  input: Record<string, unknown>;
  latest: Record<string, unknown>;
  onAccept: () => void;
}) {
  const display = (value: unknown) =>
    value === true
      ? "有効"
      : value === false
        ? "無効"
        : String(value ?? "未設定");
  return (
    <section
      className="space-y-3 rounded-lg bg-muted p-3"
      aria-label="最新内容との比較"
    >
      <p>
        他の担当者が変更しました。入力は保持しています。最新内容を確認してから再編集してください。
      </p>
      <table className="w-full text-sm">
        <thead>
          <tr>
            <th>項目</th>
            <th>自分の入力</th>
            <th>最新の保存内容</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(input)
            .filter(([key]) => key !== "lock_version")
            .map(([key, value]) => (
              <tr key={key}>
                <th>{labels[key] ?? key}</th>
                <td className="break-all">{display(value)}</td>
                <td className="break-all">{display(latest[key])}</td>
              </tr>
            ))}
        </tbody>
      </table>
      <Button type="button" variant="outline" onClick={onAccept}>
        最新内容を確認して入力を維持
      </Button>
    </section>
  );
}
