import { describe, it, expect, vi } from "vitest";
import {
  featureGuides,
  guideForPath,
  guidesForRole,
  overviewSteps,
} from "../guide-catalog";

import { pageGuideSteps, guideTarget } from "../page-guide-catalog";
describe("全機能のヘルプ定義", () => {
  it("閉じたメニューだけ開閉ボタンへ案内し、ページ対象を代用しない", () => {
    const button = document.createElement("button");
    button.setAttribute("data-guide-target", "navigation");
    document.body.append(button);
    vi.spyOn(button, "getClientRects").mockReturnValue([
      { width: 40, height: 40 },
    ] as unknown as DOMRectList);
    expect(guideTarget("reservations")).toBe(button);
    expect(guideTarget("page:reservation-timeline")).toBeNull();
    button.remove();
  });

  it("全通常ページの基本操作ガイドを登録し、更新権限を守る", () => {
    const paths = Object.keys(import.meta.glob("/app/**/page.tsx"))
      .filter(
        (p) =>
          (p.includes("/(protected)/") && !p.includes("/@")) ||
          p === "/app/login/page.tsx",
      )
      .map((p) =>
        p
          .replace("/app/(protected)", "")
          .replace("/app", "")
          .replace(/\/page.tsx$/, "")
          .replace(/\[id\]/g, "10"),
      );
    for (const path of paths)
      expect(pageGuideSteps(path, "owner").length, path).toBeGreaterThan(0);
    expect(
      pageGuideSteps("/reservations", "viewer").some(
        (s) => s.resource || s.title === "退店やキャンセルを記録する",
      ),
    ).toBe(false);
    expect(
      pageGuideSteps("/rf-management", "operator").some(
        (s) => s.target === "page:rf-execute",
      ),
    ).toBe(false);
  });
  it("公開済みの全通常ページとログインに対応する", () => {
    const pages = Object.keys(import.meta.glob("/app/**/page.tsx"));
    const paths = pages
      .filter(
        (path) =>
          (path.includes("/(protected)/") && !path.includes("/@")) ||
          path === "/app/login/page.tsx",
      )
      .map((path) =>
        path
          .replace("/app/(protected)", "")
          .replace("/app", "")
          .replace(/\/page.tsx$/, "")
          .replace(/\[id\]/g, "10"),
      );
    expect(paths.length).toBeGreaterThan(15);
    paths.forEach((path) => expect(guideForPath(path), path).toBeDefined());
    expect(new Set(featureGuides.map((guide) => guide.id)).size).toBe(
      featureGuides.length,
    );
  });
  it("未認証にはログイン・復旧だけを案内する", () => {
    expect(guidesForRole().map((guide) => guide.id)).toEqual([
      "login",
      "session",
    ]);
  });
  it("viewerは更新操作なし、operatorは顧客・予約更新、ownerはマスタ更新も案内する", () => {
    expect(
      guidesForRole("viewer").some((guide) => guide.id === "reservation-form"),
    ).toBe(false);
    expect(
      guidesForRole("viewer")
        .flatMap((guide) => guide.topics)
        .some((topic) => topic.resource),
    ).toBe(false);
    expect(
      guidesForRole("operator")
        .flatMap((guide) => guide.topics)
        .some((topic) => topic.resource === "masters"),
    ).toBe(false);
    expect(
      guidesForRole("operator")
        .flatMap((guide) => guide.topics)
        .some((topic) => topic.resource === "reservations"),
    ).toBe(true);
    expect(
      guidesForRole("owner")
        .flatMap((guide) => guide.topics)
        .some((topic) => topic.resource === "masters"),
    ).toBe(true);
    expect(overviewSteps("viewer")[0].text).not.toContain("登録");
  });
});
