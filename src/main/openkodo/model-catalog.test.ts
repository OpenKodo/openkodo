import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchOpenKodoModelCatalog, invalidateOpenKodoModelCatalog } from './model-catalog'

const ACCOUNT_MODELS = {
  data: [
    {
      id: 'deepseek-v4-pro-0813',
      name: 'DeepSeek V4 Pro 0813',
      context_length: 1_000_000,
      max_completion_tokens: 131_072,
      reasoning: { supported: true, efforts: ['none', 'low', 'high', 'max'] },
      reasoning_efforts: ['none', 'low', 'high', 'max'],
      supported_parameters: ['stream', 'tools']
    },
    {
      id: 'kling-3.0',
      name: 'Kling 3.0',
      context_length: 1_000_000,
      supported_parameters: ['stream']
    },
    {
      id: 'private-chat',
      name: 'Private Chat',
      context_length: 64_000,
      supported_parameters: ['stream']
    }
  ]
}

const PUBLIC_MODELS = {
  models: [
    {
      id: 'dcae5c46-771b-40a2-a1ff-04b9c57b4fee',
      code: 'deepseek-v4-pro-0813',
      name: 'DeepSeek V4 Pro 0813',
      kind: 'chat',
      context_window: 1_000_000,
      max_output: 131_072,
      reasoning: { supported: true, efforts: ['none', 'low', 'high', 'max'] },
      capabilities: ['text', 'reasoning', 'tools'],
      architecture: { input_modalities: ['text'] },
      offpeak_input_price_micros_per_mtok: 660_000,
      offpeak_output_price_micros_per_mtok: 1_980_000,
      offpeak_cached_input_price_micros_per_mtok: 22_000
    },
    {
      code: 'kling-3.0',
      name: 'Kling 3.0',
      kind: 'video',
      architecture: { input_modalities: ['text'] }
    }
  ]
}

function stubFetch(account: unknown = ACCOUNT_MODELS, catalog: unknown = PUBLIC_MODELS): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const body = url.includes('/api/public/') ? catalog : account
      return new Response(JSON.stringify(body), { status: 200 })
    })
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  invalidateOpenKodoModelCatalog()
})

describe('OpenKodo model catalog', () => {
  it('lists the plan’s chat models with catalog metadata merged in', async () => {
    stubFetch()

    const models = await fetchOpenKodoModelCatalog('ok_live_test')

    expect(models.map((model) => model.id)).toEqual(['deepseek-v4-pro-0813'])
    expect(models[0]).toMatchObject({
      name: 'DeepSeek V4 Pro 0813',
      contextWindowTokens: 1_000_000,
      maxOutputTokens: 131_072,
      reasoning: true,
      reasoningEfforts: ['none', 'low', 'high', 'max'],
      inputModalities: ['text'],
      toolCall: true,
      cost: { input: 0.66, output: 1.98, cacheRead: 0.022 }
    })
  })

  it('drops video rows from the account list and tool-less rows the catalog does not know', async () => {
    stubFetch()

    const models = await fetchOpenKodoModelCatalog('ok_live_test')

    expect(models.some((model) => model.id === 'kling-3.0')).toBe(false)
    expect(models.some((model) => model.id === 'private-chat')).toBe(false)
  })

  it('fails instead of listing chat models when the account list itself is unavailable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/models')
          ? new Response('unauthorized', { status: 401 })
          : new Response(JSON.stringify(PUBLIC_MODELS), { status: 200 })
      )
    )

    await expect(fetchOpenKodoModelCatalog('ok_live_test')).rejects.toThrow('(401)')
  })
})
