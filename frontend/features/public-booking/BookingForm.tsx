"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { CancelBooking, type CancelTarget } from "./CancelBooking";
import { bookingSummary } from "./date-label";
import type { BookingAvailability, BookingReceipt } from "./types";
import {
  forgetResendKey,
  pendingBooking,
  resendKeyFor,
  settlePendingBooking,
} from "./resend-key";
import styles from "./booking.module.css";

type Step = "choose" | "contact" | "review" | "done";
type AvailabilityState =
  | { status: "loading" }
  | { status: "ready"; data: BookingAvailability }
  | { status: "error"; message: string; closed: boolean };

const API = "/api/v1/public_booking";
const LOAD_ERROR = "空き状況を取得できませんでした。";
const RETRY_BOOKING =
  "予約の結果を確認できませんでした。同じ内容で再試行してください。";
const RECOVERY_MISMATCH =
  "お名前か電話番号が、送信したときの内容と一致しません。確認して入力し直してください。";
// 保存領域は画面の操作でしか変わらないため、購読せず描画のたびに読む。
const subscribe = () => () => {};
const hasPendingBooking = () => pendingBooking() !== null;
const STEPS = ["日時・人数", "お客様情報", "内容確認"];

export function BookingForm() {
  const [step, setStep] = useState<Step>("choose");
  const [availability, setAvailability] = useState<AvailabilityState>({
    status: "loading",
  });
  const [limits, setLimits] = useState<BookingAvailability | null>(null);
  const [date, setDate] = useState("");
  const [people, setPeople] = useState(1);
  const [time, setTime] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [reload, setReload] = useState(0);
  const [slotNotice, setSlotNotice] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  // 受付済み・取消済みと確定した申込みは、同じ内容では送り直させない。
  const [settled, setSettled] = useState(false);
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState<BookingReceipt | null>(null);
  const [canceling, setCanceling] = useState<CancelTarget | null>(null);
  // 結果を確認中の申込みの再送キー。入力を直しても、別の申込みとして送らない。
  const [recoveryKey, setRecoveryKey] = useState("");
  const unconfirmed = useSyncExternalStore(
    subscribe,
    hasPendingBooking,
    () => false,
  );
  const pending = useRef(false);
  const panelHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (step === "choose" && !slotNotice) return;
    panelHeading.current?.focus();
  }, [step, slotNotice, settled, canceling]);

  useEffect(() => {
    if (step !== "choose") return;
    const controller = new AbortController();
    let active = true;
    const query = date
      ? "?" + new URLSearchParams({ date, guest_count: String(people) })
      : "";

    void (async () => {
      try {
        const res = await fetch(API + query, {
          cache: "no-store",
          credentials: "omit",
          signal: controller.signal,
        });
        const payload = await res.json();
        if (!active) return;
        if (!res.ok) {
          const closed = payload.code === "booking_closed";
          setAvailability({
            status: "error",
            closed,
            message: payload.message ?? LOAD_ERROR,
          });
          return;
        }
        const data = payload.data as BookingAvailability;
        setLimits(data);
        if (!date) {
          setDate(data.first_date);
          setPeople(Math.min(2, data.max_guests));
        } else {
          setAvailability({ status: "ready", data });
        }
      } catch {
        if (active)
          setAvailability({
            status: "error",
            closed: false,
            message: LOAD_ERROR,
          });
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [date, people, reload, step]);

  const changeSlot = () => {
    setTime("");
    setSlotNotice("");
    setAvailability({ status: "loading" });
  };

  // 空き枠を選び直さずに、送信済みの日時・人数で受付結果を確かめる。
  const recover = () => {
    const booking = pendingBooking();
    if (!booking) return;
    setSlotNotice("");
    setDate(booking.slot.date);
    setTime(booking.slot.time);
    setPeople(booking.slot.guest_count);
    setRecoveryKey(booking.key);
    setStep("contact");
  };

  const returnToChoose = () => {
    // 受付範囲を取得できていなければ、過ぎた日付で照会せず最初から読み込む。
    if (!limits) setDate("");
    setRecoveryKey("");
    changeSlot();
    setStep("choose");
  };

  const showReview = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError("");
    setSettled(false);
    setStep("review");
  };

  const submit = async () => {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setSubmitError("");
    try {
      const body = JSON.stringify({
        booking: { date, time, guest_count: people, name, phone },
      });
      const key = await resendKeyFor(
        body,
        { date, time, guest_count: people },
        recoveryKey,
      );
      const response = await fetch(API, {
        method: "POST",
        credentials: "omit",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        body,
        signal: AbortSignal.timeout(16_000),
      });
      const payload = await response.json();
      if (response.ok && typeof payload.data?.reference === "string") {
        forgetResendKey();
        setReceipt(payload.data);
        setUncertain(false);
        setRecoveryKey("");
        setStep("done");
        return;
      }
      if (payload.code === "slot_unavailable") {
        settlePendingBooking();
        setUncertain(false);
        setRecoveryKey("");
        changeSlot();
        setSlotNotice(payload.message);
        setStep("choose");
        return;
      }
      if (
        payload.code === "already_booked" ||
        payload.code === "booking_canceled"
      ) {
        // 取消済みのキーは残す。捨てると、同じ内容の再送が新しい予約として成立する。
        if (payload.code === "already_booked") forgetResendKey();
        else settlePendingBooking();
        setUncertain(false);
        setSettled(true);
        setSubmitError(payload.message);
        return;
      }
      if (payload.code === "key_conflict" && recoveryKey) {
        setUncertain(false);
        setSubmitError(RECOVERY_MISMATCH);
        return;
      }
      if (payload.code === "key_conflict" || response.status >= 500) {
        setUncertain(true);
      }
      setSubmitError(payload.message ?? RETRY_BOOKING);
    } catch {
      setUncertain(true);
      setSubmitError(RETRY_BOOKING);
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  // 日付・人数・お客様情報は残し、間違えた項目だけを直して取り直せるようにする。
  const rebook = () => {
    setCanceling(null);
    setReceipt(null);
    setUncertain(false);
    changeSlot();
    setSlotNotice(
      "予約を取り消しました。日付と人数を確認して、予約を取り直してください。",
    );
    setReload((count) => count + 1);
    setStep("choose");
  };

  const changedByStore =
    receipt !== null &&
    (receipt.date !== date ||
      receipt.time !== time ||
      receipt.guest_count !== people);
  const summary = date ? bookingSummary(date, time, people) : "";
  const activeStep = step === "choose" ? 0 : step === "contact" ? 1 : 2;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerContent}>
          <span className={styles.brand}>おおさか料理 淺井</span>
          <span className={styles.headerLabel}>Web予約</span>
        </div>
      </header>
      <main className={styles.main}>
        <h1>{canceling ? "ご予約の取り消し" : "お席のご予約"}</h1>
        <p className={styles.intro}>
          {canceling
            ? "予約番号と、予約時の電話番号で確認します。"
            : "ご希望の来店日時をお選びください。"}
        </p>
        {canceling && (
          <CancelBooking
            initial={canceling}
            onBack={() => setCanceling(null)}
            onRebook={rebook}
          />
        )}
        {!canceling && step !== "done" && (
          <ol className={styles.steps} aria-label="予約の進み具合">
            {STEPS.map((label, index) => (
              <li
                key={label}
                aria-current={activeStep === index ? "step" : undefined}
              >
                {label}
              </li>
            ))}
          </ol>
        )}
        {!canceling && (
          <section className={styles.card} aria-labelledby="booking-heading">
            {step === "choose" && (
              <>
                <h2 id="booking-heading" ref={panelHeading} tabIndex={-1}>
                  空いている時間を選ぶ
                </h2>
                {slotNotice && (
                  <p role="alert" className={styles.notice}>
                    {slotNotice}
                  </p>
                )}
                {unconfirmed && (
                  <div className={styles.stack}>
                    <p className={styles.notice}>
                      前回送信した予約の結果を確認できていません。取り直す前に、受付済みかどうかをご確認ください。
                    </p>
                    <button
                      type="button"
                      className={styles.primary}
                      onClick={recover}
                    >
                      前回の予約の結果を確認する
                    </button>
                  </div>
                )}
                {limits && (
                  <div className={styles.fields}>
                    <label>
                      来店日
                      <input
                        type="date"
                        min={limits.first_date}
                        max={limits.last_date}
                        value={date}
                        onChange={(event) => {
                          changeSlot();
                          setDate(event.currentTarget.value);
                        }}
                      />
                    </label>
                    <label>
                      人数
                      <select
                        value={people}
                        onChange={(event) => {
                          changeSlot();
                          setPeople(Number(event.currentTarget.value));
                        }}
                      >
                        {Array.from(
                          { length: limits.max_guests },
                          (_, index) => index + 1,
                        ).map((count) => (
                          <option key={count} value={count}>
                            {count}名
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}
                {availability.status === "loading" && (
                  <p role="status" className={styles.muted}>
                    空き状況を確認しています…
                  </p>
                )}
                {availability.status === "error" && (
                  <div className={styles.stack}>
                    <p role="alert">{availability.message}</p>
                    {!availability.closed && (
                      <button
                        type="button"
                        className={styles.primary}
                        onClick={() => {
                          setAvailability({ status: "loading" });
                          setReload((count) => count + 1);
                        }}
                      >
                        再取得する
                      </button>
                    )}
                  </div>
                )}
                {availability.status === "ready" && (
                  <>
                    {availability.data.times.length ? (
                      <>
                        <p className={styles.muted}>ご来店時刻</p>
                        <div
                          role="group"
                          className={styles.slots}
                          aria-label="ご来店時刻"
                        >
                          {availability.data.times.map((slot) => (
                            <button
                              key={slot}
                              type="button"
                              className={styles.slot}
                              aria-pressed={slot === time}
                              onClick={() => {
                                setTime(slot);
                                setSlotNotice("");
                              }}
                            >
                              {slot}
                            </button>
                          ))}
                        </div>
                        <p aria-live="polite" className={styles.selection}>
                          {summary}
                        </p>
                        <button
                          type="button"
                          className={styles.primary}
                          disabled={!time}
                          onClick={() => setStep("contact")}
                        >
                          お客様情報へ進む
                        </button>
                      </>
                    ) : (
                      <p role="status">
                        選べる時間がありません。別の日をお選びください。
                      </p>
                    )}
                  </>
                )}
              </>
            )}
            {step === "contact" && (
              <>
                <h2 id="booking-heading" ref={panelHeading} tabIndex={-1}>
                  お客様情報
                </h2>
                <p className={styles.selection}>{summary}</p>
                {recoveryKey && (
                  <p className={styles.muted}>
                    送信したときと同じお名前・電話番号を入力してください。
                  </p>
                )}
                <form onSubmit={showReview}>
                  <div className={styles.stack}>
                    <label>
                      お名前
                      <input
                        autoComplete="name"
                        required
                        maxLength={50}
                        value={name}
                        onChange={(event) => setName(event.currentTarget.value)}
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
                        onChange={(event) =>
                          setPhone(event.currentTarget.value)
                        }
                      />
                    </label>
                  </div>
                  <button type="submit" className={styles.primary}>
                    予約内容を確認する
                  </button>
                </form>
                <button
                  type="button"
                  className={styles.back}
                  onClick={returnToChoose}
                >
                  日時・人数を変更
                </button>
              </>
            )}
            {step === "review" && (
              <>
                <h2 id="booking-heading" ref={panelHeading} tabIndex={-1}>
                  {settled
                    ? "ご予約の状況をご確認ください"
                    : "この内容で予約しますか？"}
                </h2>
                <dl className={styles.details}>
                  <dt>来店日時</dt>
                  <dd>{summary}</dd>
                  <dt>お名前</dt>
                  <dd>{name}</dd>
                  <dt>電話番号</dt>
                  <dd>{phone}</dd>
                </dl>
                {submitError && (
                  <p role="alert" className={styles.notice}>
                    {submitError}
                  </p>
                )}
                {settled ? (
                  <button
                    key="change"
                    type="button"
                    className={styles.primary}
                    onClick={returnToChoose}
                  >
                    日時・人数を変更
                  </button>
                ) : (
                  <button
                    key="submit"
                    type="button"
                    className={styles.primary}
                    disabled={saving}
                    onClick={() => void submit()}
                  >
                    {saving
                      ? "送信中…"
                      : uncertain
                        ? "同じ内容で再試行する"
                        : "この内容で予約する"}
                  </button>
                )}
                {!uncertain && (
                  <button
                    type="button"
                    className={styles.back}
                    disabled={saving}
                    onClick={() => setStep("contact")}
                  >
                    お客様情報を修正
                  </button>
                )}
              </>
            )}
            {step === "done" && receipt && (
              <>
                <div className={styles.done} aria-hidden="true">
                  ✓
                </div>
                <h2 id="booking-heading" ref={panelHeading} tabIndex={-1}>
                  予約が確定しました
                </h2>
                <p className={styles.muted}>
                  {limits?.cancelable
                    ? "変更・取り消しには予約番号が必要です。この画面を保存するか、番号をお控えください。"
                    : "お問い合わせの際は予約番号をお伝えください。"}
                </p>
                {changedByStore && (
                  <p role="alert" className={styles.notice}>
                    送信後に店舗が予約内容を変更しています。下記が現在のご予約です。
                  </p>
                )}
                <dl className={styles.details}>
                  <dt>予約番号</dt>
                  <dd>{receipt.reference}</dd>
                  <dt>来店日時</dt>
                  <dd>
                    {bookingSummary(
                      receipt.date,
                      receipt.time,
                      receipt.guest_count,
                    )}
                  </dd>
                  <dt>お名前</dt>
                  <dd>{name}</dd>
                </dl>
                <button
                  type="button"
                  className={styles.primary}
                  onClick={() => {
                    setReceipt(null);
                    setName("");
                    setPhone("");
                    setUncertain(false);
                    changeSlot();
                    setStep("choose");
                  }}
                >
                  最初の画面へ
                </button>
                {limits?.cancelable && (
                  <button
                    type="button"
                    className={styles.back}
                    onClick={() =>
                      setCanceling({ reference: receipt.reference, phone })
                    }
                  >
                    内容を間違えた場合は、取り消して取り直す
                  </button>
                )}
              </>
            )}
          </section>
        )}
        {!canceling && step === "choose" && limits?.cancelable && (
          <button
            type="button"
            className={styles.back}
            onClick={() => setCanceling({ reference: "", phone: "" })}
          >
            予約済みの方：予約を取り消す
          </button>
        )}
        {!canceling && step === "contact" && (
          <p className={styles.smallPrint}>
            お名前と電話番号は、予約の受付とご連絡に使用します。
          </p>
        )}
      </main>
    </div>
  );
}
