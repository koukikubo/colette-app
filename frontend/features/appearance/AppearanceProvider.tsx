"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppearanceSettingsDialog } from "./AppearanceSettingsDialog";
import { ThemeProvider, useTheme } from "next-themes";
import {
  ACCENT_STORAGE_KEY,
  DEFAULT_ACCENT,
  accentIds,
  isAccent,
} from "./presets";

const attributeValues = Object.fromEntries(accentIds.map((id) => [id, id]));

const OpenSettingsContext = createContext<
  (trigger: HTMLButtonElement | null) => void
>(() => {});
export function useOpenAppearanceSettings() {
  return useContext(OpenSettingsContext);
}

// サイドバーがモバイル表示へ切り替わっても、開いている設定と入力を失わない位置に置く。
function AppearanceSettingsSurface({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const returnFocusTo = useRef<HTMLButtonElement>(null);
  const openSettings = useCallback((trigger: HTMLButtonElement | null) => {
    returnFocusTo.current = trigger;
    setOpen(true);
  }, []);
  return (
    <OpenSettingsContext.Provider value={openSettings}>
      {children}
      <AppearanceSettingsDialog
        open={open}
        onOpenChange={setOpen}
        returnFocusTo={returnFocusTo}
      />
    </OpenSettingsContext.Provider>
  );
}

// 保存値が旧版・不正値だった場合も、CSSと選択表示を標準色へそろえる。
function ValidateAccent() {
  const { theme, setTheme } = useTheme();
  useEffect(() => {
    if (theme !== undefined && !isAccent(theme)) setTheme(DEFAULT_ACCENT);
  }, [theme, setTheme]);
  return null;
}

// 既存依存の初期描画前スクリプトとタブ間同期を利用する。明暗のclassは変更しない。
export function AppearanceProvider({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider
      attribute="data-accent"
      value={attributeValues}
      storageKey={ACCENT_STORAGE_KEY}
      defaultTheme={DEFAULT_ACCENT}
      themes={accentIds}
      enableSystem={false}
      enableColorScheme={false}
    >
      <ValidateAccent />
      <AppearanceSettingsSurface>{children}</AppearanceSettingsSurface>
    </ThemeProvider>
  );
}
