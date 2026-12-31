// Regression tests for Ceruden checkpoint eval frontmatter parsing, static extraction, and CLI guards.
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseFrontmatter } from './frontmatter-parser.mjs'
import { assertSafePath, extractTemplateSkill } from './bot-checkpoint-eval.mjs'

const REPO_ROOT = path.resolve(import.meta.dirname, '../../..')
const EVAL_SCRIPT = path.join(import.meta.dirname, 'bot-checkpoint-eval.mjs')
const TEMPLATE_SKILLS_DIR = path.join(REPO_ROOT, 'src/main/bots/bot-template-skills')

describe('bot-checkpoint-eval', () => {
  it('hardens frontmatter parsing against prototype pollution, stray quotes, and inline comments', () => {
    const basic = parseFrontmatter("---\nname: ok\nlist: [Don't, break]\n---\nBody\n")
    expect(Object.getPrototypeOf(basic.data)).toBeNull()
    expect(basic.data.name).toBe('ok')
    expect(basic.data.list).toEqual(["Don't", 'break'])

    const huge = '9'.repeat(400)
    expect(parseFrontmatter(`---\nbig: ${huge}\n---\n`).data.big).toBe(huge)

    const blockList = parseFrontmatter(
      '---\nskills:\n  # comment inside list\n- first\n  - second\nname: demo\n---\n'
    )
    expect(blockList.data.skills).toEqual(['first', 'second'])
    expect(blockList.data.name).toBe('demo')

    expect(() => parseFrontmatter('---\n__proto__: [a, b]\n---\n')).toThrow(/forbidden key/)
    expect(() => parseFrontmatter("---\na: Don't break # comment\n---\n")).toThrow(
      /inline comments/
    )
    expect(() => parseFrontmatter('---\na: "foo" bar "baz"\n---\n')).toThrow(/trailing characters/)
    expect(() => parseFrontmatter("---\na: 'foo' bar 'baz'\n---\n")).toThrow(/trailing characters/)
  })

  it('rejects traversal, dot segments, backslashes, and NUL bytes in assertSafePath', () => {
    expect(() => assertSafePath('src/main/bots/bot-template-skills/design-review.ts')).not.toThrow()
    for (const bad of ['', '.', './a', 'a/./b', '../a', 'a/../b', '/abs', 'a\\b', 'a//b', 'a\0b']) {
      expect(() => assertSafePath(bad)).toThrow(/Unsafe repository-relative path/)
    }
  })

  it('extracts SKILL literals while ignoring comments and matching typed/escaped templates', () => {
    expect(
      extractTemplateSkill(
        "// export const SKILL = `fake`\n/* export const SKILL = `also` */\nexport const SKILL: string = `a\\\nb\\'c`\n",
        'sample.ts'
      )
    ).toBe("ab'c")
    expect(() => extractTemplateSkill('export const SKILL = `hello ${name}`', 'interp.ts')).toThrow(
      /interpolated/
    )

    const skillFiles = readdirSync(TEMPLATE_SKILLS_DIR).filter((file) => file.endsWith('.ts'))
    expect(skillFiles.length).toBeGreaterThanOrEqual(2)
    for (const file of skillFiles) {
      const source = readFileSync(path.join(TEMPLATE_SKILLS_DIR, file), 'utf8')
      const extracted = extractTemplateSkill(source, file)
      const parsed = parseFrontmatter(extracted)
      expect(typeof parsed.data.name).toBe('string')
      expect(typeof parsed.data.description).toBe('string')
    }
  })

  it('validates worktree dry-run and rejects invalid --samples and unknown --ref flags', () => {
    const out = execFileSync(process.execPath, [EVAL_SCRIPT, '--dry-run'], {
      cwd: REPO_ROOT,
      encoding: 'utf8'
    })
    expect(out).toContain('Dry-run OK: validated 8 case(s) against "worktree" (0 skipped).')

    for (const args of [
      ['--samples', '0', '--dry-run'],
      ['--samples', '6', '--dry-run'],
      ['--samples', '1.0', '--dry-run'],
      ['--samples', '0x2', '--dry-run'],
      ['--ref=--help', '--dry-run']
    ]) {
      expect(() =>
        execFileSync(process.execPath, [EVAL_SCRIPT, ...args], {
          cwd: REPO_ROOT,
          stdio: 'ignore'
        })
      ).toThrow()
    }
  })
})
