/**
 * DeepSeek Harness dynamic Cordis plugin — Client half.
 *
 * Use the function body (everything inside the exported function) as
 * `cordis_define` `code.client`, or `require('./client.js')()`.
 *
 * Plain JavaScript only: React.createElement, no JSX.
 */
module.exports = function mimoWebSearchClient() {
function Field(props) {
  return React.createElement(
    'label',
    { className: 'mimo-field' },
    React.createElement('span', { className: 'mimo-label' }, props.label),
    props.children,
    props.hint ? React.createElement('span', { className: 'mimo-hint' }, props.hint) : null,
  )
}

function Panel() {
  const statusState = React.useState(null)
  const status = statusState[0]
  const setStatus = statusState[1]
  const keyState = React.useState('')
  const apiKey = keyState[0]
  const setApiKey = keyState[1]
  const urlState = React.useState('')
  const baseURL = urlState[0]
  const setBaseURL = urlState[1]
  const modelState = React.useState('mimo-v2.5')
  const model = modelState[0]
  const setModel = modelState[1]
  const busyState = React.useState(false)
  const busy = busyState[0]
  const setBusy = busyState[1]
  const errorState = React.useState('')
  const error = errorState[0]
  const setError = errorState[1]

  const applyStatus = function (next) {
    setStatus(next)
    if (next && next.baseURL) setBaseURL(next.baseURL)
    if (next && next.model) setModel(next.model)
    setApiKey('')
  }

  React.useEffect(function () {
    let cancelled = false
    host.call('status').then(function (next) {
      if (!cancelled) applyStatus(next)
    }, function (err) {
      if (!cancelled) setError(String(err && err.message ? err.message : err))
    })
    return function () { cancelled = true }
  }, [])

  const run = function (method, args) {
    setBusy(true)
    setError('')
    host.call(method, args).then(function (next) {
      applyStatus(next)
      setBusy(false)
    }, function (err) {
      setError(String(err && err.message ? err.message : err))
      setBusy(false)
    })
  }

  const configured = status && status.configured
  return React.createElement(
    'div',
    { className: 'mimo-panel' },
    React.createElement('h2', { className: 'mimo-title' }, 'MiMo Web Search'),
    React.createElement('p', { className: 'mimo-lead' }, 'web_search now calls Xiaomi MiMo instead of DeepSeek. Paste a MIMO API key here. Enable the Web Search plugin in the Xiaomi console too.'),
    React.createElement('p', { className: configured ? 'mimo-badge ok' : 'mimo-badge' }, configured ? 'Key configured' + (status.source ? ' (' + status.source + ')' : '') : 'No key yet — search will fail until one is saved'),
    Field({ label: 'API key', hint: 'sk- for pay-as-you-go, tp- for Token Plan. Leave blank to keep the current key.', children: React.createElement('input', { className: 'mimo-input', type: 'password', autoComplete: 'off', spellCheck: false, value: apiKey, placeholder: configured ? '********' : 'sk- or tp-', onChange: function (event) { setApiKey(event.target.value) } }) }),
    Field({ label: 'Base URL', hint: 'Token Plan CN: https://token-plan-cn.xiaomimimo.com/v1', children: React.createElement('input', { className: 'mimo-input', value: baseURL, onChange: function (event) { setBaseURL(event.target.value) } }) }),
    Field({ label: 'Model', children: React.createElement('select', { className: 'mimo-input', value: model, onChange: function (event) { setModel(event.target.value) } }, React.createElement('option', { value: 'mimo-v2.5' }, 'mimo-v2.5'), React.createElement('option', { value: 'mimo-v2.5-pro' }, 'mimo-v2.5-pro')) }),
    error ? React.createElement('p', { className: 'mimo-error' }, error) : null,
    React.createElement('div', { className: 'mimo-actions' },
      React.createElement('button', { type: 'button', className: 'mimo-btn primary', disabled: busy, onClick: function () { run('save', { apiKey: apiKey, baseURL: baseURL, model: model }) } }, busy ? 'Saving...' : 'Save'),
      React.createElement('button', { type: 'button', className: 'mimo-btn', disabled: busy || !configured, onClick: function () { run('clear', null) } }, 'Clear key'),
      React.createElement('a', { className: 'mimo-link', href: 'https://platform.xiaomimimo.com/#/console/plugin', target: '_blank', rel: 'noreferrer' }, 'Open Xiaomi Web Search plugin'),
    ),
  )
}

return {
  apply(ctx) {
    styles.insert(['.mimo-panel{display:flex;flex-direction:column;gap:12px;max-width:560px;padding:4px 0 12px;color:var(--text-primary, inherit)}','.mimo-title{margin:0;font-size:16px;font-weight:600}','.mimo-lead,.mimo-hint,.mimo-error{margin:0;font-size:12px;line-height:1.5;opacity:.8}','.mimo-error{color:#c43c3c;opacity:1}','.mimo-badge{margin:0;font-size:12px;padding:6px 8px;border-radius:8px;background:rgba(127,127,127,.16)}','.mimo-badge.ok{background:rgba(46,160,67,.18)}','.mimo-field{display:flex;flex-direction:column;gap:6px}','.mimo-label{font-size:12px;font-weight:600}','.mimo-input{height:32px;border-radius:8px;border:1px solid rgba(127,127,127,.35);background:transparent;color:inherit;padding:0 10px}','.mimo-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}','.mimo-btn{height:32px;padding:0 12px;border-radius:8px;border:1px solid rgba(127,127,127,.35);background:transparent;color:inherit;cursor:pointer}','.mimo-btn.primary{background:rgba(46,160,67,.2);border-color:transparent}','.mimo-btn:disabled{opacity:.5;cursor:default}','.mimo-link{font-size:12px}'].join(''))
    const slots = ctx.get('slots')
    if (slots === undefined) return
    slots.inject('tool.view.cordis', function () {
      return slots.register({ name: 'tool.view.cordis', key: 'self' }, function () { return React.createElement(Panel) })
    })
    slots.inject('settings.section', function () {
      return slots.register({ name: 'settings.section', id: 'mimo-websearch', order: 16, label: 'MiMo Search' }, function () { return React.createElement(Panel) })
    })
  },
}
}
