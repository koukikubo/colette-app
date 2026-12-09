"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  isInternalGuardPop,
  registerHistoryGuard,
  ownsHistoryGuard,
  removeGuardHistoryEntry,
} from "@/lib/guard-history";

// 同一URLの保護履歴でBack・通常リンクも扱い、保存結果不明の要求を画面移動で失わせない。
export function useMutationDraftGuard(
  dirty: boolean,
  pending: boolean,
  options: {
    dialog?: boolean;
    cleanupWhenSettled?: boolean;
    cleanupBeforeNavigation?: boolean;
    retainedScopeKey?: string;
  } = {},
) {
  const token = useRef(crypto.randomUUID());
  const originalUrl = useRef("");
  const unregister = useRef<(() => void) | null>(null);
  const dialog = options.dialog ?? false;
  const cleanupWhenSettled = options.cleanupWhenSettled ?? false;
  const cleanupBeforeNavigation = options.cleanupBeforeNavigation ?? false;
  const retainedScopeKey = options.retainedScopeKey;
  const previousScopeKey = useRef(retainedScopeKey);
  const [navigationPending, startNavigation] = useTransition();
  const [navigationAttempt, setNavigationAttempt] = useState(0);
  const navigating = useRef(false);
  const replaying = useRef(false);
  const cleaning = useRef(false);
  const afterCleanup = useRef<(() => void) | null>(null);
  const mounted = useRef(true);
  const state = useRef({ dirty: false, pending: false });
  const guarded = useRef(false),
    restoring = useRef(false),
    leaving = useRef(false);
  const [message, setMessage] = useState("");
  // 履歴解消のpopが届くまで新しい保護履歴を積まない。直後の操作は解消後に保護する。
  function ensureHistoryEntry() {
    if (
      !mounted.current ||
      leaving.current ||
      guarded.current ||
      cleaning.current ||
      navigating.current ||
      (!state.current.dirty && !state.current.pending)
    )
      return;
    window.history.pushState(
      { ...window.history.state, coletteMutationGuard: token.current },
      "",
      window.location.href,
    );
    originalUrl.current = window.location.href;
    guarded.current = true;
    unregister.current = registerHistoryGuard(token.current);
  }
  function cleanupHistory(after?: () => void) {
    if (after) afterCleanup.current = after;
    if (cleaning.current) return;
    cleaning.current = true;
    unregister.current?.();
    unregister.current = null;
    removeGuardHistoryEntry(() => {
      guarded.current = false;
      cleaning.current = false;
      const action = afterCleanup.current;
      afterCleanup.current = null;
      if (action) action();
      else ensureHistoryEntry();
    });
  }
  const syncHistory = useRef({ ensureHistoryEntry, cleanupHistory });
  useEffect(() => {
    syncHistory.current = { ensureHistoryEntry, cleanupHistory };
  });
  useEffect(() => {
    // 日付間のBack後も同じ一覧が残る場合だけ、新しい画面条件で保護を再開する。
    // 自分の保護履歴へ戻っただけなら既存履歴を使い、二重に積まない。
    if (retainedScopeKey !== previousScopeKey.current) {
      previousScopeKey.current = retainedScopeKey;
      if (retainedScopeKey !== undefined && leaving.current) {
        leaving.current = false;
        guarded.current = false;
        restoring.current = false;
        navigating.current = false;
      }
    }
    if (leaving.current) return;
    state.current = { dirty, pending };
    if (
      !dirty &&
      !pending &&
      cleanupWhenSettled &&
      guarded.current &&
      !cleaning.current &&
      window.history.state?.coletteMutationGuard === token.current
    ) {
      // 来店結果などの保存が確定したら同一URLの保護履歴を残さず、編集へのreplaceを妨げない。
      syncHistory.current.cleanupHistory();
    } else syncHistory.current.ensureHistoryEntry();
  }, [dirty, pending, cleanupWhenSettled, retainedScopeKey]);
  // リンク先へのtransitionが完了・中止しても同じ画面が残る場合は保護を復元する。
  useEffect(() => {
    if (!navigationPending) {
      navigating.current = false;
      syncHistory.current.ensureHistoryEntry();
    }
  }, [navigationPending, navigationAttempt]);
  function allowDiscard() {
    if (state.current.pending) {
      setMessage(
        "保存結果を確認できるまで移動できません。同じ内容で再試行してください。入力と送信キーは保持しています。",
      );
      return false;
    }
    return (
      !state.current.dirty ||
      window.confirm("未保存の入力を破棄して移動しますか？")
    );
  }
  const allow = useRef(allowDiscard);
  useEffect(() => {
    allow.current = allowDiscard;
  });
  useEffect(() => {
    mounted.current = true;
    const guardToken = token.current;
    // StrictModeがlistenerを再設定しても、同じ保護履歴の所有権を復元する。
    if (guarded.current && !leaving.current && !unregister.current) {
      unregister.current = registerHistoryGuard(token.current);
    }
    const unload = (event: BeforeUnloadEvent) => {
      if (leaving.current || (!state.current.dirty && !state.current.pending))
        return;
      event.preventDefault();
      event.returnValue = "";
    };
    const resumeLink = (anchor: HTMLAnchorElement, approved = false) => {
      if (!mounted.current) return;
      // 履歴解消の間に保存が始まった場合は、古い移動承認で新しい要求を失わせない。
      if ((state.current.pending || !approved) && !allow.current()) {
        navigating.current = false;
        syncHistory.current.ensureHistoryEntry();
        return;
      }
      setNavigationAttempt((value) => value + 1);
      startNavigation(() => {
        replaying.current = true;
        try {
          anchor.click();
        } finally {
          replaying.current = false;
        }
      });
    };
    const link = (event: MouseEvent) => {
      if (
        leaving.current ||
        replaying.current ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        !(event.target instanceof Element)
      )
        return;
      const anchor = event.target.closest<HTMLAnchorElement>("a[href]");
      if (
        !anchor ||
        anchor.hasAttribute("download") ||
        (anchor.target && anchor.target !== "_self")
      )
        return;
      const destination = new URL(anchor.href, window.location.href);
      if (
        destination.pathname === window.location.pathname &&
        destination.search === window.location.search
      )
        return;
      if (cleaning.current) {
        // 同一URLのBackが到着する前にreplace/pushすると遷移を巻き戻すため、完了後にリンクを再開する。
        event.preventDefault();
        event.stopImmediatePropagation();
        afterCleanup.current = () =>
          cleanupBeforeNavigation ? resumeLink(anchor) : anchor.click();
        return;
      }
      if (!allow.current()) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (
        cleanupBeforeNavigation &&
        guarded.current &&
        window.history.state?.coletteMutationGuard === guardToken &&
        destination.origin === window.location.origin
      ) {
        // 破棄承認後もリンク本来のハンドラを再実行する。中止時はtransition完了後に保護を戻す。
        event.preventDefault();
        event.stopImmediatePropagation();
        navigating.current = true;
        syncHistory.current.cleanupHistory(() => resumeLink(anchor, true));
      }
      // 確認後に別ハンドラが遷移を中止する場合があるため、リンクでは保護を解除しない。
    };
    const pop = (event: PopStateEvent) => {
      if (isInternalGuardPop(event) || !ownsHistoryGuard(token.current)) return;
      if (!guarded.current || leaving.current) return;
      if (restoring.current) {
        restoring.current = false;
        return;
      }
      // 後から追加された日付から自分の保護履歴へ戻るpopは、画面からの離脱ではない。
      if (event.state?.coletteMutationGuard === guardToken) return;
      if (!allow.current()) {
        restoring.current = true;
        window.history.forward();
        return;
      }
      leaving.current = true;
      // 次のpopは下に積まれた親ガードが担当する。同一URLで停止させない。
      unregister.current?.();
      unregister.current = null;
      window.history.back();
    };
    window.addEventListener("beforeunload", unload);
    window.addEventListener("popstate", pop);
    document.addEventListener("click", link, true);
    return () => {
      mounted.current = false;
      unregister.current?.();
      unregister.current = null;
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("popstate", pop);
      document.removeEventListener("click", link, true);
      // ダイアログはページを残して消えるため、所有する同一URLの保護履歴を戻す。
      // 遷移済みの履歴や他ガードの履歴は操作しない。
      if (
        dialog &&
        guarded.current &&
        window.location.href === originalUrl.current &&
        window.history.state?.coletteMutationGuard === guardToken
      ) {
        removeGuardHistoryEntry();
      }
    };
  }, [dialog, cleanupBeforeNavigation]);
  return {
    message,
    allowDiscard,
    // 成功後に所有者が消える場合も、保護履歴を解消してから親へ通知する。
    settle: (after: () => void) => {
      state.current = { dirty: false, pending: false };
      if (
        cleaning.current ||
        (guarded.current &&
          window.history.state?.coletteMutationGuard === token.current)
      ) {
        syncHistory.current.cleanupHistory(after);
      } else after();
    },
    release: (after?: () => void) => {
      leaving.current = true;
      state.current = { dirty: false, pending: false };
      if (
        after &&
        (cleaning.current ||
          (guarded.current &&
            window.history.state?.coletteMutationGuard === token.current))
      ) {
        syncHistory.current.cleanupHistory(after);
      } else after?.();
    },
  };
}
