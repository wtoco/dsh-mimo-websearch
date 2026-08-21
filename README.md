# dsh-mimo-websearch / dsh-web-search-mimo

DeepSeek Harness **profile 插件**：用 **Xiaomi MiMo** 替换默认的 DeepSeek `web_search`。重启后仍在，会出现在 **设置 → 插件**。

安装到当前 web profile：

```powershell
dsh plugin --profile web add "D:\dsh-wrokspace\dsh-mimo-websearch"
```

然后重启 `dsh web`。在 **设置 → 插件 → MiMo web search**（或侧栏 **MiMo Search**）填入 API key。

默认 `web_search` 会打 DeepSeek Anthropic Messages API（`deepseek-v4-flash` + `web_search_20250305`），需要 `DEEPSEEK_API_KEY`。本插件改为调用 MiMo 的 OpenAI Chat Completions，并带上官方 `web_search` 工具：

```http
POST {baseURL}/chat/completions
Authorization: Bearer <MIMO_API_KEY>
```

```json
{
  "model": "mimo-v2.5",
  "thinking": { "type": "disabled" },
  "tools": [{
    "type": "web_search",
    "force_search": true,
    "max_keyword": 3,
    "limit": 8
  }]
}
```

结果来自 `message.annotations[]` 里的 `url_citation`（url / title / summary / publish_time）。

## 能力

- 覆盖当前会话的 `web_search`（不再走 DeepSeek）
- `mimo_search_config`：存 / 清 API key、改 base URL 和模型（不会把 key 回显出来）
- 设置页 **MiMo Search** + Cordis Run 卡片里的配置面板
- 支持按量 `sk-...` 和 Token Plan `tp-...`

## 使用前

1. 在 [Xiaomi MiMo 控制台](https://platform.xiaomimimo.com/#/console/api-keys) 创建 API key
2. 打开 [Web Search 插件](https://platform.xiaomimimo.com/#/console/plugin)（官方要求，不开搜不到）
3. 选对 endpoint：

| Key | Base URL |
| --- | --- |
| `sk-...` 按量 | `https://api.xiaomimimo.com/v1` |
| `tp-...` Token Plan | `https://token-plan-cn.xiaomimimo.com/v1` |

模型：`mimo-v2.5`（默认）或 `mimo-v2.5-pro`。

## 在 DSH 里运行

这是 **动态 Cordis 插件**（进程内、随 DSH 重启消失），不是 npm 包。

1. 用 Cordis 模式开一个会话
2. 让 agent `cordis_define` 本仓库的 Host / Client 源，再 `cordis_run`
3. 在 Run 卡片或 **设置 → MiMo Search** 填 key

也可以设环境变量（启动 DSH 的那个 shell）：

```powershell
$env:MIMO_API_KEY = "sk-..."
# 或
$env:XIAOMI_API_KEY = "sk-..."
```

插件会按这个顺序解析 key：

1. 本次 Run 里面板 / `mimo_search_config` 刚存的值
2. credentials 里的 `MIMO_API_KEY`
3. credentials 里的 `XIAOMI_API_KEY`

如果启动环境已经带了只读的 `MIMO_API_KEY`，credentials 写不进去；面板里的值仍会在**当前进程**优先使用。

## 源码

| 文件 | 用途 |
| --- | --- |
| `host.js` | Host：MiMo HTTP、工具注册、credentials |
| `client.js` | Client：设置页和 Run 卡片 UI |

两份文件都是 **plain JavaScript 函数体**（无 `import` / TypeScript / JSX）。`cordis_define` 的 `code.host` / `code.client` 应使用函数**内部**那段，或 `require('./host.js')()`。

Host 不能用全局 `fetch`（动态插件沙箱会拦）。请求走 `ctx.subprocess` 调 `curl`。

`web_search` 必须注册到 **agent.ctx**，否则会被 preset 里的 DeepSeek 工具盖住。Host 会对 `agents.list()` 里每个活 agent 安装，并监听 `agent/created`。

## 工具

### `web_search`

```json
{ "queries": ["今天上海天气"] }
```

1–4 条查询。返回摘要 + 来源 URL。

### `mimo_search_config`

```json
{
  "apiKey": "sk-...",
  "baseURL": "https://api.xiaomimimo.com/v1",
  "model": "mimo-v2.5"
}
```

`clearKey: true` 会忘掉当前插件里存的 key。返回值只有是否已配置，不含密钥本身。

## 限制

- 动态插件，DSH 重启后要再 `cordis_run`
- 需要本机 `curl`
- Xiaomi 控制台必须开通 Web Search 插件（按次计费，另算 token）
- 不会把 MiMo 密钥写进 git 或设置文件

## 参考

- [MiMo Web Search](https://mimo.mi.com/static/docs/quick-start/usage-guide/text-generation/tool-calling/web-search.md)
- [First API call](https://mimo.mi.com/static/docs/quick-start/summary/first-api-call.md)
- [OpenAI Chat Completions](https://mimo.mi.com/static/docs/api/chat/openai-api.md)
