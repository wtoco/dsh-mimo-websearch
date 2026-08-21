import z from '@deepseek-ai/schemastery'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import { installSettingsSection, settingsNamespace } from '@deepseek-ai/dsh-settings'
import { launchEnvironmentOf } from '@deepseek-ai/dsh-launch-environment'
import { WebError } from '@deepseek-ai/dsh-web'

export const name = 'web-search-mimo'
export const inject = ['web']

export const MIMO_PROVIDER_ID = 'mimo'
export const DEFAULT_API_KEY_ENV = 'MIMO_API_KEY'
export const DEFAULT_BASE_URL = 'https://api.xiaomimimo.com/v1'
export const DEFAULT_MODEL = 'mimo-v2.5'
export const WEB_SEARCH_MIMO_SETTINGS_NAMESPACE = settingsNamespace('web-search-mimo')

export const Config = z.object({
  apiKey: z.string().role('secret'),
  apiKeyEnv: z.string().role('credential-ref').default(DEFAULT_API_KEY_ENV),
  baseURL: z.string().default(DEFAULT_BASE_URL),
  model: z.string().default(DEFAULT_MODEL),
  maxKeyword: z.number().step(1).min(1).max(50).default(3),
  limit: z.number().step(1).min(1).max(50).default(8),
})

function trimStr(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeBaseURL(value) {
  let url = trimStr(value) || DEFAULT_BASE_URL
  url = url.replace(/\/+$/u, '')
  if (url.endsWith('/chat/completions')) url = url.slice(0, -'/chat/completions'.length)
  if (url.endsWith('/anthropic')) url = url.slice(0, -'/anthropic'.length) + '/v1'
  if (!url.endsWith('/v1')) url += '/v1'
  return url
}

function mapMimoResponse(response) {
  const choice = response?.choices?.[0]
  const message = choice?.message ?? {}
  const content = trimStr(message.content)
  const annotations = Array.isArray(message.annotations) ? message.annotations : []
  const seen = new Set()
  const sources = []
  for (const item of annotations) {
    if (!item || item.type !== 'url_citation') continue
    const url = trimStr(item.url)
    if (!url || seen.has(url)) continue
    seen.add(url)
    const source = { url }
    const title = trimStr(item.title)
    const snippet = trimStr(item.summary)
    const publishedAt = trimStr(item.publish_time)
    if (title) source.title = title
    if (snippet) source.snippet = snippet
    if (publishedAt) source.publishedAt = publishedAt
    sources.push(source)
  }
  if (sources.length === 0 && !content) {
    const err = trimStr(message.error_message)
    throw new WebError(err || 'MiMo returned no web search citations; activate the Web Search plugin at https://platform.xiaomimimo.com/#/console/plugin', 'WEB_PROVIDER_ERROR')
  }
  return {
    ...content ? { content } : {},
    sources,
    truncated: false,
  }
}

class MimoSearchProvider {
  constructor(resolveOptions) {
    this.resolveOptions = resolveOptions
    this.id = MIMO_PROVIDER_ID
  }

  available() {
    const options = this.resolveOptions()
    return ((options.apiKey?.length ?? 0) > 0 || options.resolveApiKey !== undefined)
      && URL.canParse(options.baseURL)
  }

  async search(request, signal) {
    const options = this.resolveOptions()
    const apiKey = await this.apiKey(options, signal)
    const endpoint = `${options.baseURL}/chat/completions`
    const body = {
      model: options.model,
      messages: [{ role: 'user', content: `Perform a web search for the query: ${request.query}` }],
      stream: false,
      thinking: { type: 'disabled' },
      tools: [{
        type: 'web_search',
        force_search: true,
        max_keyword: options.maxKeyword,
        limit: options.limit,
      }],
      tool_choice: 'auto',
      max_completion_tokens: 2048,
    }
    let response
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          'api-key': apiKey,
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        ...signal !== undefined ? { signal } : {},
      })
    } catch (error) {
      if (signal?.aborted === true || error?.name === 'AbortError') {
        throw new WebError('MiMo search aborted', 'WEB_ABORTED', { cause: error })
      }
      throw new WebError(`MiMo search request failed: ${String(error)}`, 'WEB_PROVIDER_ERROR', { cause: error })
    }
    if (!response.ok) {
      let message = `MiMo API error (HTTP ${response.status})`
      try {
        const parsed = await response.json()
        const detail = typeof parsed.error === 'string' ? parsed.error : parsed.error?.message ?? parsed.message
        if (detail) message = `${message}: ${detail}`
      } catch {
        // keep status message
      }
      throw new WebError(message, response.status === 401 ? 'WEB_PROVIDER_CREDENTIAL_MISSING' : 'WEB_PROVIDER_ERROR')
    }
    try {
      return mapMimoResponse(await response.json())
    } catch (error) {
      if (error instanceof WebError) throw error
      throw new WebError(`MiMo returned an unprocessable response body: ${String(error)}`, 'WEB_PROVIDER_ERROR', { cause: error })
    }
  }

  async apiKey(options, signal) {
    if (options.apiKey) return options.apiKey
    let resolved
    try {
      resolved = await options.resolveApiKey?.()
    } catch (error) {
      if (signal?.aborted === true) throw new WebError('MiMo search aborted', 'WEB_ABORTED', { cause: error })
      throw new WebError(`MiMo search credential resolution failed: ${String(error)}`, 'WEB_PROVIDER_ERROR', { cause: error })
    }
    if (resolved) return resolved
    throw new WebError(`MiMo search has no API key for "${options.apiKeyEnv}"; store it in Settings → Plugins → MiMo web search, or set MIMO_API_KEY / XIAOMI_API_KEY`, 'WEB_PROVIDER_CREDENTIAL_MISSING')
  }
}

function resolveOptions(ctx, config) {
  const apiKeyEnv = credentialRef(config.apiKeyEnv ?? DEFAULT_API_KEY_ENV)
  const extraRefs = [credentialRef('XIAOMI_API_KEY')]
  const literalApiKey = config.apiKey?.length ? config.apiKey : undefined
  return {
    ...literalApiKey ? { apiKey: literalApiKey } : {},
    resolveApiKey: async () => {
      const credentials = ctx.get('credentials')
      if (credentials !== undefined) {
        const primary = (await credentials.resolve(apiKeyEnv))?.value
        if (primary) return primary
        for (const ref of extraRefs) {
          const hit = (await credentials.resolve(ref))?.value
          if (hit) return hit
        }
      }
      const ambient = launchEnvironmentOf(ctx).get(apiKeyEnv)
      if (ambient?.value) return ambient.value
      const xiaomi = launchEnvironmentOf(ctx).get('XIAOMI_API_KEY')
      return xiaomi?.value || undefined
    },
    apiKeyEnv,
    baseURL: normalizeBaseURL(config.baseURL ?? launchEnvironmentOf(ctx).get('MIMO_BASE_URL')?.value ?? DEFAULT_BASE_URL),
    model: config.model ?? DEFAULT_MODEL,
    maxKeyword: config.maxKeyword ?? 3,
    limit: config.limit ?? 8,
  }
}

export function apply(ctx, config) {
  let current = () => config
  installSettingsSection(ctx, WEB_SEARCH_MIMO_SETTINGS_NAMESPACE, Config, config, {
    setSource: (source) => {
      current = source
    },
    onChange: () => {},
  })
  ctx.web.registerSearchProvider(new MimoSearchProvider(() => resolveOptions(ctx, current())))
}
