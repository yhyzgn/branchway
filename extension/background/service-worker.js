import { parseRepositoryContext } from "../shared/repository-context.mjs";
import { createDeviceAuthorization } from "../shared/device-authorization.mjs";
import { GITLAB_INSTANCES_KEY, normalizeGitLabApplicationId, normalizeGitLabInstance, permissionPatternForGitLab } from "../shared/gitlab-instances.mjs";

const storage = {
  get: (keys) => chrome.storage.local.get(keys),
  set: (items) => chrome.storage.local.set(items),
  remove: (keys) => chrome.storage.local.remove(keys),
};
const authorization = createDeviceAuthorization({ storage });
void chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});

async function listGitLabInstances() {
  const rows = (await storage.get(GITLAB_INSTANCES_KEY))[GITLAB_INSTANCES_KEY];
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    try {
      const instance = normalizeGitLabInstance(row?.origin);
      const clientId = normalizeGitLabApplicationId(row?.clientId);
      return [{ ...instance, clientId }];
    } catch {
      return [];
    }
  });
}

async function getActiveContext() {
  const updatedAt = Date.now();
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const instances = await listGitLabInstances();
  const allowed = await Promise.all(instances.map(async (instance) => await chrome.permissions.contains({ origins: [permissionPatternForGitLab(instance)] }) ? instance.host : null));
  const context = parseRepositoryContext(tab?.pendingUrl || tab?.url, { gitlabHosts: allowed.filter(Boolean) });
  return { context: { ...context, tabId: tab?.id }, updatedAt };
}

async function publishContext(context, updatedAt = Date.now()) {
  try {
    await chrome.runtime.sendMessage({ type: "ACTIVE_REPOSITORY_CONTEXT", context, updatedAt });
  } catch {
    // The panel may be closed; the next panel open requests the active context.
  }
}

async function publishActiveContext() {
  const result = await getActiveContext();
  await publishContext(result.context, result.updatedAt);
}

async function saveGitLabInstance(message) {
  const instance = normalizeGitLabInstance(message.url);
  const clientId = normalizeGitLabApplicationId(message.clientId);
  if (!await chrome.permissions.contains({ origins: [permissionPatternForGitLab(instance)] })) {
    throw new Error("还没有授予此 GitLab 主机访问权限，请重新添加并允许浏览器提示。");
  }
  const instances = await listGitLabInstances();
  const previous = instances.find((item) => item.origin === instance.origin);
  if (previous && previous.clientId !== clientId) await authorization.signOut("GitLab", instance.host);
  const next = [...instances.filter((item) => item.origin !== instance.origin), { ...instance, clientId }].sort((a, b) => a.host.localeCompare(b.host));
  await storage.set({ [GITLAB_INSTANCES_KEY]: next.map(({ origin, clientId: id }) => ({ origin, clientId: id })) });
  return { instances: next };
}

async function removeGitLabInstance(message) {
  const instance = normalizeGitLabInstance(message.origin);
  const instances = await listGitLabInstances();
  if (!instances.some((item) => item.origin === instance.origin)) throw new Error("找不到这个 GitLab 实例。");
  await authorization.signOut("GitLab", instance.host);
  const next = instances.filter((item) => item.origin !== instance.origin);
  await storage.set({ [GITLAB_INSTANCES_KEY]: next.map(({ origin, clientId }) => ({ origin, clientId })) });
  if (!next.some((item) => item.hostname === instance.hostname)) {
    await chrome.permissions.remove({ origins: [permissionPatternForGitLab(instance)] });
  }
  return { instances: next };
}

async function requireGitLabHostPermission(host) {
  const instance = normalizeGitLabInstance(`https://${host}`);
  const configured = (await listGitLabInstances()).some((item) => item.origin === instance.origin);
  if (!configured) throw new Error(`尚未添加 GitLab 实例 ${instance.host}；请先在“平台账户”中添加该实例。`);
  if (!await chrome.permissions.contains({ origins: [permissionPatternForGitLab(instance)] })) {
    throw new Error(`扩展没有 ${instance.host} 的访问权限；请在“平台账户”中重新添加该实例。`);
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return;
  if (message?.type === "GITLAB_INSTANCE_LIST") {
    void listGitLabInstances().then((instances) => sendResponse({ instances })).catch((error) => sendResponse({ error: error.message }));
    return true;
  }
  if (message?.type === "GITLAB_INSTANCE_SAVE" || message?.type === "GITLAB_INSTANCE_REMOVE") {
    const action = message.type === "GITLAB_INSTANCE_SAVE" ? saveGitLabInstance(message) : removeGitLabInstance(message);
    action.then(sendResponse).catch((error) => sendResponse({ error: error.message }));
    return true;
  }
  if (["AUTH_START", "AUTH_POLL", "AUTH_STATUS", "AUTH_CANCEL", "AUTH_SIGN_OUT", "PLATFORM_FETCH"].includes(message?.type)) {
    const { provider, host } = message;
    const action = (async () => {
      if (provider === "GitLab" && host && host !== "gitlab.com" && ["AUTH_START", "AUTH_POLL", "PLATFORM_FETCH"].includes(message.type)) {
        await requireGitLabHostPermission(host);
      }
      return message.type === "AUTH_START" ? authorization.start(provider, host)
        : message.type === "AUTH_POLL" ? authorization.poll(provider, host)
        : message.type === "AUTH_STATUS" ? authorization.status(provider, host)
        : message.type === "AUTH_CANCEL" ? authorization.cancel(provider, host)
        : message.type === "AUTH_SIGN_OUT" ? authorization.signOut(provider, host)
        : authorization.authorizedFetch(provider, message.url, message.init, host);
    })();
    action.then(sendResponse).catch((error) => sendResponse({ error: error.message }));
    return true;
  }
  if (message?.type !== "GET_ACTIVE_REPOSITORY_CONTEXT") return;

  getActiveContext()
    .then(sendResponse)
    .catch(() => sendResponse({ context: { status: "unsupported", reason: "unavailable" }, updatedAt: Date.now() }));
  return true;
});

chrome.permissions.onRemoved.addListener(() => void publishActiveContext());
chrome.tabs.onActivated.addListener(() => void publishActiveContext());
chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (tab.active && (changeInfo.url || changeInfo.status === "complete")) void publishActiveContext();
});
chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId !== chrome.windows.WINDOW_ID_NONE) void publishActiveContext();
});
