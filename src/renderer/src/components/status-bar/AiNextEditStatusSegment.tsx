import { useEffect, useState } from 'react'
import { appStoreActions } from '@/store/actions'
import { useAppStore } from '@/store/index'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import {
  refreshNextEditStatus,
  resetNextEditOutcome,
  useNextEditUiState
} from '@/lib/editor/ai-next-edit/next-edit-status-store'
import { NEXT_EDIT_DEFAULT_DAILY_CAP_USD } from '../../../../shared/editor/ai-next-edit/ai-next-edit-types'
import { GENERAL_SETTING_ANCHORS } from '../settings/general/general-setting-anchors'
import { AiNextEditPopoverSegment, type AiNextEditStatusState } from './AiNextEditStatusSegmentView'

function useEditingTextFile(): boolean {
  return useAppStoreFields(['activeTabType', 'activeFileId', 'openFiles'], (state) => {
    if (state.activeTabType !== 'editor') {
      return false
    }
    const file = state.openFiles.find((entry) => entry.id === state.activeFileId)
    return !!file && !file.diffSource
  })
}

function openAiNextEditSettings(): void {
  const store = useAppStore.getState()
  store.openSettingsTarget({
    pane: 'general',
    repoId: null,
    sectionId: GENERAL_SETTING_ANCHORS.aiNextEdit
  })
  store.openSettingsPage()
}

/** AI next edit on/off and today's spend, shown while a file is open in the editor. */
export function AiNextEditStatusSegment(): React.JSX.Element | null {
  const visible = useEditingTextFile()
  const enabled = useAppStoreKey('settings', (settings) => settings?.aiNextEditEnabled === true)
  const capSetting = useAppStoreKey('settings', (settings) => settings?.aiNextEditDailyCapUsd)
  const { status, outcome } = useNextEditUiState()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (open) {
      void refreshNextEditStatus()
    }
  }, [open])
  if (!visible) {
    return null
  }
  const capUsd = capSetting ?? status?.capUsd ?? NEXT_EDIT_DEFAULT_DAILY_CAP_USD
  const spentTodayUsd = status?.spentTodayUsd ?? 0
  let state: AiNextEditStatusState = 'off'
  if (enabled) {
    state = outcome === 'ok' ? 'on' : outcome
    if (state === 'on' && spentTodayUsd >= capUsd) {
      state = 'capped'
    }
    if (state === 'capped' && spentTodayUsd < capUsd) {
      state = 'on'
    }
  }
  return (
    <AiNextEditPopoverSegment
      view={{ state, spentTodayUsd, capUsd, stats: status?.stats }}
      open={open}
      onOpenChange={setOpen}
      onToggle={() => {
        resetNextEditOutcome()
        void appStoreActions.updateSettings({ aiNextEditEnabled: !enabled })
      }}
      onOpenSettings={() => {
        setOpen(false)
        openAiNextEditSettings()
      }}
    />
  )
}
