// 保存するのは配色IDだけ。担当者・権限・業務データとは独立したブラウザ設定。
export const ACCENT_STORAGE_KEY = "colette-accent-v1";
export const DEFAULT_ACCENT = "blue";
export const accentPresets = [
  { id: "blue", label: "青（標準）" },
  { id: "teal", label: "青緑" },
  { id: "green", label: "緑" },
  { id: "violet", label: "紫" },
  { id: "rose", label: "ローズ" },
  { id: "amber", label: "琥珀" },
] as const;
export type Accent = (typeof accentPresets)[number]["id"];
export const accentIds = accentPresets.map(({ id }) => id);
export function isAccent(value: unknown): value is Accent {
  return accentPresets.some(({ id }) => id === value);
}
