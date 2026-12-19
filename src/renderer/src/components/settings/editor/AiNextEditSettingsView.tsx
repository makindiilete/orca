import { useState } from 'react'
import { Lock, LockOpen } from 'lucide-react'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Input } from '../../ui/input'
import { Label } from '../../ui/label'
import { Progress } from '../../ui/progress'
import { useTranslate } from '@/i18n/use-translate'
import { SettingsRow, SettingsSwitchRow } from '../form-controls/SettingsFormControls'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import type { NextEditCredentialSource } from '../../../../../shared/editor/ai-next-edit/ai-next-edit-types'

export type AiNextEditSettingsViewProps = {
  enabled: boolean
  capUsd: number
  spentTodayUsd: number
  credentialSource: NextEditCredentialSource
  onEnabledChange: (enabled: boolean) => void
  onCapCommit: (capUsd: number) => void
  onSaveKey: (key: string) => void
  onClearKey: () => void
}

export function AiNextEditSettingsView({
  enabled,
  capUsd,
  spentTodayUsd,
  credentialSource,
  onEnabledChange,
  onCapCommit,
  onSaveKey,
  onClearKey
}: AiNextEditSettingsViewProps): React.JSX.Element {
  const t = useTranslate()
  const [capDraft, setCapDraft] = useState(capUsd.toFixed(2))
  const [keyDraft, setKeyDraft] = useState('')
  const percent = capUsd > 0 ? Math.min(100, (spentTodayUsd / capUsd) * 100) : 100
  const saved = credentialSource === 'saved-key'

  const commitCap = (): void => {
    const value = Number(capDraft)
    if (Number.isFinite(value) && value >= 0) {
      onCapCommit(Math.round(value * 100) / 100)
    } else {
      setCapDraft(capUsd.toFixed(2))
    }
  }

  return (
    <SettingsGroup title={t('settings.editor.aiNextEdit.group', 'AI next edit')}>
      <SettingsSwitchRow
        label={t('settings.editor.aiNextEdit.enable', 'Suggest next edits')}
        description={t(
          'settings.editor.aiNextEdit.enableDescription',
          'Claude Haiku guesses your next edit and shows it in gray. Tab accepts, Esc dismisses. The code around your cursor is sent to Anthropic; secret and Git-ignored files never are.'
        )}
        checked={enabled}
        onChange={onEnabledChange}
      />
      <SettingsRow
        label={t('settings.editor.aiNextEdit.cap', 'Daily spending limit')}
        description={t(
          'settings.editor.aiNextEdit.capDescription',
          'Suggestions stop for the rest of the day once this computer reaches it.'
        )}
        note={
          <div className="max-w-64 space-y-1 pt-1">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{t('settings.editor.aiNextEdit.spentToday', 'Spent today')}</span>
              <span className="tabular-nums">
                ${spentTodayUsd.toFixed(3)} / ${capUsd.toFixed(2)}
              </span>
            </div>
            <Progress value={percent} className="h-1.5" />
          </div>
        }
        control={
          <div className="flex items-center gap-1.5">
            <span className="text-sm text-muted-foreground">$</span>
            <Input
              inputMode="decimal"
              value={capDraft}
              onChange={(event) => setCapDraft(event.target.value)}
              onBlur={commitCap}
              onKeyDown={(event) => event.key === 'Enter' && commitCap()}
              className="h-8 w-20 text-right tabular-nums"
              aria-label={t('settings.editor.aiNextEdit.cap', 'Daily spending limit')}
            />
          </div>
        }
      />
      <div className="space-y-2 py-3" data-settings-row="">
        <div className="flex items-center gap-2">
          <Label>{t('settings.editor.aiNextEdit.key', 'Anthropic API key')}</Label>
          <Badge
            variant="outline"
            className="h-5 gap-1 rounded-full px-2 text-[10px] font-medium text-muted-foreground"
          >
            {saved ? <Lock className="size-3" /> : <LockOpen className="size-3" />}
            {saved
              ? t('settings.editor.aiNextEdit.keySaved', 'Saved key, encrypted')
              : t('settings.editor.aiNextEdit.keyDefault', 'Using ant sign-in')}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          {t(
            'settings.editor.aiNextEdit.keyDescription',
            'Optional. Without a saved key, Orca uses ANTHROPIC_API_KEY or your `ant auth login` sign-in.'
          )}
        </p>
        <div className="flex gap-2">
          <Input
            type="password"
            value={keyDraft}
            onChange={(event) => setKeyDraft(event.target.value)}
            placeholder={saved ? '••••••••••••' : 'sk-ant-…'}
            className="flex-1 text-xs"
            autoComplete="off"
            spellCheck={false}
          />
          <Button
            size="sm"
            className="h-7 shrink-0 text-xs"
            disabled={keyDraft.trim() === ''}
            onClick={() => {
              onSaveKey(keyDraft.trim())
              setKeyDraft('')
            }}
          >
            {t('settings.editor.aiNextEdit.saveKey', 'Save')}
          </Button>
          {saved ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 shrink-0 text-xs text-muted-foreground hover:text-foreground"
              onClick={onClearKey}
            >
              {t('settings.editor.aiNextEdit.clearKey', 'Remove')}
            </Button>
          ) : null}
        </div>
      </div>
    </SettingsGroup>
  )
}
