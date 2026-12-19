import { toast } from 'sonner'
import { GENERAL_SETTING_ANCHORS } from '../general/general-setting-anchors'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { NEXT_EDIT_DEFAULT_DAILY_CAP_USD } from '../../../../../shared/editor/ai-next-edit/ai-next-edit-types'
import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { translateSearchKeyword } from '../search/settings-search-keywords'
import {
  refreshNextEditStatus,
  resetNextEditOutcome,
  useNextEditUiState
} from '@/lib/editor/ai-next-edit/next-edit-status-store'
import { AiNextEditSettingsView } from './AiNextEditSettingsView'

export function getAiNextEditSearchEntry(t: Translate = translate) {
  return {
    title: t('settings.editor.aiNextEdit.group', 'AI next edit'),
    description: t(
      'settings.editor.aiNextEdit.searchDescription',
      'Suggest your next edit with Claude Haiku, with a daily spending limit.'
    ),
    keywords: [
      ...translateSearchKeyword(
        'settings.editor.aiNextEdit.keywordAi',
        'ai',
        { aliases: ['claude', 'haiku'] },
        t
      ),
      ...translateSearchKeyword(
        'settings.editor.aiNextEdit.keywordTab',
        'tab',
        { aliases: ['autocomplete', 'suggestion'] },
        t
      ),
      ...translateSearchKeyword(
        'settings.editor.aiNextEdit.keywordKey',
        'api key',
        { aliases: ['anthropic'] },
        t
      ),
      ...translateSearchKeyword(
        'settings.editor.aiNextEdit.keywordLimit',
        'limit',
        { aliases: ['budget', 'spend'] },
        t
      )
    ]
  }
}

export function AiNextEditSetting({
  settings,
  updateSettings
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}): React.JSX.Element {
  const t = useTranslate()
  const { status } = useNextEditUiState()
  const capUsd = settings.aiNextEditDailyCapUsd ?? NEXT_EDIT_DEFAULT_DAILY_CAP_USD
  const afterKeyChange = (): void => {
    resetNextEditOutcome()
    void refreshNextEditStatus()
  }
  return (
    <SearchableSetting id={GENERAL_SETTING_ANCHORS.aiNextEdit} {...getAiNextEditSearchEntry(t)}>
      <AiNextEditSettingsView
        key={capUsd}
        enabled={settings.aiNextEditEnabled === true}
        capUsd={capUsd}
        spentTodayUsd={status?.spentTodayUsd ?? 0}
        credentialSource={status?.credentialSource ?? 'default'}
        onEnabledChange={(enabled) => {
          updateSettings({ aiNextEditEnabled: enabled })
          resetNextEditOutcome()
        }}
        onCapCommit={(value) => {
          updateSettings({ aiNextEditDailyCapUsd: value })
          resetNextEditOutcome()
          setTimeout(() => void refreshNextEditStatus(), 300)
        }}
        onSaveKey={(apiKey) => {
          window.api.aiNextEdit
            .saveApiKey({ apiKey })
            .then(afterKeyChange)
            .catch(() =>
              toast.error(t('settings.editor.aiNextEdit.saveFailed', 'Could not save the key.'))
            )
        }}
        onClearKey={() => {
          void window.api.aiNextEdit.clearApiKey().then(afterKeyChange)
        }}
      />
    </SearchableSetting>
  )
}
