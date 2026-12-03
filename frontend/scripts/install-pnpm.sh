#!/usr/bin/env sh
set -eu

# npmを経由せず公式バイナリを取得し、公開SHA-256と固定バージョンを検証する。
# Docker・CI・手元の一時検証で同じ配布物を使い、ユーザーのPATHは変更しない。
version=12.25.1
install_dir="${1:?usage: sh install-pnpm.sh INSTALL_DIRECTORY}"
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64) target=linux-x64; checksum=390495e98adbed7ff00d8c2828d68ee39ad0b5bd95490e1e1be745e5fdbb7723 ;;
  Linux-aarch64|Linux-arm64) target=linux-arm64; checksum=808a65b1794fd9da3f573e250694fd643c5c756c3c4dd54df36dafb165c710a3 ;;
  Darwin-arm64) target=darwin-arm64; checksum=4085aac529c6583d0e6805079a4826faec4f1dbf7c6b5bceb178badf7b58d489 ;;
  Darwin-x86_64) target=darwin-x64; checksum=368bb745c246dd31c34b4173217f751a4b4f23aa1df5fbd8b8411e3fdf648c17 ;;
  *) echo "Unsupported pnpm platform" >&2; exit 1 ;;
esac
archive="$(mktemp)"
trap 'rm -f "$archive"' EXIT HUP INT TERM
curl --fail --silent --show-error --location --retry 2 --max-time 120   "https://github.com/pnpm/pnpm/releases/download/v$version/pnpm-$target.tar.gz" --output "$archive"
if command -v sha256sum >/dev/null 2>&1; then
  actual="$(sha256sum "$archive" | cut -d ' ' -f 1)"
else
  actual="$(shasum -a 256 "$archive" | cut -d ' ' -f 1)"
fi
if [ "$actual" != "$checksum" ]; then
  echo "pnpm archive checksum mismatch" >&2
  exit 1
fi
mkdir -p "$install_dir"
tar -xzf "$archive" -C "$install_dir"
test "$("$install_dir/pnpm" --version)" = "$version"
