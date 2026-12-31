#!/bin/bash
# Builds the fast window on the oldest Linux that Ceruden supports, so it starts there and on everything newer.
#   bash config/scripts/chat-window/build-for-linux.sh <work folder>
# Leaves the program in <work folder>/target/release and the keyboard libraries it brings in <work folder>/keyboard.
set -euo pipefail
root=$(cd "$(dirname "$0")/../../.." && pwd)
work=${1:?Name a work folder}
mkdir -p "$work"
docker run --rm -v "$root:/src:ro" -v "$work:/work" -e "CERUDEN_WINDOW_NAME=${CERUDEN_WINDOW_NAME:-Ceruden}" \
  -e CARGO_INCREMENTAL=0 -e CARGO_HOME=/work/cargo -e RUSTUP_HOME=/work/rustup -e CARGO_TARGET_DIR=/work/target \
  -e "OWNER=$(id -u):$(id -g)" ubuntu:20.04 bash -euc '
    export DEBIAN_FRONTEND=noninteractive PATH="/work/cargo/bin:$PATH"
    trap "chown -R \"$OWNER\" /work" EXIT
    apt-get update -qq
    apt-get install -y -qq --no-install-recommends build-essential ca-certificates curl git pkg-config \
      libxcb-xkb1 libxkbcommon0 libxkbcommon-x11-0 >/dev/null
    mkdir -p /work/keyboard
    cp -L /usr/lib/x86_64-linux-gnu/{libxkbcommon.so.0,libxkbcommon-x11.so.0,libxcb-xkb.so.1} /work/keyboard
    for one in libxkbcommon0 libxkbcommon-x11-0 libxcb-xkb1; do
      cp -L "/usr/share/doc/$one/copyright" "/work/keyboard/$one.txt"
    done
    command -v cargo || curl -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal --no-modify-path
    cd /src/native/chat-window
    cargo build --release --locked'
