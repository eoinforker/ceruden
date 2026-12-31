#!/bin/bash
# Measures Ceruden's speed and memory on a Mac set aside for testing. Uses no Claude plan: the suite answers for the model.
#   own-mac.sh [--rented] [--rehearse] [--one-app]
# --rented: the whole Mac is for testing, so its own account will do. --rehearse: only the short practice run.
# --one-app: rehearse the build that opens in the fast window, and compare it with the published table.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
home="$HOME/ceruden-speed" suite="$HOME/ceruden-speed/suite" tools="$HOME/ceruden-speed/tools"
helper="$suite/bench/native/bin/ademark-native"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export ADEMARK_AGENT=off ANTHROPIC_API_KEY=sk-ant-api03-placeholder ADEMARK_RUN_USER=ademark
stage=setup rehearse= one_app=
for option in "$@"; do
  case $option in
    --rented) ADEMARK_RUN_USER=$(id -un) ;;
    --rehearse) rehearse=1 ;;
    --one-app) one_app=1 ;;
    --measure) stage=measure ;;
    *) echo "Unknown option: $option" && exit 1 ;;
  esac
done
say() { printf '\n==> %s\n' "$*"; }
stop() { say "$*" && exit 1; }

screen_fits() {
  osascript -l JavaScript -e 'ObjC.import("AppKit"); const s = $.NSScreen.mainScreen.frame.size; s.width >= 1680 && s.height >= 1060' | grep -q true
}

setup() {
  [ "$(uname -m)" = arm64 ] || stop "This needs a Mac with an M-series chip."
  # The suite moves app data aside and closes programs, which nobody wants in the account they use every day.
  [ "$(id -un)" = "$ADEMARK_RUN_USER" ] || stop "Log in as the test account, ademark, and run this again."
  pmset -g batt | grep -q "'AC Power'" || stop "Plug the Mac in and run this again."
  command -v brew >/dev/null || stop "Install Homebrew from https://brew.sh and run this again."
  say "Getting the tools (a few minutes)"
  command -v node >/dev/null || brew install -q node
  [ -d /Applications/Ghostty.app ] || brew install -q --cask ghostty
  mkdir -p "$home"
  bash "$here/get-suite.sh" "$suite"
  bash "$here/install-tools.sh" "$tools"
  bash "$here/install-app.sh" https://github.com/eoinforker/ceruden/releases/latest/download/ceruden-macos-arm64.zip
  if sudo -n true 2>/dev/null; then
    sudo install -d -o root -g wheel /usr/local/libexec
    sudo install -o root -g wheel -m 755 "$suite/bench/ops/machine.zsh" /usr/local/libexec/ademark-machine
  else
    sudo zsh "$suite/bench/ops/install-machine.zsh" "$ADEMARK_RUN_USER"
  fi
  # It also asks for a certificate that only the token tests need.
  (cd "$suite" && bun bench/cli.ts account setup --apply) || true
  node "$here/skip-claude-welcome.mjs" "$ANTHROPIC_API_KEY"
  launchctl setenv ANTHROPIC_API_KEY "$ANTHROPIC_API_KEY"
  # The comparison run drives Ghostty, and expects the suite to be running in its first tab.
  say "Carry on in the Ghostty window that opens. If macOS asks whether to open Ghostty, click Open."
  open -na Ghostty --args -e /bin/bash "$tools/own-mac.sh" "$@" --measure
}

measure() {
  exec > >(tee "$home/log.txt") 2>&1
  while "$helper" permissions | grep -q false; do
    if [ -z "${asked:-}" ]; then
      asked=1
      say "Turn on Ghostty and $helper under both Accessibility and Screen Recording, then come back here."
      open "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"
      open -R "$helper"
    fi
    sleep 3
  done
  if ! screen_fits; then
    screen=$(displayplacer list | sed -n 's/^Persistent screen id: //p' | head -1)
    displayplacer "id:$screen res:1920x1080 hz:60 color_depth:7 enabled:true scaling:off origin:(0,0) degree:0" || true
    until screen_fits; do
      [ -n "${resize:-}" ] || say "Choose More Space in System Settings > Displays."
      resize=1 && sleep 3
    done
  fi
  cd "$suite"
  say "Leave the Mac alone until this says it is finished."
  caffeinate -dimsu -w $$ &
  trap 'cd "$suite"; bun bench/cli.ts machine off --apply; pack' EXIT
  bun bench/cli.ts machine on --apply || true
  if [ ! -f bench/adapters/profiles/ceruden.json ]; then
    mkdir -p "$home/pictures"
    bash "$tools/add-to-suite.sh" "$suite" "$home/pictures" ${one_app:+prepare-one-app.mjs}
  fi
  [ -d snapshots/clean ] || bun bench/cli.ts snapshot save --dir snapshots/clean --apply >/dev/null
  name=$(date +%Y%m%d-%H%M)
  if [ -n "$one_app" ]; then
    bash "$tools/rehearse-one-app.sh" "$suite" "$name" "$home"
    return 0
  fi
  # Practice only has to work; the real run keeps the suite's own limit on a busy Mac.
  sed -i '' 's/QUIET_LIMIT_CORES = 0.1;/QUIET_LIMIT_CORES = 1;/' bench/core/gates.ts
  for app in bare-cli ceruden; do
    say "Practising with $app"
    bun bench/cli.ts run --ade "$app" --tracks A --agent claude --smoke --run-id "$name-$app" || true
  done
  git checkout -q bench/core/gates.ts
  [ -z "$rehearse" ] || return 0
  for app in ceruden bare-cli; do
    say "Measuring $app (about 30 minutes)"
    bun bench/cli.ts run --ade "$app" --tracks A --agent claude --run-id "$name-$app" || true
  done
}

# Rows and the machine's description only: the recordings show the screen and stay on this Mac.
pack() {
  zipped="$HOME/Desktop/ceruden-speed.zip"
  (cd "$home" && find log.txt table.md table.json pictures suite/results \( -name '*.jsonl' -o -name '*.json' -o -name '*.md' -o -name '*.txt' -o -path 'pictures/*' \) -size -5M | zip -q -@ "$home/part.zip") || true
  mv "$home/part.zip" "$zipped"
  say "Finished. Send back $zipped"
}

if [ $stage = setup ]; then setup "$@"; else measure; fi
