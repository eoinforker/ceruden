#!/bin/bash
# Gets a throwaway CI Mac ready for the speed practice: the suite, screen permissions and a big enough screen.
set -euo pipefail
suite=$1

bash "$(dirname "$0")/get-suite.sh" "$suite"
helper="$suite/bench/native/bin/ademark-native"

grant() {
  sudo sqlite3 "$1/Library/Application Support/com.apple.TCC/TCC.db" \
    "INSERT OR REPLACE INTO access (service,client,client_type,auth_value,auth_reason,auth_version,indirect_object_identifier_type,indirect_object_identifier,flags) VALUES ('$2','$3',$4,2,4,1,0,'UNUSED',0);" ||
    echo "could not grant $2 to $3"
}
for service in kTCCServiceAccessibility kTCCServiceScreenCapture; do
  for client in "$helper" /bin/bash "$(command -v bun)" com.mitchellh.ghostty; do
    case $client in /*) type=1 ;; *) type=0 ;; esac
    grant "" "$service" "$client" "$type"
  done
done

# macOS asks again, over the window being measured, unless it also remembers saying yes. Bash is already there on a CI Mac.
python3 - com.mitchellh.ghostty /Applications/Ghostty.app/Contents/MacOS/ghostty "$helper" <<'PYTHON'
import datetime, pathlib, plistlib, sys

file = pathlib.Path.home() / "Library/Group Containers/group.com.apple.replayd/ScreenCaptureApprovals.plist"
approved = plistlib.loads(file.read_bytes()) if file.exists() else {}
later = datetime.datetime(2099, 1, 1)
yes = approved.get("/bin/bash") or {
    "kScreenCaptureApprovalLastAlerted": later,
    "kScreenCaptureApprovalLastUsed": later,
    "kScreenCapturePrivacyHintDate": later,
    "kScreenCapturePrivacyHintPolicy": 315360000,
}
approved.update({client: yes for client in sys.argv[1:]})
file.parent.mkdir(parents=True, exist_ok=True)
file.write_bytes(plistlib.dumps(approved, fmt=plistlib.FMT_BINARY))
print("screen approvals", approved)
PYTHON
killall replayd || true

screen=$(displayplacer list | sed -n 's/^Persistent screen id: //p' | head -1)
displayplacer "id:$screen res:1920x1080 hz:60 color_depth:7 enabled:true scaling:off origin:(0,0) degree:0"
"$helper" permissions
# Indexing a fresh disk would hold up the suite's wait for a quiet Mac.
sudo mdutil -a -i off >/dev/null
sudo install -d -o root -g wheel /usr/local/libexec
sudo install -o root -g wheel -m 755 "$suite/bench/ops/machine.zsh" /usr/local/libexec/ademark-machine
"$helper" selftest
