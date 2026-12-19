import { Settings2, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Progress } from '@/components/ui/progress'
import { Switch } from '@/components/ui/switch'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { NextEditStats } from '../../../../shared/editor/ai-next-edit/next-edit-stats'
import { usd } from './ai-next-edit-format'
import { AiNextEditUsageTable } from './AiNextEditUsageTable'
import { STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS } from './composition/status-bar-context-menu-policy'

export type AiNextEditStatusState = 'off' | 'on' | 'capped' | 'no-credentials' | 'error'

export type AiNextEditStatusView = {
  state: AiNextEditStatusState
  spentTodayUsd: number
  capUsd: number
  stats?: NextEditStats
}

function shortLabel(view: AiNextEditStatusView, t: Translate): string {
  switch (view.state) {
    case 'off':
      return t('editor.aiNextEdit.statusOff', 'Off')
    case 'on':
      return `${usd(view.spentTodayUsd)} / ${usd(view.capUsd)}`
    case 'capped':
      return t('editor.aiNextEdit.statusCapped', 'Limit reached')
    case 'no-credentials':
      return t('editor.aiNextEdit.statusNoCredentials', 'Sign in needed')
    case 'error':
      return t('editor.aiNextEdit.statusError', 'Error')
  }
}

function description(view: AiNextEditStatusView, t: Translate): string {
  switch (view.state) {
    case 'off':
      return t('editor.aiNextEdit.descOff', 'AI next edit is off. Click to turn it on.')
    case 'on':
      return t(
        'editor.aiNextEdit.descOn',
        'Suggests your next edit with Claude Haiku. Tab accepts. Spent {{spent}} of {{cap}} today.',
        { spent: usd(view.spentTodayUsd), cap: usd(view.capUsd) }
      )
    case 'capped':
      return t(
        'editor.aiNextEdit.descCapped',
        "Today's {{cap}} limit is reached. Suggestions resume tomorrow, or raise the limit in Settings.",
        { cap: usd(view.capUsd) }
      )
    case 'no-credentials':
      return t(
        'editor.aiNextEdit.descNoCredentials',
        'No Anthropic sign-in found. Run `ant auth login` or add a key in Settings.'
      )
    case 'error':
      return t('editor.aiNextEdit.descError', 'The last request failed. Orca will retry.')
  }
}

function SegmentFace({ view }: { view: AiNextEditStatusView }): React.JSX.Element {
  const t = useTranslate()
  const active = view.state !== 'off'
  const warn = view.state === 'capped' || view.state === 'no-credentials' || view.state === 'error'
  return (
    <>
      <Sparkles className={cn('size-3 shrink-0', active && 'text-foreground')} />
      <span className={cn('text-[11px] font-medium', active && 'text-foreground')}>
        {t('editor.aiNextEdit.short', 'AI')}
      </span>
      <span className={cn('text-[11px] tabular-nums', warn && 'text-destructive')}>
        {shortLabel(view, t)}
      </span>
    </>
  )
}

const SEGMENT_CLASS =
  'inline-flex min-w-0 cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-muted-foreground transition-colors hover:bg-accent/70 hover:text-foreground'

/** Click opens a small panel with the switch, today's spend and a link to settings. */
export function AiNextEditPopoverSegment({
  view,
  open,
  onOpenChange,
  onToggle,
  onOpenSettings
}: {
  view: AiNextEditStatusView
  open?: boolean
  onOpenChange?: (open: boolean) => void
  onToggle: () => void
  onOpenSettings: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const percent = view.capUsd > 0 ? Math.min(100, (view.spentTodayUsd / view.capUsd) * 100) : 100
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          {...STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS}
          className={SEGMENT_CLASS}
          aria-label={t('editor.aiNextEdit.ariaLabel', 'AI next edit: {{label}}', {
            label: shortLabel(view, t)
          })}
        >
          <SegmentFace view={view} />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" sideOffset={6} className="w-80">
        <div className="space-y-3 p-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">
              {t('editor.aiNextEdit.title', 'AI next edit')}
            </span>
            <Switch
              checked={view.state !== 'off'}
              onCheckedChange={onToggle}
              aria-label={t('editor.aiNextEdit.title', 'AI next edit')}
            />
          </div>
          <p className="text-xs text-muted-foreground">{description(view, t)}</p>
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">
                {t('editor.aiNextEdit.spentToday', 'Spent today')}
              </span>
              <span className="tabular-nums">
                {usd(view.spentTodayUsd)} / {usd(view.capUsd)}
              </span>
            </div>
            <Progress value={percent} className="h-1.5" />
          </div>
          {view.stats ? <AiNextEditUsageTable stats={view.stats} /> : null}
          <Button
            variant="ghost"
            size="xs"
            className="w-full justify-start"
            onClick={onOpenSettings}
          >
            <Settings2 className="size-3.5" />
            {t('editor.aiNextEdit.openSettings', 'Limit and key settings…')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
