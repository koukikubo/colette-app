import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { StandardCodeFormDialog } from "../components/Dialog/StandardCodeFormDialog";
import { StandardCodeConflict } from "../components/Dialog/StandardCodeConflict";

it("競合の比較中と最新版を採用した後も自分の入力を保持する", async () => {
  const record = {
    id: 1,
    lock_version: 0,
    system_key: null,
    display_code: "00001",
    name: "初期",
    description: "説明",
    position: 1,
    active: true,
  };
  const props = {
    open: true,
    mode: "edit" as const,
    standardCode: record,
    errorMessage: null,
    onOpenChange: vi.fn(),
    onSubmit: vi.fn(),
  };
  const view = render(<StandardCodeFormDialog {...props} />);
  await userEvent.clear(screen.getByLabelText("名称"));
  await userEvent.type(screen.getByLabelText("名称"), "自分の入力");
  const accept = vi.fn();
  view.rerender(
    <StandardCodeFormDialog
      {...props}
      conflict={
        <StandardCodeConflict
          input={{ name: "自分の入力", active: true }}
          latest={{ name: "最新の名前", active: false }}
          onAccept={accept}
        />
      }
    />,
  );
  expect(screen.getByRole("button", { name: "更新" })).toBeDisabled();
  expect(screen.getByText("最新の名前")).toBeVisible();
  await userEvent.click(
    screen.getByRole("button", { name: "最新内容を確認して入力を維持" }),
  );
  expect(accept).toHaveBeenCalledOnce();
  view.rerender(
    <StandardCodeFormDialog
      {...props}
      standardCode={{ ...record, name: "最新の名前", lock_version: 1 }}
    />,
  );
  expect(screen.getByLabelText("名称")).toHaveValue("自分の入力");
  expect(screen.getByRole("button", { name: "更新" })).toBeEnabled();
});
