import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import test from "node:test";

const installer = fileURLToPath(
  new URL("../frontend/scripts/install-pnpm.sh", import.meta.url),
);
// ネットワークを使わず、改ざんアーカイブが展開されないことを実シェルで検証する。
function attempt(platform) {
  const dir = mkdtempSync(join(tmpdir(), "colette-pnpm-installer-"));
  try {
    writeFileSync(join(dir, "archive"), "untrusted archive");
    writeFileSync(
      join(dir, "uname"),
      `#!/bin/sh\nif [ "$1" = "-s" ]; then echo '${platform}'; else echo x86_64; fi\n`,
      { mode: 0o755 },
    );
    writeFileSync(
      join(dir, "curl"),
      '#!/bin/sh\nfor arg do last="$arg"; done\ncp "$COLETTE_TEST_DIRECTORY/archive" "$last"\n',
      { mode: 0o755 },
    );
    writeFileSync(
      join(dir, "tar"),
      '#!/bin/sh\ntouch "$COLETTE_TEST_DIRECTORY/extracted"\n',
      { mode: 0o755 },
    );
    const result = spawnSync("/bin/sh", [installer, join(dir, "installed")], {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        COLETTE_TEST_DIRECTORY: dir,
      },
    });
    assert.notEqual(result.status, 0);
    assert.equal(existsSync(join(dir, "extracted")), false);
    assert.equal(existsSync(join(dir, "installed")), false);
    return result.stderr;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
test("pnpmのSHA-256不一致は展開・導入前に拒否する", () => {
  assert.match(attempt("Linux"), /checksum mismatch/);
});
test("未対応プラットフォームでは配布物を導入しない", () => {
  assert.match(attempt("Unsupported"), /Unsupported pnpm platform/);
});
