"use client";

import { useState, type RefObject } from "react";
import { useTheme } from "next-themes";
import { CheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ACCENT_STORAGE_KEY,
  DEFAULT_ACCENT,
  accentPresets,
  isAccent,
  type Accent,
} from "./presets";

// 業務フォームの内容を保持したまま、全画面共通の配色だけを即時変更する。
export function AppearanceSettingsDialog({
  open,
  onOpenChange,
  returnFocusTo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocusTo: RefObject<HTMLButtonElement | null>;
}) {
  const { theme, setTheme } = useTheme();
  const selected = isAccent(theme) ? theme : DEFAULT_ACCENT;
  const [saveFailed, setSaveFailed] = useState(false);

  function chooseAccent(accent: Accent) {
    setTheme(accent);
    // 保存禁止・容量不足でも配色変更は使える。次回復元できないことだけを伝える。
    try {
      setSaveFailed(window.localStorage.getItem(ACCENT_STORAGE_KEY) !== accent);
    } catch {
      setSaveFailed(true);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // 端末回転などで元のメニューが消えた場合は、サイドバー開閉ボタンへ戻す。
          const trigger = returnFocusTo.current?.isConnected
            ? returnFocusTo.current
            : document.querySelector<HTMLButtonElement>(
                '[data-slot="sidebar-trigger"]',
              );
          trigger?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>表示設定</DialogTitle>
          <DialogDescription>
            配色を選ぶとすぐに反映され、このブラウザに保存されます。共有端末では担当者を切り替えても同じ配色です。
          </DialogDescription>
        </DialogHeader>
        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="sr-only">アクセントカラー</legend>
          {accentPresets.map(({ id, label }) => (
            <label
              key={id}
              htmlFor={`accent-${id}`}
              className="flex min-h-14 cursor-pointer items-center gap-2 rounded-lg bg-muted/50 p-3 ring-1 ring-border has-[:checked]:ring-2 has-[:checked]:ring-primary"
            >
              <input
                type="radio"
                name="accent-color"
                id={`accent-${id}`}
                value={id}
                checked={selected === id}
                onChange={() => chooseAccent(id)}
                className="size-4 shrink-0 accent-primary"
              />
              <span
                data-accent-swatch={id}
                aria-hidden="true"
                className="size-5 shrink-0 rounded-full"
              />
              <span className="flex-1 text-sm">{label}</span>
              {selected === id && (
                <CheckIcon
                  aria-hidden="true"
                  className="size-4 shrink-0 text-primary"
                />
              )}
            </label>
          ))}
        </fieldset>
        <p className="text-sm text-muted-foreground">
          RFランクの設定色や、キャンセル・警告を表す色は変わりません。
        </p>
        {saveFailed && (
          <p role="alert" className="text-sm">
            このブラウザに保存できませんでした。配色は今回のみ適用され、再読み込みすると元に戻る場合があります。
          </p>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => chooseAccent(DEFAULT_ACCENT)}
          >
            標準に戻す
          </Button>
          <DialogClose asChild>
            <Button>閉じる</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
