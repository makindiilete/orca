import { DropdownMenuCheckboxItem } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { toggleTsService } from '@/lib/editor/ts-language-service/ts-service-status-store'
import { useActiveTsServiceWorktree, useTsServiceSwitchView } from './use-ts-service-switch'

/** The same per-project switch as the status bar, for when the status bar is hidden. */
export function TsServiceMenuItem(): React.JSX.Element | null {
  const t = useTranslate()
  const view = useTsServiceSwitchView(useActiveTsServiceWorktree())
  if (!view) {
    return null
  }
  return (
    <DropdownMenuCheckboxItem
      checked={view.on}
      disabled={view.unavailable}
      onCheckedChange={() => void toggleTsService(view.worktreeId)}
    >
      {t('editor.tsLanguageService.menuItem', 'TypeScript Help')}
    </DropdownMenuCheckboxItem>
  )
}
