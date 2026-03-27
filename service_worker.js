const STORAGE_KEY = "requestModifierRules";
const DEFAULT_RULES = [];
const RULE_ID_BASE = 10000;

chrome.runtime.onInstalled.addListener(async () => {
  await ensureDefaults();
  await rebuildDynamicRules();
});

chrome.runtime.onStartup.addListener(async () => {
  await rebuildDynamicRules();
});

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "sync" || !changes[STORAGE_KEY]) {
    return;
  }
  await rebuildDynamicRules();
});

async function ensureDefaults() {
  const current = await chrome.storage.sync.get(STORAGE_KEY);
  if (!Array.isArray(current[STORAGE_KEY])) {
    await chrome.storage.sync.set({ [STORAGE_KEY]: DEFAULT_RULES });
  }
}

function parseQueryParamNames(nameField) {
  return String(nameField || "")
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name.length > 0);
}

function normalizeUrlFilter(rule) {
  const urlFilter = rule.urlFilter?.trim();
  return urlFilter || null;
}

function isSupportedRule(rule) {
  return (
    rule &&
    rule.enabled !== false &&
    ["header", "query"].includes(rule.type) &&
    ["set", "remove"].includes(rule.operation) &&
    typeof rule.name === "string" &&
    rule.name.trim().length > 0 &&
    typeof rule.urlFilter === "string" &&
    rule.urlFilter.trim().length > 0
  );
}

function expandAtomicRules(rules) {
  const atomic = [];

  rules.forEach((rule, idx) => {
    if (!isSupportedRule(rule)) {
      return;
    }

    const urlFilter = normalizeUrlFilter(rule);
    if (!urlFilter) {
      return;
    }

    const priority = Number(rule.priority) || 1;

    if (rule.type === "query" && rule.operation === "remove") {
      const params = parseQueryParamNames(rule.name);
      params.forEach((param) => {
        atomic.push({
          type: "query",
          operation: "remove",
          name: param,
          urlFilter,
          priority,
          sourceIndex: idx
        });
      });
      return;
    }

    atomic.push({
      type: rule.type,
      operation: rule.operation,
      name: rule.name.trim(),
      value: rule.value ?? "",
      urlFilter,
      priority,
      sourceIndex: idx
    });
  });

  return atomic;
}

function resolveConflicts(atomicRules) {
  const byTarget = new Map();

  atomicRules.forEach((rule) => {
    const key = `${rule.type}|${rule.urlFilter}|${rule.name.toLowerCase()}`;
    const current = byTarget.get(key);

    if (!current) {
      byTarget.set(key, rule);
      return;
    }

    if (rule.priority > current.priority) {
      byTarget.set(key, rule);
      return;
    }

    if (rule.priority === current.priority && rule.sourceIndex > current.sourceIndex) {
      byTarget.set(key, rule);
    }
  });

  return [...byTarget.values()];
}

function buildCondition(urlFilter) {
  return {
    urlFilter,
    resourceTypes: [
      "main_frame",
      "sub_frame",
      "stylesheet",
      "script",
      "image",
      "font",
      "object",
      "xmlhttprequest",
      "ping",
      "csp_report",
      "media",
      "websocket",
      "other"
    ]
  };
}

function toDynamicRules(resolvedRules) {
  const rules = [];
  let nextId = RULE_ID_BASE;

  const groupedQueryRemovals = new Map();

  resolvedRules.forEach((rule) => {
    if (rule.type === "query" && rule.operation === "remove") {
      const key = `${rule.urlFilter}|${rule.priority}`;
      if (!groupedQueryRemovals.has(key)) {
        groupedQueryRemovals.set(key, {
          urlFilter: rule.urlFilter,
          priority: rule.priority,
          names: new Set()
        });
      }
      groupedQueryRemovals.get(key).names.add(rule.name);
      return;
    }

    if (rule.type === "query" && rule.operation === "set") {
      rules.push({
        id: nextId++,
        priority: rule.priority,
        condition: buildCondition(rule.urlFilter),
        action: {
          type: "redirect",
          redirect: {
            transform: {
              queryTransform: {
                addOrReplaceParams: [
                  {
                    key: rule.name,
                    value: rule.value
                  }
                ]
              }
            }
          }
        }
      });
      return;
    }

    if (rule.type === "header") {
      rules.push({
        id: nextId++,
        priority: rule.priority,
        condition: buildCondition(rule.urlFilter),
        action: {
          type: "modifyHeaders",
          requestHeaders: [
            {
              header: rule.name,
              operation: rule.operation === "remove" ? "remove" : "set",
              ...(rule.operation === "set" ? { value: rule.value } : {})
            }
          ]
        }
      });
    }
  });

  groupedQueryRemovals.forEach((group) => {
    rules.push({
      id: nextId++,
      priority: group.priority,
      condition: buildCondition(group.urlFilter),
      action: {
        type: "redirect",
        redirect: {
          transform: {
            queryTransform: {
              removeParams: [...group.names]
            }
          }
        }
      }
    });
  });

  return rules;
}

async function rebuildDynamicRules() {
  const stored = await chrome.storage.sync.get(STORAGE_KEY);
  const rules = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];

  const atomicRules = expandAtomicRules(rules);
  const resolvedRules = resolveConflicts(atomicRules);
  const nextDynamicRules = toDynamicRules(resolvedRules);

  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing.map((r) => r.id);

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds,
    addRules: nextDynamicRules
  });
}
