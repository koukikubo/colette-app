#!/usr/bin/env bash
set -euo pipefail

# 最終配布イメージをネットワーク・DBから切り離し、libc変更後も実処理が動くか確認する。
app="${1:?usage: check-production-runtime.sh backend|frontend IMAGE}"
runtime_image="${2:?image is required}"
case "$app" in
  backend)
    docker run --rm --network none --entrypoint bundle \
      -e SECRET_KEY_BASE_DUMMY=1 \
      -e DATABASE_URL=postgresql://unused:unused@127.0.0.1/colette_image_smoke \
      -e CACHE_DATABASE_URL=postgresql://unused:unused@127.0.0.1/colette_image_smoke_cache \
      -e QUEUE_DATABASE_URL=postgresql://unused:unused@127.0.0.1/colette_image_smoke_queue \
      -e CABLE_DATABASE_URL=postgresql://unused:unused@127.0.0.1/colette_image_smoke_cable \
      "$runtime_image" exec rails runner '
        abort "root runtime" if Process.uid.zero?
        abort "unexpected timezone" unless Time.zone.name == "Asia/Tokyo"
        ENV["TZ"] = "Asia/Tokyo"
        abort "tzdata unavailable" unless Time.local(2026, 1, 1).utc_offset == 32_400
        require "vips"
        png = Vips::Image.black(2, 2).write_to_buffer(".png")
        image = Vips::Image.new_from_buffer(png, "")
        abort "image conversion failed" unless image.width == 2 && image.height == 2
        puts "Rails boot, non-root, timezone and Vips: OK"
      '
    ;;
  frontend)
    docker run --rm --network none --entrypoint sh "$runtime_image" -eu -c '
      test ! -d /usr/local/lib/node_modules/npm
      node -e '\''
        if (process.getuid() === 0) throw new Error("root runtime");
        const load = require("node:module").createRequire(require.resolve("next/package.json"));
        load("sharp")({ create: { width: 2, height: 2, channels: 3, background: "white" } })
          .png().toBuffer().then(() => console.log("Sharp: OK"))
          .catch(error => { console.error(error); process.exit(1); });
      '\''
      node server.js &
      server_pid=$!
      trap "kill $server_pid 2>/dev/null || true" EXIT
      node --input-type=module -e '\''
        for (let attempt = 0; attempt < 30; attempt++) {
          try {
            const response = await fetch("http://127.0.0.1:3000/login", {
              signal: AbortSignal.timeout(1000),
            });
            if (response.status === 200) { console.log("Next login route: OK"); process.exit(0); }
          } catch {}
          await new Promise(resolve => setTimeout(resolve, 500));
        }
        throw new Error("Next login route did not become ready");
      '\''
    '
    ;;
  *) echo "unknown app: $app" >&2; exit 2 ;;
esac
