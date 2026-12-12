#!/usr/bin/env bash
set -euo pipefail

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
archive=cargo-audit-x86_64-unknown-linux-gnu-v0.23.0.tgz
url="https://github.com/rustsec/rustsec/releases/download/cargo-audit/v0.23.0/$archive"
sha=b77993532b253fcbf550996d7716465ec3d734d4e74e7f87bfb65a19add0fb59
curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --max-redirs 3 --retry 2 --max-time 120 "$url" -o "$work/$archive"
(cd "$work" && printf '%s  %s\n' "$sha" "$archive" | sha256sum --check -)
tar -xzf "$work/$archive" -C "$work"
scanner=$(find "$work" -type f -name cargo-audit)
"$scanner" audit -f src-tauri/Cargo.lock
