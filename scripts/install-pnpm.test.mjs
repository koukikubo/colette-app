import assert from "node:assert/strict";
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  existsSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import test from "node:test";

const installer = fileURLToPath(
  new URL("../frontend/scripts/install-pnpm.sh", import.meta.url),
);
// ネットワークを使わず、改ざんアーカイブが展開されないことを実シェルで検証する。
function attempt(platform, architecture = "x86_64", libc = "glibc") {
  const dir = mkdtempSync(join(tmpdir(), "colette-pnpm-installer-"));
  try {
    writeFileSync(join(dir, "archive"), "untrusted archive");
    writeFileSync(
      join(dir, "uname"),
      `#!/bin/sh\nif [ "$1" = "-s" ]; then echo '${platform}'; else echo '${architecture}'; fi\n`,
      { mode: 0o755 },
    );
    writeFileSync(join(dir, "ldd"), `#!/bin/sh\necho '${libc}'\n`, {
      mode: 0o755,
    });
    writeFileSync(
      join(dir, "curl"),
      '#!/bin/sh\nfor arg do\ncase "$arg" in https://*) printf "%s" "$arg" > "$COLETTE_TEST_DIRECTORY/url" ;; esac\nlast="$arg"\ndone\ncp "$COLETTE_TEST_DIRECTORY/archive" "$last"\n',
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
    return {
      stderr: result.stderr,
      url: existsSync(join(dir, "url"))
        ? readFileSync(join(dir, "url"), "utf8")
        : null,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
test("pnpmのSHA-256不一致は展開・導入前に拒否する", () => {
  assert.match(attempt("Linux").stderr, /checksum mismatch/);
});
test("未対応プラットフォームでは配布物を導入しない", () => {
  assert.match(attempt("Unsupported").stderr, /Unsupported pnpm platform/);
});

// AlpineへGNU libc用の実行ファイルを配布しない。すべての分岐で改ざんも拒否する。
for (const [architecture, libc, target] of [
  ["x86_64", "glibc", "linux-x64"],
  ["aarch64", "glibc", "linux-arm64"],
  ["x86_64", "musl", "linux-x64-musl"],
  ["aarch64", "musl", "linux-arm64-musl"],
]) {
  test(`pnpmは${architecture}/${libc}用の公式配布物を選択する`, () => {
    const result = attempt("Linux", architecture, libc);
    assert.equal(
      result.url,
      `https://github.com/pnpm/pnpm/releases/download/v12.25.1/pnpm-${target}.tar.gz`,
    );
    assert.match(result.stderr, /checksum mismatch/);
  });
}
