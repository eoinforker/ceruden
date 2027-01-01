import { useId, useState } from 'react'
import { toast } from 'sonner'
import { getRendererAppPlatform } from '@/app-shell/platform/renderer-app-platform'
import { ManagedRuntimeLinkButton } from '@/components/managed-runtime/ManagedRuntimeLinkButton'
import { useTranslate } from '@/i18n/use-translate'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import type { TuiAgent } from '../../../../../../shared/agent-launch/catalog/tui-agent'
import { agentEnvironmentMutationUpdates } from '../../../../../../shared/agent-launch/choices/agent-launch-environment-updates'
import type { GlobalSettings } from '../../../../../../shared/settings/global-settings-types'
import { Badge } from '../../../ui/badge'
import { Button } from '../../../ui/button'
import { Input } from '../../../ui/input'
import { Label } from '../../../ui/label'

async function runApiKeyMutation({
  run,
  onSuccess,
  onFailure,
  onFinish
}: {
  run: () => void | Promise<void>
  onSuccess: () => void
  onFailure: () => void
  onFinish: () => void
}): Promise<void> {
  try {
    await run()
    onSuccess()
  } catch {
    onFailure()
  } finally {
    onFinish()
  }
}

/** Masked API key form stored in an agent's default environment variables so chats and terminals inherit it. */
export function AgentEnvApiKeySection({
  agent,
  envName,
  label,
  helpText,
  savedToast,
  saveFailedText,
  removeFailedText,
  getKeyUrl,
  settings,
  updateSettings
}: {
  agent: TuiAgent
  envName: string
  label: string
  helpText: string
  savedToast: string
  saveFailedText: string
  removeFailedText: string
  getKeyUrl: string
  settings: GlobalSettings | null | undefined
  updateSettings: (updates: Partial<GlobalSettings>) => void | Promise<void>
}): React.JSX.Element {
  const t = useTranslate()
  const inputId = useId()
  const hasSavedApiKey = Boolean(settings?.agentDefaultEnv?.[agent]?.[envName]?.trim())
  const [apiKeyDraft, setApiKeyDraft] = useState('')
  const [replacingKey, setReplacingKey] = useState(false)
  const [savingKey, setSavingKey] = useState(false)
  const [keyError, setKeyError] = useState<string | null>(null)
  const editingKey = !hasSavedApiKey || replacingKey

  const handleSave = async (): Promise<void> => {
    const trimmed = apiKeyDraft.trim()
    if (!trimmed) {
      setKeyError(t('forms.required', 'This field is required.'))
      return
    }
    if (!settings) {
      return
    }
    setSavingKey(true)
    setKeyError(null)
    await runApiKeyMutation({
      run: () => {
        const updates = agentEnvironmentMutationUpdates(
          settings,
          { type: 'environment-set', agent, name: envName, value: trimmed },
          getRendererAppPlatform()
        )
        return updateSettings(updates)
      },
      onSuccess: () => {
        setApiKeyDraft('')
        setReplacingKey(false)
        toast.success(savedToast)
      },
      onFailure: () => {
        setKeyError(saveFailedText)
      },
      onFinish: () => {
        setSavingKey(false)
      }
    })
  }

  const handleRemove = async (): Promise<void> => {
    if (!settings) {
      return
    }
    setSavingKey(true)
    setKeyError(null)
    await runApiKeyMutation({
      run: () => {
        const updates = agentEnvironmentMutationUpdates(
          settings,
          { type: 'environment-remove', agent, name: envName },
          getRendererAppPlatform()
        )
        return updateSettings(updates)
      },
      onSuccess: () => {
        setApiKeyDraft('')
        setReplacingKey(false)
      },
      onFailure: () => {
        setKeyError(removeFailedText)
      },
      onFinish: () => {
        setSavingKey(false)
      }
    })
  }

  return (
    <div className="space-y-2 border-t border-border py-3">
      <div className="flex items-center gap-2">
        <Label htmlFor={inputId}>{label}</Label>
        <Badge variant={hasSavedApiKey ? 'secondary' : 'outline'}>
          {hasSavedApiKey
            ? t('auto.components.settings.AccountsPane.73ea15f24b', 'Saved')
            : t('auto.components.settings.AccountsPane.23afe8f226', 'Not saved')}
        </Badge>
      </div>
      {editingKey ? (
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            void handleSave()
          }}
        >
          <Input
            id={inputId}
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={apiKeyDraft}
            disabled={savingKey || !settings}
            placeholder={t('accounts.antigravity.apiKeyPlaceholder', 'Paste your API key')}
            onChange={(event) => {
              setApiKeyDraft(event.target.value)
              setKeyError(null)
            }}
            className="flex-1 text-xs"
          />
          <Button type="submit" size="xs" disabled={savingKey || !settings}>
            {hasSavedApiKey
              ? t('auto.components.settings.AccountsPane.f38b9cc4bd', 'Replace')
              : t('auto.components.settings.AccountsPane.590a3130f9', 'Save')}
          </Button>
          {hasSavedApiKey ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={savingKey}
              onClick={() => {
                setReplacingKey(false)
                setApiKeyDraft('')
                setKeyError(null)
              }}
            >
              {t('accounts.managedData.cancel', 'Cancel')}
            </Button>
          ) : null}
        </form>
      ) : (
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={savingKey}
            onClick={() => setReplacingKey(true)}
          >
            {t('accounts.antigravity.apiKeyReplace', 'Replace key')}
          </Button>
          <Button
            type="button"
            size="xs"
            variant="ghost"
            disabled={savingKey}
            onClick={() => void handleRemove()}
          >
            {t('accounts.antigravity.apiKeyRemove', 'Remove')}
          </Button>
        </div>
      )}
      {keyError ? (
        <p role="alert" className="text-xs text-destructive">
          {keyError}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          {helpText}{' '}
          <ManagedRuntimeLinkButton onClick={() => openAppHttpLink(getKeyUrl)}>
            {t('accounts.antigravity.apiKeyGet', 'Get API key')}
          </ManagedRuntimeLinkButton>
        </p>
      )}
    </div>
  )
}
