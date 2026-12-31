import type { BotTemplate } from '../bot-templates'

export const BOT_TEMPLATES_DESIGN: readonly BotTemplate[] = [
  {
    id: 'design-review',
    category: 'coding',
    name: 'Design review',
    line: 'Reviews rendered interfaces for usability and WCAG 2.2 AA regressions.',
    firstChat:
      'Asks which repos and screens to cover, then inspects open UI pull requests read-only using the browser pane or component fixtures. It runs without raw shell access and never edits code or comments on GitHub until you say it can.',
    mascot: 'F1',
    color: '#f4c4cf',
    watches: 'UI pull requests waiting on your review, in the repos you pick',
    does: 'Reviews diffs, fixtures and rendered screens read-only with WCAG 2.2 AA and UX checks; no raw shell access, edits or GitHub comments unless asked.',
    reports: 'Here, when a UI review is requested',
    connectors: ['github'],
    schedules: [],
    events: [
      {
        id: 'ui-review-requested',
        name: 'When you’re asked to review a UI pull request: review it and post here',
        source: 'github',
        event: 'review_requested',
        prompt:
          'A UI pull request is waiting on my owner’s review. Inspect it read-only with the design-review skill, verify claims visually or with numeric DOM checks, and post the findings here. Do not request raw shell access, edit code or comment on GitHub unless my owner explicitly asked.'
      }
    ],
    skills: ['design-review'],
    example: [
      'Settings toggle is 18×18 px at 320 px width (below the 24×24 px WCAG 2.5.8 target).',
      'Secondary button label measures 3.4:1 on the muted surface; bump foreground token.'
    ]
  },
  {
    id: 'agent-tuning',
    category: 'ops',
    name: 'Agent tuning',
    line: 'Audits bot failures and proposes instruction, doc and eval fixes before code.',
    firstChat:
      'Asks which bots and eval suites to watch, groups recent failures by root cause, and proposes the smallest reversible fix, starting with instructions and tool docs before touching platform code. It edits nothing until you agree.',
    mascot: 'Q1',
    color: '#c5dfb5',
    watches: 'Recent bot runs, skills and checkpoint evals in the repos you pick',
    does: 'Groups failure patterns, drafts minimal prompt, skill or eval updates from cheapest to most invasive, and waits for your sign-off before changing files.',
    reports: 'Here, Mondays at 10 AM',
    connectors: ['github'],
    schedules: [
      {
        id: 'weekly-audit',
        when: 'Mondays at 10 AM',
        what: 'Bot failure patterns and eval checks',
        rrule: '0 10 * * 1',
        prompt:
          'Review recent bot failures, stalled runs and eval results using the agent-tuning skill. Propose fixes ordered from instructions to tool docs, context, model and finally platform code. Do not widen bot permissions or edit files until my owner agrees. If there are no new failures or eval regressions, report nothing to do.'
      }
    ],
    events: [],
    skills: ['agent-tuning'],
    example: [
      '4 of 9 skipped-check runs stem from two conflicting bullets in the review skill.',
      'Drafted a 2-line skill edit and 1 new checkpoint eval case; ready to compare?'
    ]
  }
]
