#!/usr/bin/env sh
# Locate wasm-ld (Homebrew lld or Rust's bundled rust-lld -flavor wasm).
set -eu
if command -v wasm-ld >/dev/null 2>&1; then
  exec wasm-ld "$@"
fi
for candidate in /opt/homebrew/opt/lld/bin/wasm-ld /opt/homebrew/opt/llvm/bin/wasm-ld /usr/local/opt/lld/bin/wasm-ld; do
  if [ -x "$candidate" ]; then
    exec "$candidate" "$@"
  fi
done
RUST_LLD="$(ls "$HOME"/.rustup/toolchains/*/lib/rustlib/*/bin/rust-lld 2>/dev/null | head -n 1 || true)"
if [ -n "$RUST_LLD" ] && [ -x "$RUST_LLD" ]; then
  exec "$RUST_LLD" -flavor wasm "$@"
fi
echo "error: wasm-ld not found (install via 'brew install lld' or rustup)" >&2
exit 1
