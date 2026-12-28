// 保護用履歴の内部的な解消と、利用者のBackを区別する。
// captureで印を付けるため、同じページの複数ガードが同じイベントを無視できる。
const internalPops = new WeakSet<Event>();
export function isInternalGuardPop(event: Event) {
  return internalPops.has(event);
}
export function removeGuardHistoryEntry(after?: () => void) {
  window.addEventListener(
    "popstate",
    (event) => {
      internalPops.add(event);
      if (after) window.setTimeout(after, 0);
    },
    { capture: true, once: true },
  );
  window.history.back();
}

// 最後に保護履歴を作った画面だけがBackを処理し、親と子の二重移動を防ぐ。
const owners: string[] = [];
export function registerHistoryGuard(token: string) {
  if (!owners.includes(token)) owners.push(token);
  return () => {
    const index = owners.indexOf(token);
    if (index >= 0) owners.splice(index, 1);
  };
}
export function ownsHistoryGuard(token: string) {
  return owners.at(-1) === token;
}
