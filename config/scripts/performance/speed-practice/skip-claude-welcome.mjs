#!/usr/bin/env node
// Answers Claude Code's first-run questions, so the comparison run starts at its message box.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

const file = path.join(homedir(), '.claude.json')
const saved = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
const answers = {
  hasCompletedOnboarding: true,
  bypassPermissionsModeAccepted: true,
  customApiKeyResponses: { approved: [process.argv[2].slice(-20)], rejected: [] }
}
writeFileSync(file, `${JSON.stringify({ ...saved, ...answers }, null, 2)}\n`)
