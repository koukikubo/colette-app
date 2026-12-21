import { isIP } from "node:net";

const NO_STORE = { "Cache-Control": "no-store" };
const CLOSED = "現在Web予約を受け付けていません。";

function failure(status: number, code: string, message: string) {
  return Response.json(
    { status: "error", code, message, errors: [] },
    { status, headers: NO_STORE },
  );
}

function upstream(request: Request) {
  const rails = process.env.RAILS_API_URL;
  const secret = process.env.PUBLIC_BOOKING_PROXY_SECRET ?? "";
  const production = process.env.NODE_ENV === "production";
  const requestUrl = new URL(request.url);
  const host = request.headers.get("host") ?? requestUrl.host;
  const origin =
    process.env.PUBLIC_BOOKING_ORIGIN ??
    (production ? "" : `${requestUrl.protocol}//${host}`);
  const ip = production
    ? request.headers.get("X-Colette-Client-IP")
    : "127.0.0.1";
  if (!rails || secret.length < 32 || !ip || !isIP(ip)) return;
  try {
    const publicUrl = new URL(origin);
    if (
      publicUrl.origin !== origin ||
      (production &&
        (publicUrl.protocol !== "https:" ||
          request.headers.get("host")?.toLowerCase() !== publicUrl.host))
    )
      return;
    return {
      origin,
      url: new URL("/api/v1/public_booking", rails),
      headers: new Headers({
        Accept: "application/json",
        "X-Booking-Proxy-Secret": secret,
        "X-Booking-Client-IP": ip,
      }),
    };
  } catch {
    return;
  }
}

type Upstream = NonNullable<ReturnType<typeof upstream>>;

async function forward({ url, headers }: Upstream, body?: string) {
  try {
    const response = await fetch(url, {
      method: body === undefined ? "GET" : "POST",
      headers,
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.headers.get("Content-Type")?.includes("application/json"))
      throw new Error();
    const payload = await response.json();
    if (!response.ok) {
      const messages = {
        invalid_input: "日付・人数・お名前・電話番号を確認してください。",
        slot_unavailable:
          "この時間は受付できなくなりました。空き枠を選び直してください。",
        key_conflict:
          "送信済みの予約内容と一致しません。店舗にお問い合わせください。",
        already_booked:
          "同じお電話番号で、この時間帯のご予約を承っています。変更・追加は店舗にお問い合わせください。",
        booking_canceled:
          "このご予約は取り消されています。詳しくは店舗にお問い合わせください。",
        booking_closed: CLOSED,
        rate_limited: "しばらく待ってから再試行してください。",
      };
      if (
        typeof payload.code !== "string" ||
        !Object.hasOwn(messages, payload.code)
      )
        throw new Error();
      const code = payload.code as keyof typeof messages;
      const rejected = failure(response.status, code, messages[code]);
      if (code === "rate_limited") rejected.headers.set("Retry-After", "60");
      return rejected;
    }
    const data = payload.data;
    if (body !== undefined) {
      if (
        typeof data?.reference !== "string" ||
        !/^[0-9A-F]{16}$/.test(data.reference)
      )
        throw new Error();
      return Response.json(
        { status: "success", data: { reference: data.reference } },
        { status: response.status, headers: NO_STORE },
      );
    }
    if (
      typeof data?.first_date !== "string" ||
      typeof data?.last_date !== "string" ||
      !Number.isInteger(data?.max_guests) ||
      !Array.isArray(data?.times) ||
      !data.times.every(
        (time: unknown) =>
          typeof time === "string" && /^\d{2}:\d{2}$/.test(time),
      )
    )
      throw new Error();
    const { first_date, last_date, max_guests, times } = data;
    return Response.json(
      { status: "success", data: { first_date, last_date, max_guests, times } },
      { headers: NO_STORE },
    );
  } catch {
    return failure(
      502,
      "upstream_unavailable",
      "通信状況を確認して再試行してください。",
    );
  }
}

async function readBookingBody(request: Request): Promise<string> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2048) throw new Error();
      body += decoder.decode(value, { stream: true });
    }
    const { booking } = JSON.parse(body + decoder.decode()) as {
      booking?: Record<string, unknown>;
    };
    if (!booking) throw new Error();
    const { date, time, guest_count, name, phone } = booking;
    if (
      typeof date !== "string" ||
      typeof time !== "string" ||
      typeof guest_count !== "number" ||
      typeof name !== "string" ||
      typeof phone !== "string"
    ) {
      throw new Error();
    }
    return JSON.stringify({
      booking: { date, time, guest_count, name, phone },
    });
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export function GET(request: Request) {
  const target = upstream(request);
  if (!target) return failure(503, "booking_closed", CLOSED);
  const query = new URL(request.url).searchParams;
  for (const name of ["date", "guest_count"]) {
    const value = query.get(name);
    if (value !== null) {
      const format = name === "date" ? /^\d{4}-\d{2}-\d{2}$/ : /^[1-9]\d?$/;
      if (!format.test(value))
        return failure(400, "invalid_input", "日付と人数を確認してください。");
      target.url.searchParams.set(name, value);
    }
  }
  return forward(target);
}

export async function POST(request: Request) {
  const target = upstream(request);
  if (!target) return failure(503, "booking_closed", CLOSED);
  if (request.headers.get("Origin") !== target.origin) {
    return failure(403, "invalid_origin", "予約ページを開き直してください。");
  }
  if (
    request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !==
      "application/json" ||
    new URL(request.url).search
  ) {
    return failure(400, "invalid_input", "予約内容を確認してください。");
  }
  const key = request.headers.get("Idempotency-Key") ?? "";
  if (
    !/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(
      key,
    )
  ) {
    return failure(400, "invalid_input", "予約ページを開き直してください。");
  }
  let body: string;
  try {
    body = await readBookingBody(request);
  } catch {
    return failure(400, "invalid_input", "予約内容を確認してください。");
  }
  target.headers.set("Content-Type", "application/json");
  target.headers.set("Idempotency-Key", key);
  return forward(target, body);
}
