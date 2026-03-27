const STORAGE_KEY = "requestModifierRules";

const form = document.getElementById("rule-form");
const rulesEl = document.getElementById("rules");
const statusEl = document.getElementById("status");
const emptyEl = document.getElementById("empty");
const operationEl = document.getElementById("operation");
const valueEl = document.getElementById("value");

function isQueryRemoveRule(rule) {
  return rule.type === "query" && rule.operation === "remove";
}

operationEl.addEventListener("change", () => {
  valueEl.disabled = operationEl.value === "remove";
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const rule = {
    type: document.getElementById("type").value,
    operation: operationEl.value,
    name: document.getElementById("name").value.trim(),
    value: document.getElementById("value").value,
    urlFilter: document.getElementById("urlFilter").value.trim(),
    priority: Number(document.getElementById("priority").value || 1),
    enabled: document.getElementById("enabled").checked
  };

  if (!rule.name) {
    setStatus("名前は必須です。", true);
    return;
  }

  if (!rule.urlFilter) {
    setStatus("URLフィルタは必須です。", true);
    return;
  }

  if (isQueryRemoveRule(rule)) {
    const params = rule.name.split(",").map((v) => v.trim()).filter(Boolean);
    if (!params.length) {
      setStatus("query削除時は削除対象のパラメータ名を指定してください。", true);
      return;
    }
    rule.name = params.join(",");
  }

  const current = await loadRules();
  current.push(rule);
  await chrome.storage.sync.set({ [STORAGE_KEY]: current });

  form.reset();
  document.getElementById("priority").value = "1";
  document.getElementById("enabled").checked = true;
  operationEl.value = "set";
  valueEl.disabled = false;

  await render();
  setStatus("ルールを保存しました。", false);
});

async function loadRules() {
  const data = await chrome.storage.sync.get(STORAGE_KEY);
  if (!Array.isArray(data[STORAGE_KEY])) {
    return [];
  }
  return data[STORAGE_KEY];
}

async function render() {
  const rules = await loadRules();
  rulesEl.textContent = "";

  if (!rules.length) {
    emptyEl.style.display = "block";
    return;
  }
  emptyEl.style.display = "none";

  rules.forEach((rule, idx) => {
    const item = document.createElement("li");
    item.className = "rule-item";

    const title = document.createElement("div");
    title.textContent = `${idx + 1}. [${rule.type}] ${rule.operation} ${rule.name}`;

    const meta = document.createElement("div");
    meta.className = "rule-meta";
    const valueInfo = rule.operation === "set" ? `value=${rule.value ?? ""}` : "value=(none)";
    const filterInfo = `urlFilter=${rule.urlFilter}`;
    meta.textContent = `${valueInfo} / ${filterInfo} / priority=${rule.priority || 1} / enabled=${rule.enabled !== false}`;

    const actions = document.createElement("div");
    actions.className = "rule-actions";

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.textContent = rule.enabled === false ? "有効化" : "無効化";
    toggleBtn.addEventListener("click", async () => {
      const updated = await loadRules();
      updated[idx].enabled = updated[idx].enabled === false;
      await chrome.storage.sync.set({ [STORAGE_KEY]: updated });
      await render();
      setStatus("ルール状態を更新しました。", false);
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.textContent = "削除";
    deleteBtn.addEventListener("click", async () => {
      const updated = await loadRules();
      updated.splice(idx, 1);
      await chrome.storage.sync.set({ [STORAGE_KEY]: updated });
      await render();
      setStatus("ルールを削除しました。", false);
    });

    actions.append(toggleBtn, deleteBtn);
    item.append(title, meta, actions);
    rulesEl.append(item);
  });
}

function setStatus(message, isError) {
  statusEl.textContent = message;
  statusEl.style.color = isError ? "#c00" : "inherit";
}

render();
