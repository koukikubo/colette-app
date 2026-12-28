"use client";

import { useEffect, useRef, useState } from "react";
import type { BookingLookup } from "./types";
import { bookingSummary } from "./date-label";
import styles from "./booking.module.css";

const RETRY = "結果を確認できませんでした。もう一度お試しください。";

export type CancelTarget = { reference: string; phone: string };

// 予約番号と電話番号で照会し、内容を見せてから取り消す。
export function CancelBooking({
  initial,
  onBack,
  onRebook,
}: {
  initial: CancelTarget;
  onBack: () => void;
  onRebook: () => void;
}) {
  const [reference, setReference] = useState(initial.reference);
  const [phone, setPhone] = useState(initial.phone);
  const [booking, setBooking] = useState<BookingLookup | null>(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const pending = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const state = booking?.state;

  useEffect(() => {
    heading.current?.focus();
  }, [state]);

  const request = async (action: "lookup" | "cancel") => {
    const response = await fetch(`/api/v1/public_booking/${action}`, {
      method: "POST",
      credentials: "omit",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cancellation: {
          reference,
          phone,
          ...(action === "cancel" && { lock_version: booking?.lock_version }),
        },
      }),
      signal: AbortSignal.timeout(16_000),
    });
    return { response, payload: await response.json() };
  };

  const send = async (action: "lookup" | "cancel") => {
    if (pending.current) return;
    pending.current = true;
    setSending(true);
    setError("");
    try {
      const { response, payload } = await request(action);
      if (response.ok) {
        setBooking(payload.data);
      } else if (payload.code === "cancel_refused" && booking) {
        // 確認中に締切を過ぎた場合は、取り消しの操作を残さない。
        setBooking({ ...booking, state: "closed" });
      } else if (payload.code === "booking_changed") {
        // 古い内容のまま再送させず、最新の内容を見せてから選び直してもらう。
        const latest = await request("lookup");
        setBooking(latest.response.ok ? latest.payload.data : null);
        setError(payload.message);
      } else {
        setError(response.status >= 500 ? RETRY : (payload.message ?? RETRY));
      }
    } catch {
      setError(RETRY);
    } finally {
      pending.current = false;
      setSending(false);
    }
  };

  const alert = error && (
    <p role="alert" className={styles.notice}>
      {error}
    </p>
  );
  const back = (
    <button
      type="button"
      className={styles.back}
      disabled={sending}
      onClick={onBack}
    >
      取り消さずに戻る
    </button>
  );

  return (
    <section className={styles.card} aria-labelledby="cancel-heading">
      <h2 id="cancel-heading" ref={heading} tabIndex={-1}>
        {state === "canceled"
          ? "予約を取り消しました"
          : state === "closed"
            ? "Webでは取り消せません"
            : state === "cancelable"
              ? "この予約を取り消しますか？"
              : "予約を確認する"}
      </h2>
      {booking ? (
        <>
          <dl className={styles.details}>
            <dt>来店日時</dt>
            <dd>
              {bookingSummary(booking.date, booking.time, booking.guest_count)}
            </dd>
          </dl>
          {state === "cancelable" && (
            <>
              <p className={styles.notice}>
                取り消すとお席は確保されません。取り直す時点で満席の場合があります。
              </p>
              {alert}
              <button
                type="button"
                className={styles.primary}
                disabled={sending}
                onClick={() => void send("cancel")}
              >
                {sending ? "送信中…" : "予約を取り消す"}
              </button>
              {back}
            </>
          )}
          {state === "canceled" && (
            <button type="button" className={styles.primary} onClick={onRebook}>
              予約を取り直す
            </button>
          )}
          {state === "closed" && (
            <>
              <p className={styles.notice}>
                取り消しの受付時間を過ぎているか、来店の処理が済んでいます。店舗にお問い合わせください。
              </p>
              {back}
            </>
          )}
        </>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void send("lookup");
          }}
        >
          <div className={styles.stack}>
            <label>
              予約番号
              <input
                required
                maxLength={24}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={reference}
                onChange={(event) => setReference(event.currentTarget.value)}
              />
            </label>
            <label>
              電話番号
              <input
                type="tel"
                autoComplete="tel"
                required
                maxLength={20}
                value={phone}
                onChange={(event) => setPhone(event.currentTarget.value)}
              />
            </label>
          </div>
          {alert}
          <button type="submit" className={styles.primary} disabled={sending}>
            {sending ? "確認中…" : "予約を確認する"}
          </button>
          {back}
        </form>
      )}
    </section>
  );
}
