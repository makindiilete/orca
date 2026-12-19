import { defineFixture } from '../../../component-fixtures/component-fixture'
import { AiNextEditSettingsView } from './AiNextEditSettingsView'
import { MarkdownDefaultViewSetting } from './MarkdownDefaultViewSetting'
import { RichMarkdownSpellcheckSetting } from './RichMarkdownSpellcheckSetting'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { getDefaultSettings } from '../../../../../shared/orca-profiles/constants'

const noop = (): void => {}

export const signIn = defineFixture({
  width: 720,
  render: () => (
    <AiNextEditSettingsView
      enabled
      capUsd={1}
      spentTodayUsd={0.042}
      credentialSource="default"
      onEnabledChange={noop}
      onCapCommit={noop}
      onSaveKey={noop}
      onClearKey={noop}
    />
  )
})

export const savedKeyOff = defineFixture({
  width: 720,
  render: () => (
    <AiNextEditSettingsView
      enabled={false}
      capUsd={2}
      spentTodayUsd={0}
      credentialSource="saved-key"
      onEnabledChange={noop}
      onCapCommit={noop}
      onSaveKey={noop}
      onClearKey={noop}
    />
  )
})

const settings = getDefaultSettings('/Users/dev')

function MarkdownGroup(): React.JSX.Element {
  return (
    <SettingsGroup title="Markdown">
      <MarkdownDefaultViewSetting settings={settings} />
      <RichMarkdownSpellcheckSetting settings={settings} updateSettings={noop} />
    </SettingsGroup>
  )
}

export const placementToday = defineFixture({
  width: 720,
  render: () => <MarkdownGroup />
})

export const placementProposed = defineFixture({
  width: 720,
  render: () => (
    <div className="space-y-6">
      <MarkdownGroup />
      <AiNextEditSettingsView
        enabled={false}
        capUsd={1}
        spentTodayUsd={0}
        credentialSource="default"
        onEnabledChange={noop}
        onCapCommit={noop}
        onSaveKey={noop}
        onClearKey={noop}
      />
    </div>
  )
})
