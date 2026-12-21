// 予約の再送キーを、同じ申込み内容のあいだだけ再利用する。
// 再読み込み後に同じ内容を送り直しても同じキーになり、Rails側で同じ受付番号に照合される。
// 氏名・電話番号はブラウザに残さず、申込み内容のハッシュだけを保存する。
const STORAGE_KEY = "colette:public-booking:resend";

type Saved = { digest: string; key: string };

let memory: Saved | null = null;

function session(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function read(): Saved | null {
  try {
    const raw = session()?.getItem(STORAGE_KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<Saved>) : null;
    if (typeof saved?.digest === "string" && typeof saved.key === "string")
      return { digest: saved.digest, key: saved.key };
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

export async function resendKeyFor(body: string) {
  const digest = await digestOf(body);
  const saved = read();
  if (saved?.digest === digest) return saved.key;

  memory = { digest, key: crypto.randomUUID() };
  try {
    session()?.setItem(STORAGE_KEY, JSON.stringify(memory));
  } catch {
    // 保存できなくても、同じ画面での再送は memory で同じキーになる。
  }
  return memory.key;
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
