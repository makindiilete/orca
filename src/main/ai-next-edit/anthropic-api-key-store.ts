import { createEncryptedApiKeyFileStore } from '../credentials/encrypted-api-key-file-store'

const store = createEncryptedApiKeyFileStore({
  fileName: 'ai-next-edit-anthropic-api-key.enc',
  envelopePrefix: 'orca-ai-next-edit-anthropic-api-key:v1:',
  providerLabel: 'Anthropic',
  logScope: 'ai-next-edit'
})

export function hasSavedAnthropicApiKey(): Promise<boolean> {
  return store.has()
}

export function readSavedAnthropicApiKey(): Promise<string | null> {
  return store.read()
}

export async function saveAnthropicApiKey(key: string): Promise<void> {
  const trimmed = key.trim()
  if (!trimmed || /[\r\n]/.test(trimmed)) {
    throw new Error('Anthropic API key must be a single non-empty line')
  }
  await store.save(trimmed)
}

export function clearAnthropicApiKey(): Promise<void> {
  return store.clear()
}
