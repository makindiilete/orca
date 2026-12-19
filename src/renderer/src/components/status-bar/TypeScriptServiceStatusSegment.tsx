import { FileCode2 } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import {
  toggleTsService,
  useTsServiceMemoryPolling
} from '@/lib/editor/ts-language-service/ts-service-status-store'
import {
  useActiveTsServiceWorktree,
  useTsServiceSwitchView
} from '../editor/ts-language-service/use-ts-service-switch'
import { STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS } from './composition/status-bar-context-menu-policy'

/** Per-project TypeScript language server switch, shown while a TS/JS file is the active editor. */
export function TypeScriptServiceStatusSegment(): React.JSX.Element | null {
  const t = useTranslate()
  const worktreeId = useActiveTsServiceWorktree()
  const view = useTsServiceSwitchView(worktreeId)
  useTsServiceMemoryPolling(view?.on === true)
  if (!view) {
    return null
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          {...STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS}
          role="switch"
          aria-checked={view.on}
          disabled={view.unavailable}
          onClick={() => void toggleTsService(view.worktreeId)}
          className="inline-flex min-w-0 cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-muted-foreground transition-colors hover:bg-accent/70 hover:text-foreground disabled:cursor-default disabled:opacity-60 disabled:hover:bg-transparent"
          aria-label={t(
            'editor.tsLanguageService.statusAriaLabel',
            'TypeScript language server: {{label}}',
            {
              label: view.label
            }
          )}
        >
          <FileCode2
            className={`size-3 shrink-0 ${view.on ? 'text-foreground' : ''} ${view.busy ? 'animate-pulse' : ''}`}
          />
          <span className={`text-[11px] font-medium ${view.on ? 'text-foreground' : ''}`}>
            {t('editor.tsLanguageService.short', 'TS')}
          </span>
          <span className={`text-[11px] ${view.failed ? 'text-destructive' : ''}`}>
            {view.label}
          </span>
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={6} className="max-w-72">
        {view.description}
      </TooltipContent>
    </Tooltip>
  )
}
