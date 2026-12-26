import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { BookingForm } from "../BookingForm";

const availability = {
  status: "success",
  data: {
    first_date: "2026-12-25",
    last_date: "2027-01-24",
    max_guests: 6,
    times: ["18:00", "19:30"],
    cancelable: true,
  },
};

let sentKeys: string[];

function rejectBookingWith(code: string, message: string) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== "POST") return Response.json(availability);
      sentKeys.push(new Headers(init.headers).get("Idempotency-Key") ?? "");
      return Response.json(
        { status: "error", code, message, errors: [] },
        { status: 409 },
      );
    }),
  );
}

async function submitBooking() {
  const user = userEvent.setup();
  render(<BookingForm />);
  await user.click(await screen.findByRole("button", { name: "18:00" }));
  await user.click(screen.getByRole("button", { name: "お客様情報へ進む" }));
  await user.type(screen.getByLabelText("お名前"), "予約テスト");
  await user.type(screen.getByLabelText("電話番号"), "09000000000");
  await user.click(screen.getByRole("button", { name: "予約内容を確認する" }));
  await user.click(screen.getByRole("button", { name: "この内容で予約する" }));
  return user;
}

beforeEach(() => {
  window.sessionStorage.clear();
  sentKeys = [];
});

it.each([
  ["already_booked", "ご予約を承っています。"],
  ["booking_canceled", "このご予約は取り消されています。"],
])(
  "%s の後は同じ内容の予約ボタンを出さず、変更の操作だけを残す",
  async (code, message) => {
    rejectBookingWith(code, message);
    const user = await submitBooking();

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(
      screen.queryByRole("button", { name: /予約する|再試行/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "ご予約の状況をご確認ください" }),
    ).toHaveFocus();
    expect(
      screen.getByRole("button", { name: "お客様情報を修正" }),
    ).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "日時・人数を変更" }));
    expect(
      await screen.findByRole("button", { name: "19:30" }),
    ).toBeInTheDocument();
  },
);

it("取消済みの申込みを確認し直して送っても、新しい予約として扱わない", async () => {
  rejectBookingWith("booking_canceled", "このご予約は取り消されています。");
  const user = await submitBooking();

  await user.click(
    await screen.findByRole("button", { name: "お客様情報を修正" }),
  );
  await user.click(screen.getByRole("button", { name: "予約内容を確認する" }));
  await user.click(screen.getByRole("button", { name: "この内容で予約する" }));
  await screen.findByRole("alert");

  expect(sentKeys).toHaveLength(2);
  expect(sentKeys[1]).toBe(sentKeys[0]);
});

it("応答を失って満席になっても、再読み込み後に同じキーで受付結果を確認できる", async () => {
  const receipt = {
    reference: "1234567890ABCDEF",
    date: "2026-12-25",
    time: "18:00",
    guest_count: 3,
  };
  let times = ["18:00"];
  const replies = [
    () => {
      throw new TypeError("network");
    },
    () =>
      Response.json(
        { status: "error", code: "key_conflict", message: "不一致" },
        { status: 409 },
      ),
    () => Response.json({ status: "success", data: receipt }, { status: 201 }),
  ];
  const bodies: { booking: { name: string } }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== "POST")
        return Response.json({
          ...availability,
          data: { ...availability.data, times },
        });
      sentKeys.push(new Headers(init.headers).get("Idempotency-Key") ?? "");
      bodies.push(JSON.parse(String(init.body)));
      return replies[sentKeys.length - 1]();
    }),
  );
  const user = await submitBooking();
  await screen.findByRole("button", { name: "同じ内容で再試行する" });

  cleanup();
  times = [];
  render(<BookingForm />);
  await screen.findByText(/選べる時間がありません/);
  await user.click(
    screen.getByRole("button", { name: "前回の予約の結果を確認する" }),
  );
  expect(screen.getByText(/12月25日/)).toHaveTextContent("18:00 ・ 2名");

  const confirm = async (name: string) => {
    await user.clear(screen.getByLabelText("お名前"));
    await user.type(screen.getByLabelText("お名前"), name);
    await user.click(
      screen.getByRole("button", { name: "予約内容を確認する" }),
    );
    await user.click(
      screen.getByRole("button", { name: "この内容で予約する" }),
    );
  };
  await user.type(screen.getByLabelText("電話番号"), "09000000000");
  await confirm("入力間違い");
  expect(await screen.findByRole("alert")).toHaveTextContent("一致しません");
  await user.click(screen.getByRole("button", { name: "お客様情報を修正" }));
  await confirm("予約テスト");

  await screen.findByRole("heading", { name: "予約が確定しました" });
  expect(new Set(sentKeys).size).toBe(1);
  expect(bodies[2]).toEqual(bodies[0]);
  // 送信した2名ではなく、店舗が変更した現在の人数を示す。
  expect(screen.getByRole("alert")).toHaveTextContent("店舗が予約内容を変更");
  expect(screen.getByText(/12月25日/)).toHaveTextContent("18:00 ・ 3名");

  await user.click(screen.getByRole("button", { name: "最初の画面へ" }));
  await screen.findByText(/選べる時間がありません/);
  expect(
    screen.queryByRole("button", { name: /前回の予約/ }),
  ).not.toBeInTheDocument();
});
