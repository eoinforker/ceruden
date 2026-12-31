#!/bin/bash
# Copies these scripts beside the tools they need, and puts the agents where the suite looks for them.
set -euo pipefail
tools=$1 here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$tools"
cp -R "$here/../release-figures/" "$tools"
cp "$here"/* "$tools"
cd "$tools"
npm install --no-save --no-audit --no-fund @playwright/test@1.66.0 @anthropic-ai/claude-code@2.1.358 @openai/codex@0.163.0
# The package calls its program claude.exe, which the suite would count as part of the app.
mkdir -p agent && cp -f "$(realpath node_modules/.bin/claude)" agent/claude
sudo mkdir -p /usr/local/bin
sudo ln -sfn "$PWD/agent/claude" /usr/local/bin/claude
# The plain terminal it compares with looks here, and will not start without Codex.
mkdir -p "$HOME/.local/bin"
ln -sfn "$PWD/agent/claude" "$HOME/.local/bin/claude"
ln -sfn "$PWD/node_modules/.bin/codex" "$HOME/.local/bin/codex"
