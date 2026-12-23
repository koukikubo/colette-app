import { isIP } from "node:net";

const NO_STORE = { "Cache-Control": "no-store" };
export const CLOSED = "現在Web予約を受け付けていません。";
const MESSAGES = {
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
  booking_not_found:
    "ご予約が見つかりません。予約番号と電話番号を確認してください。",
  cancel_refused:
    "このご予約はWebでは取り消せません。店舗にお問い合わせください。",
  booking_changed: "ご予約の内容が変更されています。もう一度確認してください。",
  rate_limited: "しばらく待ってから再試行してください。",
};

export function failure(status: number, code: string, message: string) {
  return Response.json(
    { status: "error", code, message, errors: [] },
    { status, headers: NO_STORE },
  );
}

export function upstream(request: Request, action = "") {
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
      url: new URL("/api/v1/public_booking" + action, rails),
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

export type Upstream = NonNullable<ReturnType<typeof upstream>>;

// 応答は pick が選んだ項目だけを返す。型が合わなければ通信失敗として扱う。
export async function forward(
  { url, headers }: Upstream,
  pick: (data: Record<string, unknown>) => object | undefined,
  body?: string,
) {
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
      if (
        typeof payload.code !== "string" ||
        !Object.hasOwn(MESSAGES, payload.code)
      )
        throw new Error();
      const code = payload.code as keyof typeof MESSAGES;
      const rejected = failure(response.status, code, MESSAGES[code]);
      if (code === "rate_limited") rejected.headers.set("Retry-After", "60");
      return rejected;
    }
    const data = pick(payload.data ?? {});
    if (!data) throw new Error();
    return Response.json(
      { status: "success", data },
      { status: response.status, headers: NO_STORE },
    );
  } catch {
    return failure(
      502,
      "upstream_unavailable",
      "通信状況を確認して再試行してください。",
    );
  }
}

// 別サイトからの送信と、URLに入力を含む送信を上流へ渡さない。
export function rejectSubmission(request: Request, target: Upstream) {
  if (request.headers.get("Origin") !== target.origin)
    return failure(403, "invalid_origin", "予約ページを開き直してください。");
  if (
    request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !==
      "application/json" ||
    new URL(request.url).search
  )
    return failure(400, "invalid_input", "入力内容を確認してください。");
}

export async function readBody(
  request: Request,
): Promise<Record<string, unknown>> {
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
    return JSON.parse(body + decoder.decode()) as Record<string, unknown>;
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

const STATES = ["cancelable", "canceled", "closed"];

export async function postCancellation(
  request: Request,
  action: "/lookup" | "/cancel",
) {
  const target = upstream(request, action);
  if (!target) return failure(503, "booking_closed", CLOSED);
  const rejected = rejectSubmission(request, target);
  if (rejected) return rejected;
  let body: string;
  try {
    const { cancellation } = (await readBody(request)) as {
      cancellation: {
        reference: unknown;
        phone: unknown;
        lock_version?: unknown;
      };
    };
    const { reference, phone, lock_version } = cancellation;
    if (
      typeof reference !== "string" ||
      typeof phone !== "string" ||
      (action === "/cancel" && !Number.isInteger(lock_version))
    )
      throw new Error();
    body = JSON.stringify({
      cancellation:
        action === "/cancel"
          ? { reference, phone, lock_version }
          : { reference, phone },
    });
  } catch {
    return failure(400, "invalid_input", "入力内容を確認してください。");
  }
  target.headers.set("Content-Type", "application/json");
  return forward(
    target,
    ({ date, time, guest_count, state, lock_version }) => {
      if (
        typeof date === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        typeof time === "string" &&
        /^\d{2}:\d{2}$/.test(time) &&
        Number.isInteger(guest_count) &&
        Number.isInteger(lock_version) &&
        STATES.includes(state as string)
      )
        return { date, time, guest_count, state, lock_version };
    },
    body,
  );
}
