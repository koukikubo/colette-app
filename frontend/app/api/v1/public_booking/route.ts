import {
  CLOSED,
  failure,
  forward,
  readBody,
  rejectSubmission,
  upstream,
} from "@/features/public-booking/server";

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
  return forward(
    target,
    ({ first_date, last_date, max_guests, times, cancelable }) => {
      if (
        typeof first_date === "string" &&
        typeof last_date === "string" &&
        Number.isInteger(max_guests) &&
        typeof cancelable === "boolean" &&
        Array.isArray(times) &&
        times.every(
          (time: unknown) =>
            typeof time === "string" && /^\d{2}:\d{2}$/.test(time),
        )
      )
        return { first_date, last_date, max_guests, times, cancelable };
    },
  );
}

export async function POST(request: Request) {
  const target = upstream(request);
  if (!target) return failure(503, "booking_closed", CLOSED);
  const rejected = rejectSubmission(request, target);
  if (rejected) return rejected;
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
    const { booking } = (await readBody(request)) as {
      booking: Record<string, unknown>;
    };
    const { date, time, guest_count, name, phone } = booking;
    if (
      typeof date !== "string" ||
      typeof time !== "string" ||
      typeof guest_count !== "number" ||
      typeof name !== "string" ||
      typeof phone !== "string"
    )
      throw new Error();
    body = JSON.stringify({
      booking: { date, time, guest_count, name, phone },
    });
  } catch {
    return failure(400, "invalid_input", "予約内容を確認してください。");
  }
  target.headers.set("Content-Type", "application/json");
  target.headers.set("Idempotency-Key", key);
  return forward(
    target,
    ({ reference, date, time, guest_count }) => {
      if (
        typeof reference === "string" &&
        /^[0-9A-F]{16}$/.test(reference) &&
        typeof date === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        typeof time === "string" &&
        /^\d{2}:\d{2}$/.test(time) &&
        Number.isInteger(guest_count)
      )
        return { reference, date, time, guest_count };
    },
    body,
  );
}
