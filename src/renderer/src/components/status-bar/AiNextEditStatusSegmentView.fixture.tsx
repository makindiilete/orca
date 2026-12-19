import { defineFixture } from '../../component-fixtures/component-fixture'
import { AiNextEditPopoverSegment, type AiNextEditStatusView } from './AiNextEditStatusSegmentView'

const noop = (): void => {}
const states: [string, AiNextEditStatusView][] = [
  ['off', { state: 'off', spentTodayUsd: 0, capUsd: 1 }],
  ['on', { state: 'on', spentTodayUsd: 0.042, capUsd: 1 }],
  ['capped', { state: 'capped', spentTodayUsd: 1, capUsd: 1 }],
  ['no-credentials', { state: 'no-credentials', spentTodayUsd: 0, capUsd: 1 }]
]

function Strip({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="flex h-6 items-center justify-end gap-3 bg-shell-frame px-3.5 text-xs">
      {children}
    </div>
  )
}

export const faces = defineFixture({
  width: 420,
  render: () => (
    <div className="space-y-2 p-2">
      {states.map(([name, view]) => (
        <div key={name} className="flex items-center gap-3">
          <span className="w-28 text-[11px] text-muted-foreground">{name}</span>
          <div className="flex-1">
            <Strip>
              <AiNextEditPopoverSegment view={view} onToggle={noop} onOpenSettings={noop} />
            </Strip>
          </div>
        </div>
      ))}
    </div>
  )
})

export const popoverOpen = defineFixture({
  width: 420,
  render: () => (
    <div className="flex h-72 flex-col justify-end">
      <Strip>
        <AiNextEditPopoverSegment
          view={{ state: 'on', spentTodayUsd: 0.042, capUsd: 1 }}
          open
          onToggle={noop}
          onOpenSettings={noop}
        />
      </Strip>
    </div>
  )
})
