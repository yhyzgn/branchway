import { parseRepositoryContext } from "../shared/repository-context.mjs";
import { createDeviceAuthorization } from "../shared/device-authorization.mjs";

const authorization = createDeviceAuthorization({ storage: {
  get: (keys) => chrome.storage.local.get(keys),
  set: (items) => chrome.storage.local.set(items),
  remove: (keys) => chrome.storage.local.remove(keys),
} });
void chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});

async function getActiveContext() {
  const updatedAt = Date.now();
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return { context: { ...parseRepositoryContext(tab?.pendingUrl || tab?.url), tabId: tab?.id }, updatedAt };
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

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (["AUTH_CONFIGURE", "AUTH_START", "AUTH_POLL", "AUTH_STATUS", "AUTH_CANCEL", "AUTH_SIGN_OUT", "PLATFORM_FETCH"].includes(message?.type)) {
    if (sender.id !== chrome.runtime.id) return;
    const provider = message.provider;
    const action = message.type === "AUTH_CONFIGURE" ? authorization.configure(provider, message.clientId)
      : message.type === "AUTH_START" ? authorization.start(provider)
      : message.type === "AUTH_POLL" ? authorization.poll(provider)
      : message.type === "AUTH_STATUS" ? authorization.status(provider)
      : message.type === "AUTH_CANCEL" ? authorization.cancel(provider)
      : message.type === "AUTH_SIGN_OUT" ? authorization.signOut(provider)
      : authorization.authorizedFetch(provider, message.url, message.init);
    action.then(sendResponse).catch((error) => sendResponse({ error: error.message }));
    return true;
  }
  if (message?.type !== "GET_ACTIVE_REPOSITORY_CONTEXT") return;

  getActiveContext()
    .then(sendResponse)
    .catch(() => sendResponse({ context: { status: "unsupported", reason: "unavailable" }, updatedAt: Date.now() }));
  return true;
});

chrome.tabs.onActivated.addListener(() => void publishActiveContext());
chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (tab.active && (changeInfo.url || changeInfo.status === "complete")) void publishActiveContext();
});
chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId !== chrome.windows.WINDOW_ID_NONE) void publishActiveContext();
});
