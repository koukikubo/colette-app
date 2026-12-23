import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/v1/public_booking/route";
import { POST as cancel } from "@/app/api/v1/public_booking/cancel/route";
import { POST as lookup } from "@/app/api/v1/public_booking/lookup/route";
import { proxy } from "@/proxy";

const origin = "https://reserve.example.test";
const endpoint = `${origin}/api/v1/public_booking`;
const booking = {
  date: "2026-12-25",
  time: "18:00",
  guest_count: 2,
  name: "予約テスト",
  phone: "09000000000",
};
const upstream = vi.fn();

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("PUBLIC_BOOKING_ORIGIN", origin);
  vi.stubEnv(
    "PUBLIC_BOOKING_PROXY_SECRET",
    "synthetic-spec-proxy-secret-32-characters",
  );
  vi.stubEnv("RAILS_API_URL", "http://rails.test:3000");
  upstream.mockReset();
  vi.stubGlobal("fetch", upstream);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function submission(
  url = endpoint,
  requestOrigin = origin,
  body = JSON.stringify({ booking }),
) {
  return new Request(url, {
    method: "POST",
    body,
    headers: {
      Host: "reserve.example.test",
      Origin: requestOrigin,
      Cookie: "staff_session=synthetic",
      "Content-Type": "application/json",
      "Idempotency-Key": "01234567-89ab-4cde-8765-43210fedcba9",
      "X-Colette-Client-IP": "192.0.2.1",
      "X-Forwarded-For": "192.0.2.2",
      "X-CSRF-Token": "synthetic",
    },
  });
}

it("予約の許可項目だけ転送し、受付番号と日時・人数以外の応答とCookieを捨てる", async () => {
  upstream.mockResolvedValue(
    Response.json(
      {
        status: "success",
        data: {
          reference: "1234567890ABCDEF",
          ...booking,
          reservation: booking,
        },
      },
      { status: 201, headers: { "Set-Cookie": "staff_session=synthetic" } },
    ),
  );
  const response = await POST(
    submission(
      endpoint,
      origin,
      JSON.stringify({
        booking: { ...booking, created_by_staff_id: 123 },
      }),
    ),
  );
  const [url, request] = upstream.mock.calls[0];
  expect(url.toString()).toBe("http://rails.test:3000/api/v1/public_booking");
  expect(JSON.parse(request.body)).toEqual({ booking });
  expect(request.headers.get("X-Booking-Client-IP")).toBe("192.0.2.1");
  expect(request.headers.get("Cookie")).toBeNull();
  expect(request.headers.get("X-CSRF-Token")).toBeNull();
  expect(response.headers.get("Set-Cookie")).toBeNull();
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual({
    status: "success",
    data: {
      reference: "1234567890ABCDEF",
      date: "2026-12-25",
      time: "18:00",
      guest_count: 2,
    },
  });
});

it("異なるOrigin、URLに入力を含む送信、サイズ超過を上流へ渡さない", async () => {
  expect(
    (await POST(submission(endpoint, "https://other.example.test"))).status,
  ).toBe(403);
  expect((await POST(submission(endpoint + "?phone=09000000000"))).status).toBe(
    400,
  );
  expect(
    (await POST(submission(endpoint, origin, " ".repeat(2049)))).status,
  ).toBe(400);
  expect(upstream).not.toHaveBeenCalled();
});

it.each(["already_booked", "booking_canceled"])(
  "受付済み・取消済みの%sを確定した結果として固定文言で返す",
  async (code) => {
    upstream.mockResolvedValue(
      Response.json({ code, message: booking.name }, { status: 409 }),
    );
    const response = await POST(submission());
    const payload = await response.json();
    expect(response.status).toBe(409);
    expect(payload.code).toBe(code);
    expect(payload.message).toContain("店舗にお問い合わせください");
    expect(payload.message).not.toContain(booking.name);
  },
);

it.each([
  ["lookup", lookup],
  ["cancel", cancel],
])(
  "%s は番号と電話番号だけを渡し、予約の必要項目だけを返す",
  async (action, post) => {
    const booked = {
      date: "2026-12-25",
      time: "18:00",
      guest_count: 2,
      state: "cancelable",
      lock_version: 4,
    };
    const cancellation = {
      reference: "1234567890ABCDEF",
      phone: "09000000000",
      ...(action === "cancel" && { lock_version: 4 }),
    };
    upstream.mockResolvedValue(
      Response.json({
        status: "success",
        data: { ...booked, reservation_name: booking.name },
      }),
    );
    const send = (requestOrigin: string) =>
      post(
        submission(
          `${endpoint}/${action}`,
          requestOrigin,
          JSON.stringify({ cancellation: { ...cancellation, id: 1 } }),
        ),
      );

    expect((await send("https://other.example.test")).status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();

    const response = await send(origin);
    const [url, request] = upstream.mock.calls[0];
    expect(url.toString()).toBe(
      `http://rails.test:3000/api/v1/public_booking/${action}`,
    );
    expect(JSON.parse(request.body)).toEqual({ cancellation });
    expect(request.headers.get("Cookie")).toBeNull();
    expect(await response.json()).toEqual({ status: "success", data: booked });
    expect(
      proxy(
        new NextRequest(`${endpoint}/${action}`, {
          headers: { Host: "reserve.example.test" },
        }),
      ).status,
    ).toBe(200);
  },
);

it("空き照会を段階的に閉じ、同じエラーコードでも内部例外や入力を返さない", async () => {
  const request = new Request(
    endpoint + "?date=2026-12-25&guest_count=2&ignored=1",
    {
      headers: {
        Host: "reserve.example.test",
        "X-Colette-Client-IP": "192.0.2.1",
      },
    },
  );
  upstream.mockResolvedValue(
    Response.json(
      { code: "booking_closed", message: booking.name },
      { status: 503 },
    ),
  );
  const response = await GET(request);
  expect(upstream.mock.calls[0][0].search).toBe(
    "?date=2026-12-25&guest_count=2",
  );
  expect((await response.json()).message).not.toContain(booking.name);
  vi.stubEnv("PUBLIC_BOOKING_ORIGIN", "");
  expect((await GET(request)).status).toBe(503);
  expect(upstream).toHaveBeenCalledTimes(1);
});

it("予約用ホストではスタッフ画面とスタッフAPIを開けない", () => {
  for (const path of [
    "/login",
    "/api/v1/staff/login_options",
    "/reservations",
  ]) {
    expect(
      proxy(
        new NextRequest(origin + path, {
          headers: { Host: "reserve.example.test" },
        }),
      ).status,
    ).toBe(404);
  }
  expect(
    proxy(
      new NextRequest(origin + "/book", {
        headers: { Host: "reserve.example.test" },
      }),
    ).status,
  ).toBe(200);
  expect(
    proxy(
      new NextRequest("https://staff.example.test/login", {
        headers: { Host: "staff.example.test" },
      }),
    ).status,
  ).toBe(200);
});
