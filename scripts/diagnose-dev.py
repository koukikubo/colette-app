#!/usr/bin/env python3
"""読込・Git・コンテナの停止位置を、更新を伴わず個別の期限付きで記録する。"""
import pathlib
import subprocess
import time

root = pathlib.Path(__file__).resolve().parents[1]
checks = [
    ["git", "rev-parse", "HEAD"],
    ["git", "cat-file", "-t", "HEAD"],
    ["git", "status", "--short", "--untracked-files=no"],
    ["python3", "-c", "from pathlib import Path; print(len(Path('backend/config/application.rb').read_bytes()))"],
    ["docker", "compose", "config", "--quiet"],
    ["docker", "exec", "colette_backend", "ruby", "-v"],
    ["docker", "exec", "colette_backend", "sh", "-c", "ldconfig -p | grep libvips"],
    ["docker", "exec", "colette_frontend", "node", "-v"],
    ["docker", "exec", "colette_frontend", "pnpm", "--version"],
]
failed = False
for command in checks:
    started = time.monotonic()
    try:
        result = subprocess.run(command, cwd=root, capture_output=True, text=True, timeout=10)
        print(f"{command}: exit={result.returncode} {time.monotonic()-started:.2f}s", flush=True)
        print((result.stdout + result.stderr).strip(), flush=True)
        failed |= result.returncode != 0
    except subprocess.TimeoutExpired:
        print(f"{command}: TIMEOUT 10s (environment failure, not an application test result)", flush=True)
        failed = True
raise SystemExit(1 if failed else 0)
