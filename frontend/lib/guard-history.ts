// 保護用履歴の内部的な解消と、利用者のBackを区別する。
// captureで印を付けるため、同じページの複数ガードが同じイベントを無視できる。
const internalPops = new WeakSet<Event>();
export function isInternalGuardPop(event: Event) {
  return internalPops.has(event);
}
export function removeGuardHistoryEntry() {
  window.addEventListener(
    "popstate",
    (event) => {
      internalPops.add(event);
    },
    { capture: true, once: true },
  );
  window.history.back();
}
