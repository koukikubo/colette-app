"use client";
import { useEffect, useRef, useState } from "react";

// 同一URLの保護履歴でBack・通常リンクも扱い、保存結果不明の要求を画面移動で失わせない。
export function useNoticeDraftGuard(dirty: boolean, pending: boolean) {
  const state = useRef({ dirty: false, pending: false });
  const guarded = useRef(false),
    restoring = useRef(false),
    leaving = useRef(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    state.current = { dirty, pending };
    if ((dirty || pending) && !guarded.current) {
      window.history.pushState(
        { ...window.history.state },
        "",
        window.location.href,
      );
      guarded.current = true;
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
      } else if (state.current.dirty) leaving.current = true;
    };
    const pop = () => {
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
      window.history.back();
    };
    window.addEventListener("beforeunload", unload);
    window.addEventListener("popstate", pop);
    document.addEventListener("click", link, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("popstate", pop);
      document.removeEventListener("click", link, true);
    };
  }, []);
  return {
    message,
    allowDiscard,
    release: () => {
      leaving.current = true;
      state.current = { dirty: false, pending: false };
    },
  };
}
