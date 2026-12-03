import { createRef } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppearanceProvider } from "../AppearanceProvider";
import { AppearanceSettingsDialog } from "../AppearanceSettingsDialog";
import { ACCENT_STORAGE_KEY } from "../presets";

function renderSettings() {
  return render(
    <AppearanceProvider>
      <AppearanceSettingsDialog
        open
        onOpenChange={() => {}}
        returnFocusTo={createRef()}
      />
    </AppearanceProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute("data-accent");
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.removeAttribute("data-accent");
});

describe("表示設定", () => {
  it("保存値を復元し、キーボードで変更して標準に戻せる", async () => {
    localStorage.setItem(ACCENT_STORAGE_KEY, "teal");
    const user = userEvent.setup();
    renderSettings();
    const teal = screen.getByRole("radio", { name: "青緑" });
    expect(teal).toBeChecked();
    await user.click(teal);
    expect(teal).toHaveFocus();
    // Radixは次のタスクでフォーカスを移すため、移動完了までキーを保持する。
    await user.keyboard("{ArrowRight>}");
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "緑" })).toBeChecked(),
    );
    await user.keyboard("{/ArrowRight}");
    expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBe("green");
    expect(document.documentElement).toHaveAttribute("data-accent", "green");
    await user.click(screen.getByRole("button", { name: "標準に戻す" }));
    expect(screen.getByRole("radio", { name: "青（標準）" })).toBeChecked();
    expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBe("blue");
  });

  it("他タブの変更と設定削除を反映する", async () => {
    renderSettings();
    act(() =>
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: ACCENT_STORAGE_KEY,
          newValue: "rose",
        }),
      ),
    );
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "ローズ" })).toBeChecked(),
    );
    expect(document.documentElement).toHaveAttribute("data-accent", "rose");
    act(() =>
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: ACCENT_STORAGE_KEY,
          newValue: null,
        }),
      ),
    );
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "青（標準）" })).toBeChecked(),
    );
  });

  it("保存された不正な配色を標準へ戻す", async () => {
    localStorage.setItem(ACCENT_STORAGE_KEY, "unknown-color");
    renderSettings();
    await waitFor(() =>
      expect(document.documentElement).toHaveAttribute("data-accent", "blue"),
    );
    expect(screen.getByRole("radio", { name: "青（標準）" })).toBeChecked();
    expect(localStorage.getItem(ACCENT_STORAGE_KEY)).toBe("blue");
  });

  it("保存禁止でも画面へ適用し、再読込で復元できないことを通知する", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    const user = userEvent.setup();
    renderSettings();
    await user.click(screen.getByRole("radio", { name: "紫" }));
    expect(screen.getByRole("radio", { name: "紫" })).toBeChecked();
    expect(document.documentElement).toHaveAttribute("data-accent", "violet");
    expect(screen.getByRole("alert")).toHaveTextContent("今回のみ適用");
  });
});
