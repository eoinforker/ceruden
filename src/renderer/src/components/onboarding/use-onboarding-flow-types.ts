export type AgentSurface = 'chat' | 'terminal'

export type StepNumber = 1 | 2 | 3 | 4
export type StepId = 'project' | 'tools' | 'helper' | 'task'

export const STEPS: readonly {
  id: StepId
  stepNumber: StepNumber
  valueKind: 'repo' | 'integrations' | 'agent' | 'task'
}[] = [
  { id: 'project', stepNumber: 1, valueKind: 'repo' },
  { id: 'tools', stepNumber: 2, valueKind: 'integrations' },
  { id: 'helper', stepNumber: 3, valueKind: 'agent' },
  { id: 'task', stepNumber: 4, valueKind: 'task' }
]
