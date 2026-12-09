import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  configureOpenCodeForOpenKodo,
  openCodeConfigPath,
  removeOpenKodoFromOpenCode
} from './opencode-config'
import { openKodoModelsFromPresets } from './model-catalog'

const MODELS = openKodoModelsFromPresets([
  { code: 'deepseek-v4.1-flash-1017', name: 'DeepSeek V4.1 Flash 1017' },
  { code: 'deepseek-v4-pro-0813', name: 'DeepSeek V4 Pro 0813' }
])

describe('OpenCode provider config', () => {
  beforeEach(async () => {
    process.env.XDG_CONFIG_HOME = await mkdtemp(join(tmpdir(), 'openkodo-config-'))
  })

  it('adds the provider and keeps the existing config', async () => {
    const path = openCodeConfigPath()
    await mkdir(join(path, '..'), { recursive: true })
    await writeFile(path, JSON.stringify({ theme: 'dark', model: 'anthropic/claude' }, null, 2))

    const result = await configureOpenCodeForOpenKodo('ok_live_test', MODELS)
    expect(result.ok).toBe(true)

    const config = JSON.parse(await readFile(path, 'utf8'))
    expect(config.theme).toBe('dark')
    expect(config.model).toBe('anthropic/claude')
    expect(config.provider.openkodo.options.apiKey).toBe('ok_live_test')
    expect(config.provider.openkodo.options.baseURL).toBe('https://api.openkodo.dev/v1')
    expect(Object.keys(config.provider.openkodo.models)).toEqual([
      'deepseek-v4.1-flash-1017',
      'deepseek-v4-pro-0813'
    ])

    await removeOpenKodoFromOpenCode()
    const cleaned = JSON.parse(await readFile(path, 'utf8'))
    expect(cleaned.provider.openkodo).toBeUndefined()
    expect(cleaned.model).toBe('anthropic/claude')
  })

  it('prefixes a bare OpenKodo model so the provider actually runs', async () => {
    const path = openCodeConfigPath()
    await mkdir(join(path, '..'), { recursive: true })
    await writeFile(path, JSON.stringify({ model: 'deepseek-v4-pro-0813' }, null, 2))

    await configureOpenCodeForOpenKodo('ok_live_test', MODELS)

    expect(JSON.parse(await readFile(path, 'utf8')).model).toBe('openkodo/deepseek-v4-pro-0813')
  })

  it('picks the preferred model when the config names none', async () => {
    const path = openCodeConfigPath()
    await mkdir(join(path, '..'), { recursive: true })
    await writeFile(path, JSON.stringify({ theme: 'dark' }, null, 2))

    await configureOpenCodeForOpenKodo('ok_live_test', MODELS)

    expect(JSON.parse(await readFile(path, 'utf8')).model).toBe('openkodo/deepseek-v4-pro-0813')
  })

  it('drops a bare OpenKodo model on sign-out', async () => {
    const path = openCodeConfigPath()
    await mkdir(join(path, '..'), { recursive: true })
    await writeFile(path, JSON.stringify({ model: 'deepseek-v4-pro-0813' }, null, 2))
    await configureOpenCodeForOpenKodo('ok_live_test', MODELS)

    await removeOpenKodoFromOpenCode()

    expect(JSON.parse(await readFile(path, 'utf8')).model).toBeUndefined()
  })

  it('refuses to rewrite a file it cannot parse', async () => {
    const path = openCodeConfigPath()
    await mkdir(join(path, '..'), { recursive: true })
    await writeFile(path, '{ this is not json')

    const result = await configureOpenCodeForOpenKodo('ok_live_test', MODELS)
    expect(result.ok).toBe(false)
    expect(await readFile(path, 'utf8')).toBe('{ this is not json')
  })
})
