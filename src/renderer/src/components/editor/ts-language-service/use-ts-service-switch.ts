import { useTranslate } from '@/i18n/use-translate'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { tsServiceLanguageId } from '@/lib/editor/ts-language-service/ts-service-documents'
import { useTsServiceUiState } from '@/lib/editor/ts-language-service/ts-service-status-store'
import { formatMemoryCompact } from '@/components/status-bar/resources/popover/resource-memory-format'
import type { TsServiceStatus } from '../../../../../shared/editor/ts-language-service/ts-language-service-types'

export type TsServiceSwitchView = {
  worktreeId: string
  on: boolean
  busy: boolean
  failed: boolean
  unavailable: boolean
  /** Short status-bar text after "TS". */
  label: string
  /** One sentence for the tooltip. */
  description: string
}

/** The active editor file's project, when it is a TS/JS file in a workspace. */
export function useActiveTsServiceWorktree(): string | null {
  return useAppStoreFields(['activeTabType', 'activeFileId', 'openFiles'], (state) => {
    if (state.activeTabType !== 'editor') {
      return null
    }
    const file = state.openFiles.find((entry) => entry.id === state.activeFileId)
    if (!file?.worktreeId || file.diffSource || !tsServiceLanguageId(file.filePath)) {
      return null
    }
    return file.worktreeId
  })
}

export function projectNameOf(status: Pick<TsServiceStatus, 'rootPath'>): string {
  const parts = status.rootPath.split(/[\\/]/).filter(Boolean)
  return parts.at(-1) ?? status.rootPath
}

export function useTsServiceSwitchView(worktreeId: string | null): TsServiceSwitchView | null {
  const t = useTranslate()
  const { statuses } = useTsServiceUiState()
  const switchedOn = useAppStoreKey(
    'settings',
    (settings) =>
      !!worktreeId &&
      (settings?.typescriptLanguageServiceWorktreeIds?.includes(worktreeId) ?? false)
  )
  if (!worktreeId) {
    return null
  }
  const status = statuses.find((entry) => entry.worktreeId === worktreeId)
  const base = { worktreeId, on: false, busy: false, failed: false, unavailable: false }
  if (status?.state === 'unavailable') {
    return {
      ...base,
      unavailable: true,
      label: t('editor.tsLanguageService.unavailable', 'Not available'),
      description:
        status.unavailableReason === 'not-local'
          ? t(
              'editor.tsLanguageService.notLocal',
              'TypeScript help runs only for projects on this computer.'
            )
          : t(
              'editor.tsLanguageService.noTypeScript',
              'No TypeScript in this project. Install it (npm i -D typescript), then try again.'
            )
    }
  }
  if (status?.state === 'failed') {
    return {
      ...base,
      failed: true,
      label: t('editor.tsLanguageService.failed', 'Stopped'),
      description: t(
        'editor.tsLanguageService.failedDescription',
        'The TypeScript server stopped unexpectedly. Click to start it again.'
      )
    }
  }
  const offDescription = t(
    'editor.tsLanguageService.offDescription',
    'Click to turn on TypeScript help (types on hover, errors, quick fixes, hints) for this project.'
  )
  if (status?.state === 'starting' || (status?.state === 'ready' && status.loading)) {
    return {
      ...base,
      on: true,
      busy: true,
      label:
        status.state === 'starting'
          ? t('editor.tsLanguageService.starting', 'Starting…')
          : t('editor.tsLanguageService.loading', 'Loading project…'),
      description: t(
        'editor.tsLanguageService.onDescription',
        'Click to turn it off and free its memory.'
      )
    }
  }
  if (status?.state === 'ready') {
    return {
      ...base,
      on: true,
      label:
        status.memoryBytes === undefined
          ? t('editor.tsLanguageService.on', 'On')
          : formatMemoryCompact(status.memoryBytes),
      description: t(
        'editor.tsLanguageService.onDescription',
        'Click to turn it off and free its memory.'
      )
    }
  }
  if (switchedOn) {
    // Remembered from an earlier session: starts with the first file the editor sends.
    return {
      ...base,
      on: true,
      label: t('editor.tsLanguageService.on', 'On'),
      description: t(
        'editor.tsLanguageService.onDescription',
        'Click to turn it off and free its memory.'
      )
    }
  }
  return { ...base, label: t('editor.tsLanguageService.off', 'Off'), description: offDescription }
}
