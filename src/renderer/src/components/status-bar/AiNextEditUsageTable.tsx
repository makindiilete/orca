import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import type {
  NextEditPeriodStats,
  NextEditStats
} from '../../../../shared/editor/ai-next-edit/next-edit-stats'
import { usdFine as usd } from './ai-next-edit-format'

const WORKING_DAYS_PER_MONTH = 22

type Row = { label: string; value: (period: NextEditPeriodStats) => string }

/** Counted on this machine as you work; reading it costs nothing. */
export function AiNextEditUsageTable({ stats }: { stats: NextEditStats }): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const count = (value: number): string => value.toLocaleString(locale)
  const rows: Row[] = [
    {
      label: t('editor.aiNextEdit.usageRequests', 'Guesses paid for'),
      value: (p) => count(p.requests)
    },
    { label: t('editor.aiNextEdit.usageShown', 'Shown to you'), value: (p) => count(p.shown) },
    { label: t('editor.aiNextEdit.usageAccepted', 'Accepted'), value: (p) => count(p.accepted) },
    {
      label: t('editor.aiNextEdit.usageKeystrokes', 'Keystrokes saved'),
      value: (p) => count(p.keystrokes)
    },
    { label: t('editor.aiNextEdit.usageSpent', 'Spent'), value: (p) => usd(p.usd) }
  ]
  const periods = [
    { id: 'today', stats: stats.today },
    { id: 'week', stats: stats.week },
    { id: 'month', stats: stats.month }
  ]
  const { month } = stats
  const averageDay = month.activeDays > 0 ? month.usd / month.activeDays : 0
  return (
    <div className="space-y-1.5">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-muted-foreground">
            <th className="py-0.5 text-left font-normal">
              {t('editor.aiNextEdit.usageTitle', 'Your use')}
            </th>
            <th className="py-0.5 text-right font-normal">
              {t('editor.aiNextEdit.usageToday', 'Today')}
            </th>
            <th className="py-0.5 text-right font-normal">
              {t('editor.aiNextEdit.usageWeek', '7 days')}
            </th>
            <th className="py-0.5 text-right font-normal">
              {t('editor.aiNextEdit.usageMonth', '30 days')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-t border-border">
              <td className="py-1 text-muted-foreground">{row.label}</td>
              {periods.map((period) => (
                <td key={period.id} className="py-1 text-right tabular-nums">
                  {row.value(period.stats)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {month.activeDays > 0 ? (
        <p className="text-xs text-muted-foreground">
          {t(
            'editor.aiNextEdit.usageProjection',
            'A day you code costs about {{day}}, so about {{month}} a month over {{days}} working days.',
            {
              day: usd(averageDay),
              month: usd(averageDay * WORKING_DAYS_PER_MONTH),
              days: WORKING_DAYS_PER_MONTH
            }
          )}
          {month.accepted > 0
            ? ` ${t(
                'editor.aiNextEdit.usagePerAccept',
                'Each accepted guess costs about {{cost}}.',
                {
                  cost: usd(month.usd / month.accepted)
                }
              )}`
            : null}
        </p>
      ) : null}
    </div>
  )
}
