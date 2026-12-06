"use client";
import { useEffect, useRef, useState } from "react";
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
  options: { dialog?: boolean } = {},
) {
  const token = useRef(crypto.randomUUID());
  const originalUrl = useRef("");
  const unregister = useRef<(() => void) | null>(null);
  const dialog = options.dialog ?? false;
  const state = useRef({ dirty: false, pending: false });
  const guarded = useRef(false),
    restoring = useRef(false),
    leaving = useRef(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (leaving.current) return;
    state.current = { dirty, pending };
    if ((dirty || pending) && !guarded.current) {
      window.history.pushState(
        { ...window.history.state, coletteMutationGuard: token.current },
        "",
        window.location.href,
      );
      originalUrl.current = window.location.href;
      guarded.current = true;
      unregister.current = registerHistoryGuard(token.current);
    }
  }, [dirty, pending]);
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
    const unload = (event: BeforeUnloadEvent) => {
      if (leaving.current || (!state.current.dirty && !state.current.pending))
        return;
      event.preventDefault();
      event.returnValue = "";
    };
    const link = (event: MouseEvent) => {
      if (
        leaving.current ||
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
      if (!allow.current()) {
        event.preventDefault();
        event.stopImmediatePropagation();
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
        window.history.state?.coletteMutationGuard === token.current
      ) {
        removeGuardHistoryEntry();
      }
    };
  }, [dialog]);
  return {
    message,
    allowDiscard,
    release: (after?: () => void) => {
      leaving.current = true;
      state.current = { dirty: false, pending: false };
      // モーダル成功時は保護用の同一URLを解消してから、本来の戻る操作を行う。
      if (
        after &&
        guarded.current &&
        window.history.state?.coletteMutationGuard === token.current
      ) {
        guarded.current = false;
        unregister.current?.();
        unregister.current = null;
        removeGuardHistoryEntry(after);
      } else after?.();
    },
  };
}
