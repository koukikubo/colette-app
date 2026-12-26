import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { BookingForm } from "../BookingForm";

const REFERENCE = "1234567890ABCDEF";
const booked = {
  date: "2026-12-25",
  time: "18:00",
  guest_count: 2,
  lock_version: 4,
};

let cancelable: boolean;
let replies: Record<string, () => Response>;
let sent: { action: string; body: unknown }[];

function success(data: object, status = 200) {
  return Response.json({ status: "success", data }, { status });
}

function rejection(status: number, code: string, message: string) {
  return Response.json({ status: "error", code, message }, { status });
}

beforeEach(() => {
  window.sessionStorage.clear();
  cancelable = true;
  sent = [];
  replies = {
    lookup: () => success({ ...booked, state: "cancelable" }),
    cancel: () => success({ ...booked, state: "canceled" }),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method !== "POST")
        return success({
          first_date: "2026-12-25",
          last_date: "2027-01-24",
          max_guests: 6,
          times: ["18:00"],
          cancelable,
        });
      const action = url.split("/").pop() ?? "";
      if (action === "public_booking")
        return success(
          { reference: REFERENCE, ...JSON.parse(String(init.body)).booking },
          201,
        );
      sent.push({ action, body: JSON.parse(String(init.body)) });
      return replies[action]();
    }),
  );
});

async function openCancellation() {
  const user = userEvent.setup();
  render(<BookingForm />);
  await user.click(
    await screen.findByRole("button", { name: /予約を取り消す/ }),
  );
  await user.type(screen.getByLabelText("予約番号"), REFERENCE);
  await user.type(screen.getByLabelText("電話番号"), "09000000000");
  await user.click(screen.getByRole("button", { name: "予約を確認する" }));
  return user;
}

it("予約の完了画面から取り消し、お客様情報を残して取り直せる", async () => {
  const user = userEvent.setup();
  render(<BookingForm />);
  await user.click(await screen.findByRole("button", { name: "18:00" }));
  await user.click(screen.getByRole("button", { name: "お客様情報へ進む" }));
  await user.type(screen.getByLabelText("お名前"), "予約テスト");
  await user.type(screen.getByLabelText("電話番号"), "09000000000");
  await user.click(screen.getByRole("button", { name: "予約内容を確認する" }));
  await user.click(screen.getByRole("button", { name: "この内容で予約する" }));
  await user.click(
    await screen.findByRole("button", { name: /取り消して取り直す/ }),
  );

  expect(screen.getByLabelText("予約番号")).toHaveValue(REFERENCE);
  await user.click(screen.getByRole("button", { name: "予約を確認する" }));
  await screen.findByRole("heading", { name: "この予約を取り消しますか？" });
  expect(screen.getByText(/12月25日/)).toHaveTextContent("18:00 ・ 2名");
  expect(sent.map(({ action }) => action)).toEqual(["lookup"]);

  await user.click(screen.getByRole("button", { name: "予約を取り消す" }));
  expect(
    await screen.findByRole("heading", { name: "予約を取り消しました" }),
  ).toHaveFocus();
  expect(sent[1]).toEqual({
    action: "cancel",
    body: {
      cancellation: {
        reference: REFERENCE,
        phone: "09000000000",
        lock_version: 4,
      },
    },
  });

  await user.click(screen.getByRole("button", { name: "予約を取り直す" }));
  await user.click(await screen.findByRole("button", { name: "18:00" }));
  await user.click(screen.getByRole("button", { name: "お客様情報へ進む" }));
  expect(screen.getByLabelText("お名前")).toHaveValue("予約テスト");
});

it("見つからない場合は入力を残し、取り消しの操作を出さない", async () => {
  replies.lookup = () =>
    rejection(404, "booking_not_found", "ご予約が見つかりません。");
  await openCancellation();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "ご予約が見つかりません。",
  );
  expect(screen.getByLabelText("予約番号")).toHaveValue(REFERENCE);
  expect(
    screen.queryByRole("button", { name: "予約を取り消す" }),
  ).not.toBeInTheDocument();
});

it("確認中に締切を過ぎたら、店舗への連絡を案内する", async () => {
  replies.cancel = () => rejection(409, "cancel_refused", "取り消せません。");
  const user = await openCancellation();
  await user.click(
    await screen.findByRole("button", { name: "予約を取り消す" }),
  );
  await screen.findByRole("heading", { name: "Webでは取り消せません" });
  expect(
    screen.queryByRole("button", { name: "予約を取り消す" }),
  ).not.toBeInTheDocument();
});

it("照会後に内容が変わっていたら、最新の内容を見せてから取り消す", async () => {
  const user = await openCancellation();
  await screen.findByText(/2名/);
  replies.cancel = () =>
    rejection(409, "booking_changed", "変更されています。");
  replies.lookup = () =>
    success({
      ...booked,
      guest_count: 3,
      lock_version: 5,
      state: "cancelable",
    });
  await user.click(screen.getByRole("button", { name: "予約を取り消す" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "変更されています",
  );
  expect(screen.getByText(/3名/)).toBeInTheDocument();

  replies.cancel = () => success({ ...booked, state: "canceled" });
  await user.click(screen.getByRole("button", { name: "予約を取り消す" }));
  await screen.findByRole("heading", { name: "予約を取り消しました" });
  expect(sent.at(-1)?.body).toMatchObject({
    cancellation: { lock_version: 5 },
  });
});

it("取り消しの応答を失っても、同じ画面からやり直せる", async () => {
  replies.cancel = () => {
    throw new TypeError("network");
  };
  const user = await openCancellation();
  await user.click(
    await screen.findByRole("button", { name: "予約を取り消す" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("もう一度");
  replies.cancel = () => success({ ...booked, state: "canceled" });
  await user.click(screen.getByRole("button", { name: "予約を取り消す" }));
  await screen.findByRole("heading", { name: "予約を取り消しました" });
});

it("店舗がWeb取り消しを受け付けていなければ入口を出さない", async () => {
  cancelable = false;
  render(<BookingForm />);
  await screen.findByRole("button", { name: "18:00" });
  expect(
    screen.queryByRole("button", { name: /取り消す/ }),
  ).not.toBeInTheDocument();
});
