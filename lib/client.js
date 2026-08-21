window.__ModuleLoader__.load({id:"dsh-web-search-mimo",factory:(require)=>{
var module={exports:{}};
var React = require("react");
var NS = "web-search-mimo";
var KEY_REF = "MIMO_API_KEY";

function el(type, props) {
  var children = Array.prototype.slice.call(arguments, 2);
  return React.createElement.apply(React, [type, props].concat(children));
}

function MimoCard(props) {
  var scope = props.settingsScope;
  var api = props.api;
  var snap = scope && scope.getSnapshot ? scope.getSnapshot() : { value: {} };
  var value = snap.value || {};
  var keyState = React.useState("");
  var apiKey = keyState[0];
  var setApiKey = keyState[1];
  var urlState = React.useState(value.baseURL || "https://api.xiaomimimo.com/v1");
  var baseURL = urlState[0];
  var setBaseURL = urlState[1];
  var modelState = React.useState(value.model || "mimo-v2.5");
  var model = modelState[0];
  var setModel = modelState[1];
  var badgeState = React.useState({ configured: false, writable: true });
  var badge = badgeState[0];
  var setBadge = badgeState[1];
  var busyState = React.useState(false);
  var busy = busyState[0];
  var setBusy = busyState[1];
  var msgState = React.useState("");
  var msg = msgState[0];
  var setMsg = msgState[1];

  var refreshKey = React.useCallback(function () {
    var snapNow = scope && scope.getSnapshot ? scope.getSnapshot() : {};
    var user = snapNow.user && typeof snapNow.user === "object" ? snapNow.user : {};
    var settingsHasKey = Object.prototype.hasOwnProperty.call(user, "apiKey");
    if (!api || !api.credentials) {
      setBadge({ configured: settingsHasKey, writable: true });
      return;
    }
    api.credentials.describe({ refs: [KEY_REF] }).then(function (response) {
      var view = response && response.result && response.result.ok
        ? response.result.value.credentials[KEY_REF]
        : undefined;
      setBadge({
        configured: settingsHasKey || !!(view && view.configured),
        writable: true,
      });
    }, function () {
      setBadge({ configured: settingsHasKey, writable: true });
    });
  }, [api, scope]);

  React.useEffect(function () { refreshKey(); }, [refreshKey]);

  function save() {
    if (!scope || typeof scope.set !== "function") {
      setMsg("Settings scope is not available; this card cannot persist.");
      return;
    }
    setBusy(true);
    setMsg("");
    var jobs = [scope.set("baseURL", baseURL), scope.set("model", model)];
    if (apiKey) jobs.push(scope.set("apiKey", apiKey));
    Promise.all(jobs).then(function () {
      if (apiKey) setBadge({ configured: true, writable: true });
      setApiKey("");
      setBusy(false);
      setMsg(apiKey
        ? "已保存。输入框会清空是正常的：密钥不会留在页面上。"
        : "已保存。");
      refreshKey();
    }, function (error) {
      setBusy(false);
      setMsg("保存失败：" + String(error && error.message ? error.message : error));
    });
  }

  return el("div", { style: { display: "flex", flexDirection: "column", gap: "10px", padding: "12px 0", maxWidth: "560px" } },
    el("h3", { style: { margin: 0 } }, "MiMo web search"),
    el("p", { style: { margin: 0, opacity: 0.8, fontSize: "13px" } },
      "Replaces DeepSeek search. Enable the Xiaomi Web Search plugin, then save a MIMO_API_KEY."),
    el("p", { style: { margin: 0, fontSize: "12px" } },
      badge.configured ? "API key 已配置。保存后输入框会留空，这不代表没存上。" : "还没有可用的 API key。"),
    el("label", { style: { display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px" } },
      "API key",
      el("input", {
        type: "text",
        autoComplete: "off",
        spellCheck: false,
        tabIndex: 0,
        value: apiKey,
        placeholder: badge.configured ? "leave blank to keep the current key" : "sk- or tp-",
        readOnly: false,
        disabled: !!busy,
        onMouseDown: function (event) { event.stopPropagation(); },
        onClick: function (event) { event.stopPropagation(); event.currentTarget.focus(); },
        onChange: function (event) { setApiKey(event.target.value); },
        onInput: function (event) { setApiKey(event.target.value); },
        style: { height: "32px", padding: "0 10px", pointerEvents: "auto", position: "relative", zIndex: 2 },
      })),
    el("label", { style: { display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px" } },
      "Base URL",
      el("input", {
        value: baseURL,
        onChange: function (event) { setBaseURL(event.target.value); },
        style: { height: "32px", padding: "0 10px" },
      })),
    el("label", { style: { display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px" } },
      "Model",
      el("select", {
        value: model,
        onChange: function (event) { setModel(event.target.value); },
        style: { height: "32px" },
      },
        el("option", { value: "mimo-v2.5" }, "mimo-v2.5"),
        el("option", { value: "mimo-v2.5-pro" }, "mimo-v2.5-pro"))),
    msg ? el("p", { style: { margin: 0, fontSize: "12px" } }, msg) : null,
    el("button", {
      type: "button",
      disabled: busy,
      onClick: save,
      style: { height: "32px", width: "fit-content", padding: "0 12px" },
    }, busy ? "Saving..." : "Save"),
    el("a", { href: "https://platform.xiaomimimo.com/#/console/plugin", target: "_blank", rel: "noreferrer", style: { fontSize: "12px" } },
      "Open Xiaomi Web Search plugin"));
}

function apply(ctx) {
  var slots = ctx.slots || ctx.get("slots");
  if (!slots) return;
  var settingsScope = ctx.settingsScope || (ctx.get && ctx.get("settingsScope"));
  var connection = ctx.connection || (ctx.get && ctx.get("connection"));
  var api = connection && connection.api;
  var bound = settingsScope && settingsScope.bind ? settingsScope.bind({ namespace: NS }) : undefined;
  var render = function () {
    return React.createElement(MimoCard, { settingsScope: bound, api: api });
  };
  slots.inject("settings.plugin.item", function () {
    return slots.register({ name: "settings.plugin.item", key: NS }, render);
  });
  slots.inject("settings.section", function () {
    return slots.register({ name: "settings.section", id: "mimo-websearch", order: 16, label: "MiMo Search" }, render);
  });
}

module.exports = { name: "web-search-mimo-client", inject: ["slots", "settingsScope", "connection"], apply: apply };
return module.exports;
}});
