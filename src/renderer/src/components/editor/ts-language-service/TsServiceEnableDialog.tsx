import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useTranslate } from '@/i18n/use-translate'
import {
  dismissTsServicePrompt,
  enableTsService,
  useTsServiceUiState
} from '@/lib/editor/ts-language-service/ts-service-status-store'
import { formatMemoryCompact } from '@/components/status-bar/resources/popover/resource-memory-format'
import { projectNameOf } from './use-ts-service-switch'
import { splitWorktreeIdForFilesystem } from '../../../../../shared/worktree/id'

/** Warns before a new TypeScript server joins ones already running, with each one's RAM. */
export function TsServiceEnableDialog(): React.JSX.Element {
  const t = useTranslate()
  const { prompt } = useTsServiceUiState()
  const targetPath = prompt ? splitWorktreeIdForFilesystem(prompt.worktreeId)?.worktreePath : null
  const project = targetPath ? projectNameOf({ rootPath: targetPath }) : ''
  return (
    <Dialog
      open={prompt !== null}
      onOpenChange={(open) => (open ? null : dismissTsServicePrompt())}
    >
      <DialogContent size="list">
        <DialogHeader>
          <DialogTitle>
            {t('editor.tsLanguageService.promptTitle', 'Turn on TypeScript for {{project}}?', {
              project
            })}
          </DialogTitle>
          <DialogDescription>
            {t(
              'editor.tsLanguageService.promptDescription',
              'TypeScript servers are already on for these projects. Each one uses memory until you turn it off.'
            )}
          </DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col divide-y divide-border rounded-md border border-border text-sm">
          {(prompt?.others ?? []).map((other) => (
            <li
              key={other.worktreeId}
              className="flex items-center justify-between gap-3 px-3 py-2"
            >
              <span className="min-w-0 truncate font-medium">{projectNameOf(other)}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {other.memoryBytes === undefined
                  ? t('editor.tsLanguageService.starting', 'Starting…')
                  : formatMemoryCompact(other.memoryBytes)}
              </span>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={dismissTsServicePrompt}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => prompt && void enableTsService(prompt.worktreeId, { stopOthers: true })}
          >
            {t('editor.tsLanguageService.stopOthers', 'Turn off the others and turn on')}
          </Button>
          <Button
            type="button"
            autoFocus
            onClick={() => prompt && void enableTsService(prompt.worktreeId)}
          >
            {t('editor.tsLanguageService.turnOnAnyway', 'Turn on anyway')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
