import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import {
  auditAdvisories,
  checkAudit,
  isWithdrawn,
} from "./check-package-audit.mjs";
const url = "https://github.com/advisories/GHSA-fc5q-39xc-vjpf";
const report = () => ({
  auditReportVersion: 2,
  metadata: { vulnerabilities: { total: 2 } },
  vulnerabilities: {
    parent: { severity: "high", via: ["child"] },
    child: {
      severity: "high",
      via: [{ title: "ReDoS", severity: "high", url }],
    },
  },
});
test("推移依存の同じ告知を一度だけ照合する", async () => {
  let calls = 0;
  assert.deepEqual(
    await checkAudit(report(), async () => {
      calls++;
      return true;
    }),
    [],
  );
  assert.equal(calls, 1);
});
test("有効な告知はmoderate以上で失敗対象に残す", async () => {
  const data = report();
  data.vulnerabilities.child.severity = "moderate";
  assert.equal((await checkAudit(data, async () => false)).length, 1);
});
test("公式確認の通信障害を成功扱いしない", async () => {
  await assert.rejects(
    checkAudit(report(), async () => {
      throw new Error("network");
    }),
  );
});
test("監査自体のエラー・不完全なグラフ・不明な深刻度を拒否する", () => {
  assert.throws(() => auditAdvisories({ error: { code: "E500" } }));
  const data = report();
  delete data.vulnerabilities.child;
  assert.throws(() => auditAdvisories(data));
  const unknown = report();
  unknown.vulnerabilities.child.severity = "unknown";
  assert.throws(() => auditAdvisories(unknown));
});
test("循環だけで根拠告知が存在しない監査を拒否する", () => {
  const data = report();
  data.vulnerabilities.child.via = ["parent"];
  assert.throws(() => auditAdvisories(data));
});
const response =
  (body, ok = true) =>
  async () => ({ ok, status: ok ? 200 : 429, json: async () => body });
test("公式告知のIDと撤回日時が一致する場合だけ撤回済みとする", async () => {
  assert.equal(
    await isWithdrawn(
      url,
      response({
        ghsa_id: "GHSA-fc5q-39xc-vjpf",
        withdrawn_at: "2026-01-01T00:00:00Z",
      }),
    ),
    true,
  );
  assert.equal(
    await isWithdrawn(
      url,
      response({ ghsa_id: "GHSA-fc5q-39xc-vjpf", withdrawn_at: null }),
    ),
    false,
  );
  await assert.rejects(
    isWithdrawn(
      url,
      response({ ghsa_id: "other", withdrawn_at: "2026-01-01" }),
    ),
  );
  await assert.rejects(
    isWithdrawn(
      url,
      response({ ghsa_id: "GHSA-fc5q-39xc-vjpf", withdrawn_at: "invalid" }),
    ),
  );
  await assert.rejects(isWithdrawn(url, response({}, false)));
});
test("GitHub公式以外のURLは撤回済みと推測しない", async () => {
  assert.equal(
    await isWithdrawn("https://example.com/GHSA-test", () => {
      throw new Error("must not fetch");
    }),
    false,
  );
});
test("検出がない正常な監査は追加通信せず成功する", async () => {
  assert.deepEqual(
    await checkAudit(
      {
        auditReportVersion: 2,
        metadata: { vulnerabilities: { total: 0 } },
        vulnerabilities: {},
      },
      () => {
        throw new Error("must not fetch");
      },
    ),
    [],
  );
});

test("別の撤回告知があっても根拠不明な循環依存を見逃さない", () => {
  const data = report();
  data.vulnerabilities.child.via = ["parent"];
  data.vulnerabilities.other = {
    severity: "high",
    via: [{ title: "Withdrawn", severity: "high", url }],
  };
  data.metadata.vulnerabilities.total = 3;
  assert.throws(() => auditAdvisories(data));
});

test("撤回済みHIGHと有効なLOWの混在ではmoderate基準を維持する", async () => {
  const data = report();
  data.vulnerabilities.child.via[0].severity = "high";
  data.vulnerabilities.child.via.push({
    title: "Active low",
    severity: "low",
    url: "https://github.com/advisories/GHSA-low-low-low",
  });
  assert.deepEqual(await checkAudit(data, async (value) => value === url), []);
});

// pnpm 12.25.1が実際に返した、未修正版minimatchの監査結果を再検証する。
const pnpmReport = () =>
  JSON.parse(
    readFileSync(
      new URL("./fixtures/pnpm-audit-vulnerable.json", import.meta.url),
      "utf8",
    ),
  );
test("pnpmの実レポートからHIGHとMODERATEの両告知を検出する", async () => {
  const active = await checkAudit(pnpmReport(), async () => false);
  assert.deepEqual(active.map((a) => a.severity).sort(), ["high", "moderate"]);
});
test("pnpmの告知欠落・件数不一致・欠けた依存経路・未知の深刻度を拒否する", () => {
  for (const mutate of [
    (r) => {
      r.advisories = {};
    },
    (r) => {
      r.metadata.vulnerabilities.high = 0;
    },
    (r) => {
      Object.values(r.advisories)[0].findings = [];
    },
    (r) => {
      Object.values(r.advisories)[0].severity = "unknown";
    },
    (r) => {
      Object.values(r.advisories)[0].url =
        "https://github.com/advisories/GHSA-other";
    },
    (r) => {
      r.error = { message: "registry unavailable" };
    },
  ]) {
    const r = pnpmReport();
    mutate(r);
    assert.throws(() => auditAdvisories(r));
  }
});
test("pnpmの検出0件は明細と集計の両方が0のときだけ成功する", () => {
  const r = pnpmReport();
  r.advisories = {};
  for (const level of Object.keys(r.metadata.vulnerabilities))
    r.metadata.vulnerabilities[level] = 0;
  assert.deepEqual(auditAdvisories(r), []);
});
