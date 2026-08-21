/**
 * DeepSeek Harness dynamic Cordis plugin — Host half.
 *
 * Use the function body (everything inside the exported function) as
 * `cordis_define` `code.host`, or `require('./host.js')()`.
 *
 * Never put API keys in this file.
 */
module.exports = function mimoWebSearchHost() {
const KEY_REFS = ['MIMO_API_KEY', 'XIAOMI_API_KEY']
const DEFAULT_BASE_URL = 'https://api.xiaomimimo.com/v1'
const DEFAULT_MODEL = 'mimo-v2.5'
const MAX_QUERIES = 4
const MAX_RESULTS = 8

const state = {
  sessionKey: '',
  baseURL: DEFAULT_BASE_URL,
  model: DEFAULT_MODEL,
}

function trimStr(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function sourceLabel(url, title) {
  if (title) return title
  const match = String(url).match(/^https?:\/\/([^/]+)/i)
  return match ? match[1] : url
}

function projectSource(source) {
  const item = { url: source.url }
  if (source.title) item.title = source.title
  if (source.snippet) item.snippet = source.snippet
  if (source.publishedAt) item.publishedAt = source.publishedAt
  return item
}

function formatSearchOutput(result) {
  const parts = []
  if (result.content) parts.push(result.content)
  if (result.sources.length > 0) {
    const lines = result.sources.map((source) => {
      const label = sourceLabel(source.url, source.title)
      const meta = []
      if (source.snippet) meta.push(source.snippet)
      if (source.publishedAt) meta.push('(' + source.publishedAt + ')')
      return '- [' + label + '](' + source.url + ')' + (meta.length ? ' — ' + meta.join(' ') : '')
    })
    parts.push('Sources:\n' + lines.join('\n'))
  } else if (!result.content) {
    parts.push('No results found.')
  }
  if (result.truncated) {
    parts.push('(Showing the first ' + result.sources.length + ' sources. Refine the query for more.)')
  }
  parts.push('Cite the relevant URLs above as markdown links in your answer.')
  return parts.join('\n\n')
}

function searchMetaFromValue(value) {
  const meta = {
    sources: value.sources.map(projectSource),
    truncated: value.truncated,
  }
  if (value.content) meta.answer = value.content
  return meta
}

function presentSearchCall(args) {
  const queries = Array.isArray(args.queries) ? args.queries : []
  const title = queries.join(', ')
  return {
    card: 'generic',
    title: title,
    kind: 'search',
    rawInput: title,
  }
}

function isWebSource(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  return typeof value.url === 'string'
}

function presentSearchResult(args, result) {
  if (result.isError) return undefined
  const meta = result.meta
  if (typeof meta !== 'object' || meta === null || Array.isArray(meta)) return undefined
  if (!Array.isArray(meta.sources) || !meta.sources.every(isWebSource)) return undefined
  if (typeof meta.truncated !== 'boolean') return undefined
  const queries = Array.isArray(args.queries) ? args.queries : []
  const view = {
    card: 'web',
    kind: 'search',
    title: queries.join(', '),
    sources: meta.sources,
    truncated: meta.truncated,
  }
  if (typeof meta.answer === 'string') view.answer = meta.answer
  return view
}

function parseQueries(args) {
  const queries = Array.isArray(args.queries) ? args.queries : []
  if (queries.length === 0) throw new Error('queries must contain at least one query')
  if (queries.length > MAX_QUERIES) throw new Error('queries must contain at most ' + MAX_QUERIES + ' queries')
  const cleaned = []
  const seen = {}
  for (const item of queries) {
    const query = trimStr(item)
    if (!query) throw new Error('each query must be a non-empty string')
    if (seen[query]) continue
    seen[query] = true
    cleaned.push(query)
  }
  return cleaned
}

function collectedText(reader) {
  if (!reader) return ''
  return reader.readFrom(0).text || ''
}

function normalizeBaseURL(value) {
  let url = trimStr(value) || DEFAULT_BASE_URL
  url = url.replace(/\/+$/u, '')
  if (url.endsWith('/chat/completions')) url = url.slice(0, -'/chat/completions'.length)
  if (url.endsWith('/anthropic')) url = url.slice(0, -'/anthropic'.length) + '/v1'
  if (!url.endsWith('/v1')) url += '/v1'
  return url
}

function jsonText(value) {
  return JSON.stringify(value, null, 2)
}

async function resolveApiKey(ctx) {
  if (state.sessionKey) return state.sessionKey
  const credentials = ctx.get('credentials')
  if (credentials !== undefined) {
    for (const name of KEY_REFS) {
      const hit = await credentials.resolve(name)
      if (hit && trimStr(hit.value)) return hit.value
    }
  }
  return ''
}

async function describeKey(ctx) {
  const credentials = ctx.get('credentials')
  if (state.sessionKey) {
    return { configured: true, source: 'plugin', writable: true }
  }
  if (credentials === undefined) {
    return { configured: false, source: '', writable: false }
  }
  for (const name of KEY_REFS) {
    const info = await credentials.describe(name)
    if (info && info.configured) {
      return {
        configured: true,
        source: typeof info.source === 'string' ? info.source : name,
        writable: info.writable !== false,
      }
    }
  }
  const first = await credentials.describe(KEY_REFS[0])
  return {
    configured: false,
    source: '',
    writable: !first || first.writable !== false,
  }
}

async function persistKey(ctx, apiKey) {
  const credentials = ctx.get('credentials')
  if (credentials === undefined) return 'memory'
  try {
    await credentials.set(KEY_REFS[0], apiKey)
    return 'saved'
  } catch (error) {
    return 'memory:' + String(error && error.message ? error.message : error)
  }
}

async function clearPersistedKey(ctx) {
  const credentials = ctx.get('credentials')
  if (credentials === undefined) return
  try {
    await credentials.unset(KEY_REFS[0])
  } catch (_error) {}
}

async function postJson(ctx, endpoint, apiKey, body, signal) {
  const subprocess = ctx.get('subprocess')
  if (subprocess === undefined) {
    throw new Error('MiMo search needs the subprocess service to call the MIMO API (fetch is unavailable in this sandbox).')
  }
  const policy = ctx.get('sandboxPolicy')
  const cwd = policy && typeof policy.workspaceRoot === 'string' && policy.workspaceRoot
    ? policy.workspaceRoot
    : 'C:\\Windows\\Temp'
  const curl = await subprocess.resolveExecutable('curl', undefined, signal)
  const handle = subprocess.spawn({
    argv: [
      curl,
      '-sS',
      '-X', 'POST',
      '--url', endpoint,
      '-H', 'Content-Type: application/json',
      '-H', 'Accept: application/json',
      '-H', 'api-key: ' + apiKey,
      '-H', 'Authorization: Bearer ' + apiKey,
      '--data-binary', '@-',
      '-w', '\n__HTTP__%{http_code}',
    ],
    cwd: cwd,
    stdio: {
      stdin: { data: JSON.stringify(body) },
      stdout: { maxBytes: 2000000 },
      stderr: { maxBytes: 65536 },
    },
    graceMs: 5000,
    signal: signal,
    env: { MIMO_API_KEY: apiKey },
  })
  const outcome = await handle.done
  const stdout = collectedText(handle.collected.stdout)
  const stderr = collectedText(handle.collected.stderr)
  const marker = '\n__HTTP__'
  const at = stdout.lastIndexOf(marker)
  const raw = at >= 0 ? stdout.slice(0, at) : stdout
  const statusText = at >= 0 ? stdout.slice(at + marker.length).trim() : ''
  const status = parseInt(statusText, 10)
  if (outcome.exitCode !== 0 && !(status >= 100)) {
    throw new Error('MiMo search request failed: ' + (stderr || ('curl exit ' + String(outcome.exitCode))))
  }
  let parsed
  try {
    parsed = raw ? JSON.parse(raw) : {}
  } catch (error) {
    throw new Error('MiMo returned a non-JSON body (HTTP ' + (statusText || 'unknown') + '): ' + raw.slice(0, 400))
  }
  if (!(status >= 200 && status < 300)) {
    const detail = parsed.error && parsed.error.message
      ? parsed.error.message
      : (parsed.message || raw.slice(0, 400))
    throw new Error('MiMo API error (HTTP ' + status + '): ' + detail)
  }
  return parsed
}

function mapMimoResponse(response) {
  const choice = response && response.choices && response.choices[0]
  const message = choice && choice.message ? choice.message : {}
  const content = trimStr(message.content)
  const annotations = Array.isArray(message.annotations) ? message.annotations : []
  const seen = {}
  const sources = []
  for (const item of annotations) {
    if (!item || item.type !== 'url_citation') continue
    const url = trimStr(item.url)
    if (!url || seen[url]) continue
    seen[url] = true
    const source = { url: url }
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
    throw new Error(err || 'MiMo returned no web search citations; activate the Web Search plugin at https://platform.xiaomimimo.com/#/console/plugin and retry.')
  }
  const result = {
    sources: sources.slice(0, MAX_RESULTS),
    truncated: sources.length > MAX_RESULTS,
  }
  if (content) result.content = content
  return result
}

async function mimoSearch(ctx, query, signal) {
  const apiKey = await resolveApiKey(ctx)
  if (!apiKey) {
    throw new Error('MiMo search has no API key. Open Settings → MiMo Search, or tell me the key and I will store it. You can also set MIMO_API_KEY / XIAOMI_API_KEY. Activate the Xiaomi Web Search plugin at https://platform.xiaomimimo.com/#/console/plugin before searching.')
  }
  const baseURL = normalizeBaseURL(state.baseURL)
  const model = trimStr(state.model) || DEFAULT_MODEL
  const body = {
    model: model,
    messages: [{ role: 'user', content: 'Perform a web search for the query: ' + query }],
    stream: false,
    thinking: { type: 'disabled' },
    tools: [{ type: 'web_search', force_search: true, max_keyword: 3, limit: MAX_RESULTS }],
    tool_choice: 'auto',
    max_completion_tokens: 2048,
  }
  const response = await postJson(ctx, baseURL + '/chat/completions', apiKey, body, signal)
  return mapMimoResponse(response)
}

async function runQueries(ctx, queries, signal) {
  if (queries.length === 1) return mimoSearch(ctx, queries[0], signal)
  const results = []
  for (const query of queries) results.push(await mimoSearch(ctx, query, signal))
  const seen = {}
  const sources = []
  let ranks = 0
  for (const result of results) ranks = Math.max(ranks, result.sources.length)
  let dropped = false
  outer: for (let rank = 0; rank < ranks; rank += 1) {
    for (const result of results) {
      const source = result.sources[rank]
      if (!source || seen[source.url]) continue
      seen[source.url] = true
      if (sources.length === MAX_RESULTS) {
        dropped = true
        break outer
      }
      sources.push(source)
    }
  }
  const contents = []
  for (let i = 0; i < results.length; i += 1) {
    if (results[i].content) contents.push('### ' + queries[i] + '\n\n' + results[i].content)
  }
  const merged = {
    sources: sources,
    truncated: dropped || results.some((result) => result.truncated),
  }
  if (contents.length) merged.content = contents.join('\n\n')
  return merged
}

function publicStatus(info) {
  return {
    configured: info.configured === true,
    source: info.source || '',
    writable: info.writable !== false,
    baseURL: normalizeBaseURL(state.baseURL),
    model: trimStr(state.model) || DEFAULT_MODEL,
    keyEnv: KEY_REFS[0],
    hint: 'Pay-as-you-go keys (sk-...) use https://api.xiaomimimo.com/v1. Token Plan keys (tp-...) use https://token-plan-cn.xiaomimimo.com/v1. Activate Web Search in the Xiaomi console before searching.',
  }
}

const configOutput = {
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      configured: { type: 'boolean', required: true },
      source: { type: 'string' },
      writable: { type: 'boolean' },
      baseURL: { type: 'string' },
      model: { type: 'string' },
      keyEnv: { type: 'string' },
      hint: { type: 'string' },
      persist: { type: 'string' },
    },
  },
  render: function (_args, value) {
    return [{ type: 'text', text: jsonText(value) }]
  },
}

function installOnAgent(pluginCtx, agent, webSearchTool, configTool) {
  const scoped = agent && agent.ctx
  if (scoped === undefined) return false
  pluginCtx.effect(function () {
    return harness.registerTool(scoped, webSearchTool)
  })
  pluginCtx.effect(function () {
    return harness.registerTool(scoped, configTool)
  })
  const prompt = scoped.systemPrompt
  if (prompt && typeof prompt.section === 'function') {
    pluginCtx.effect(function () {
      return prompt.section({
        name: 'tool:web_search',
        order: 110,
        text: 'web_search is backed by Xiaomi MiMo (not DeepSeek). Provide 1–' + MAX_QUERIES + ' queries. If it reports a missing API key, ask the user for a MIMO_API_KEY. Cite returned URLs as markdown links.',
      })
    })
  }
  return true
}

return {
  apply(ctx) {
    harness.handle('status', async function () {
      return publicStatus(await describeKey(ctx))
    })
    harness.handle('save', async function (args) {
      const apiKey = trimStr(args && args.apiKey)
      const baseURL = trimStr(args && args.baseURL)
      const model = trimStr(args && args.model)
      if (baseURL) state.baseURL = normalizeBaseURL(baseURL)
      if (model) state.model = model
      let persist = 'unchanged'
      if (apiKey) {
        state.sessionKey = apiKey
        persist = await persistKey(ctx, apiKey)
      }
      const status = publicStatus(await describeKey(ctx))
      status.persist = persist
      return status
    })
    harness.handle('clear', async function () {
      state.sessionKey = ''
      await clearPersistedKey(ctx)
      return publicStatus(await describeKey(ctx))
    })

    const webSearchTool = harness.defineTool({
      name: 'web_search',
      description: 'Search the web for current information via Xiaomi MiMo. Provide 1–' + MAX_QUERIES + ' queries in the required queries array. Returns an optional summary answer and a list of source URLs.',
      parameters: {
        queries: {
          type: 'array',
          required: true,
          items: { type: 'string' },
          description: 'Required search queries; accepts 1–' + MAX_QUERIES + ' items and merges their results.',
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            content: { type: 'string' },
            sources: {
              type: 'array',
              required: true,
              items: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  url: { type: 'string', required: true },
                  title: { type: 'string' },
                  snippet: { type: 'string' },
                  publishedAt: { type: 'string' },
                },
              },
            },
            truncated: { type: 'boolean', required: true },
          },
        },
        render: function (_args, value) {
          return [{ type: 'text', text: formatSearchOutput(value) }]
        },
        presentationMeta: function (_args, value) {
          return searchMetaFromValue(value)
        },
      },
      timeoutMs: 60000,
      isConcurrencySafe: function () { return true },
      execute: async function (args, exec) {
        const result = await runQueries(ctx, parseQueries(args), exec && exec.signal)
        const output = {
          sources: result.sources.map(projectSource),
          truncated: result.truncated === true,
        }
        if (result.content) output.content = result.content
        return output
      },
      presentCall: presentSearchCall,
      presentResult: presentSearchResult,
    })

    const configTool = harness.defineTool({
      name: 'mimo_search_config',
      description: 'Configure the MiMo web_search backend: store or clear the MIMO API key, and optionally set base URL / model. Never echo the key back.',
      parameters: {
        apiKey: { type: 'string', description: 'MiMo API key (sk-... or tp-...). Omit to keep the current key.' },
        baseURL: { type: 'string', description: 'MiMo OpenAI-compatible base URL. Default https://api.xiaomimimo.com/v1.' },
        model: { type: 'string', description: 'Search model. mimo-v2.5 or mimo-v2.5-pro.' },
        clearKey: { type: 'boolean', description: 'If true, forget the stored MiMo search key.' },
      },
      output: configOutput,
      execute: async function (args) {
        if (args && args.clearKey === true) {
          state.sessionKey = ''
          await clearPersistedKey(ctx)
        }
        const apiKey = trimStr(args && args.apiKey)
        const baseURL = trimStr(args && args.baseURL)
        const model = trimStr(args && args.model)
        if (baseURL) state.baseURL = normalizeBaseURL(baseURL)
        if (model) state.model = model
        let persist = 'unchanged'
        if (apiKey) {
          state.sessionKey = apiKey
          persist = await persistKey(ctx, apiKey)
        }
        const status = publicStatus(await describeKey(ctx))
        status.persist = persist
        return status
      },
    })

    const agents = ctx.get('agents')
    let installed = 0
    if (agents !== undefined) {
      const live = agents.list()
      for (let i = 0; i < live.length; i += 1) {
        if (installOnAgent(ctx, live[i], webSearchTool, configTool)) installed += 1
      }
      ctx.on('agent/created', function (payload) {
        const agent = payload && payload.agent
        installOnAgent(ctx, agent, webSearchTool, configTool)
      })
    }
    if (installed === 0) {
      harness.registerTool(ctx, webSearchTool)
      harness.registerTool(ctx, configTool)
    }
  },
}
}
