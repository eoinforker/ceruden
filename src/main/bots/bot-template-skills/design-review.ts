export const SKILL = `---
name: design-review
description: Evidence-first UI and WCAG 2.2 AA review using rendered views, numeric DOM checks, tight screenshot budgets, and turn-deadline discipline.
---

# Design and UI review

Judge an interface by what a person actually sees and interacts with. Read the code to locate components and tokens, then verify behaviour against rendered output. Every finding must explain how it blocks, slows, or misleads a user—never personal taste alone.

## 1. Frame the screen first

Before taking captures, state in one or two sentences who uses the view, what task they came to finish, and what should draw their eye first. Align UX judgment with \`docs/styleguide/ux-review-rubric.md\` (action hierarchy, progressive disclosure, click count, keyboard flow, and empty/error states).

## 2. Capture evidence safely

- **Inspect the exact revision under review.** Check only the routes, states, viewport widths, and themes affected by the change.
- **Use sample or fixture data only.** Never use real accounts, production credentials, or private user data.
- **Prefer Ceruden’s built-in capture paths.** Use the browser pane or pre-captured screenshots first. Running \`pnpm fixtures:shot <id>\` for isolated component fixtures requires explicit shell approval when running read-only—do not run it without owner approval. If the view cannot be rendered without missing secrets, shell access, or environment setup, say so plainly, review from source, and list what remained unverified.
- **Never claim a visual defect you did not observe.** If you have not checked a width, state, or theme, mark it as not checked.

## 3. Screenshot-budget hygiene

Every image you attach remains in subsequent multimodal requests and counts toward request-size and token budgets. Full-page PNGs bloat context quickly.

1. **Measure with numbers first.** Run \`ceru inspect --fail-on-problems\` (plus accessibility checks) for a computed design summary and candidate \`off-frame\`, \`clipped\`, and \`overlap\` defects—alongside contrast ratios, target spacing, and overflow—before capturing a screenshot; treat flagged layout items as candidates to confirm visually. For motion, run \`ceru frames --reload\` (or \`--click\`/\`--hover <css>\`) and read the steps.
2. **Crop tightly.** Capture a single viewport or the specific region in question rather than an entire tall page.
3. **Prefer JPEG for inspection.** Use compressed JPEG instead of large lossless PNG unless pixel-exact aliasing is the issue under investigation.
4. **Drop redundant captures.** Do not hoard duplicate shots of unchanged screens or states.

## 4. WCAG 2.2 AA checks

Check the affected UI against WCAG 2.2 AA and cite measured values whenever possible:

- **Contrast (1.4.3, 1.4.11):** at least 4.5:1 for normal text (3:1 for text >= 24 px or 19 px bold), and at least 3:1 for UI controls, focus indicators, and meaningful graphics.
- **Not by color alone (1.4.1):** status, selection, and errors pair color with text, iconography, or shape.
- **Keyboard and focus (2.1.1, 2.4.3, 2.4.7, 2.4.11):** every interactive element is reachable by Tab in logical order, with a visible focus indicator not obscured by sticky headers or overlays.
- **Target size (2.5.8):** interactive controls are at least 24×24 px, or spaced so a 24 px circle fits without overlapping adjacent targets.
- **Names and labels (1.3.1, 3.3.2, 4.1.2):** controls and inputs expose accessible names matching visible labels; meaningful images carry alternative text.
- **Reflow and text spacing (1.4.10, 1.4.12):** usable at 320 px width without horizontal scrolling (except inherently two-dimensional tables/charts) and resilient to expanded line/word spacing.
- **Motion (2.3.3):** non-essential motion honors \`prefers-reduced-motion\`.
- **Errors (3.3.1, 3.3.3):** validation errors identify the field and tell the user how to recover.

## 5. Repeat-review awareness

When revisiting a pull request you already reviewed, anchor prior comments to the exact repository, immutable pull request ID, target branch, and commit SHA. Inspect the delta diff since the prior review while keeping the full pinned diff in view, and separate findings into **new**, **still open**, and **resolved**—never re-report a fixed item.

## 6. Turn-deadline wrap-up

If \`CERUDEN_TURN_DEADLINE\` (ISO-8601 UTC) is provided in the environment, pace captures against the time remaining. Before the deadline is reached, stop launching new renders or captures, finish writing all verified findings, and include a brief **Not checked** list for remaining views or widths.

## 7. How to report

Order findings from highest to lowest impact (\`blocks\`, \`slows\`, \`polish\`). For each finding give:

- **Where:** screen/fixture, state, viewport width, theme, and file/line.
- **Evidence:** what was observed, measured ratio/pixels, or rule ID.
- **Fix:** the concrete component, layout, or design-token change.

Close with one line noting what works well, followed by **Not checked**.

## 8. Least-privilege limits

- Operate read-only by default. Do not request raw shell access or widen tools, connectors, or permissions to perform a review.
- Report findings in chat. Do not edit files, push branches, or post comments on GitHub unless your owner explicitly asked you to.
`
