#!/bin/bash
# Gets a throwaway CI Mac ready for the speed practice: the suite, screen permissions and a big enough screen.
set -euo pipefail
suite=$1

git clone -q --depth 1 https://github.com/zqkra/ademark "$suite"
brew install -q oven-sh/bun/bun displayplacer >/dev/null
# The suite's helper has no bracket keys, and tabs switch with Cmd+Shift+[ and ].
sed -i '' -e 's/if character.isLetter {/if character.isLetter || "[]".contains(character) {/' \
  -e 's/"z": 0x06,/"z": 0x06, "[": 0x21, "]": 0x1E,/' "$suite/bench/native/Sources/ademark-native/KeyCombo.swift"
bash "$suite/bench/native/build.sh" >/dev/null
helper="$suite/bench/native/bin/ademark-native"

grant() {
  sudo sqlite3 "$1/Library/Application Support/com.apple.TCC/TCC.db" \
    "INSERT OR REPLACE INTO access (service,client,client_type,auth_value,auth_reason,auth_version,indirect_object_identifier_type,indirect_object_identifier,flags) VALUES ('$2','$3',1,2,4,1,0,'UNUSED',0);" ||
    echo "could not grant $2 to $3"
}
for service in kTCCServiceAccessibility kTCCServiceScreenCapture; do
  for client in "$helper" /bin/bash "$(command -v bun)"; do grant "" "$service" "$client"; done
done

screen=$(displayplacer list | sed -n 's/^Persistent screen id: //p' | head -1)
displayplacer "id:$screen res:1920x1080 hz:60 color_depth:7 enabled:true scaling:off origin:(0,0) degree:0"
"$helper" permissions
# Indexing a fresh disk would hold up the suite's wait for a quiet Mac.
sudo mdutil -a -i off >/dev/null
sudo install -d -o root -g wheel /usr/local/libexec
sudo install -o root -g wheel -m 755 "$suite/bench/ops/machine.zsh" /usr/local/libexec/ademark-machine
"$helper" selftest
