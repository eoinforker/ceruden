#!/bin/bash
# Installs the build that opens in the fast window: from the named CI run, or this branch's newest, or anyone's newest.
set -euo pipefail
run=${1:-}
name=ceruden-fast-test-mac
if [ -z "$run" ]; then
  # shellcheck disable=SC2016
  pick='[.artifacts[] | select(.expired | not)] | ([.[] | select(.workflow_run.head_branch == env.GITHUB_REF_NAME)] + .)[0].workflow_run | select(. != null) | "\(.id) \(.head_sha)"'
  read -r run commit < <(gh api "repos/$GITHUB_REPOSITORY/actions/artifacts?name=$name&per_page=50" --jq "$pick") ||
    { echo 'No build is kept: run "One app on a Mac" first' && exit 1; }
  echo "Testing the build of $commit from run $run"
fi
folder=$(mktemp -d)
gh run download "$run" -R "$GITHUB_REPOSITORY" --name "$name" --dir "$folder"
ditto -xk "$(find "$folder" -name '*.zip')" /Applications
[ "$(defaults read /Applications/Ceruden.app/Contents/Info CFBundleExecutable)" = ceruden-chat-window ]
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f /Applications/Ceruden.app
