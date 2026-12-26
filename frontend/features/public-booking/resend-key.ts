// 予約の再送キーを、同じ申込み内容のあいだだけ再利用する。
// 再読み込み後に同じ内容を送り直しても同じキーになり、Rails側で同じ受付番号に照合される。
// 氏名・電話番号はブラウザに残さず、申込み内容のハッシュと、結果が未確認の日時・人数だけを保存する。
const STORAGE_KEY = "colette:public-booking:resend";

export type BookingSlot = { date: string; time: string; guest_count: number };

// slot は、送信したが受付結果を確認できていない間だけ持つ。
type Saved = { digest: string; key: string; slot?: BookingSlot };

let memory: Saved | null = null;

function session(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function slotOf(value: Partial<BookingSlot> | undefined) {
  if (
    typeof value?.date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value.date) &&
    typeof value.time === "string" &&
    /^\d{2}:\d{2}$/.test(value.time) &&
    Number.isInteger(value.guest_count)
  )
    return value as BookingSlot;
}

function read(): Saved | null {
  try {
    const raw = session()?.getItem(STORAGE_KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<Saved>) : null;
    if (typeof saved?.digest === "string" && typeof saved.key === "string")
      return { digest: saved.digest, key: saved.key, slot: slotOf(saved.slot) };
  } catch {
    // 壊れた値や保存できない環境では、画面内の値だけで再送を照合する。
  }
  return memory;
}

async function digestOf(body: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(body),
  );
  return Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function save(saved: Saved) {
  memory = saved;
  try {
    session()?.setItem(STORAGE_KEY, JSON.stringify(memory));
  } catch {
    // 保存できなくても、同じ画面での再送は memory で同じキーになる。
  }
}

export async function resendKeyFor(
  body: string,
  slot: BookingSlot,
  recoveryKey = "",
) {
  const digest = await digestOf(body);
  const saved = read();
  const key =
    recoveryKey || (saved?.digest === digest ? saved.key : crypto.randomUUID());
  save({ digest, key, slot });
  return key;
}

export type PendingBooking = { key: string; slot: BookingSlot };

// 応答を失ったまま再読み込みした申込み。満席になった後も、同じキーで受付結果を確かめられる。
export function pendingBooking(): PendingBooking | null {
  const saved = read();
  return saved?.slot ? { key: saved.key, slot: saved.slot } : null;
}

// 結果が分かった申込みの確認は案内しない。キーは残し、同じ内容の再送を照合できるようにする。
export function settlePendingBooking() {
  const saved = read();
  if (saved) save({ digest: saved.digest, key: saved.key });
}

// 受付結果が確定したら、次の申込みに同じキーを使わない。
export function forgetResendKey() {
  memory = null;
  try {
    session()?.removeItem(STORAGE_KEY);
  } catch {
    // 削除できない環境でも、内容が変われば別のキーになる。
  }
}
