import test from "node:test";
import assert from "node:assert/strict";

test("GitLab settings require host permission, replace app authorization and remove only that instance", async () => {
  const originalChrome = globalThis.chrome;
  const values = {};
  const permissions = new Set();
  let onMessage;
  const noopEvent = { addListener() {} };
  globalThis.chrome = {
    runtime: { id: "branchway-test", onInstalled: noopEvent, onMessage: { addListener(fn) { onMessage = fn; } }, async sendMessage() {} },
    sidePanel: { async setPanelBehavior() {} },
    storage: { local: {
      async get(keys) { return Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter((key) => key in values).map((key) => [key, values[key]])); },
      async set(items) { Object.assign(values, items); },
      async remove(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) delete values[key]; },
      async setAccessLevel() {},
    } },
    permissions: {
      async contains({ origins }) { return origins.every((origin) => permissions.has(origin)); },
      async remove({ origins }) { origins.forEach((origin) => permissions.delete(origin)); return true; },
      onRemoved: noopEvent,
    },
    tabs: { async query() { return [{ id: 12, url: "https://gitlab.company.test/group/subgroup/project/-/blob/main/readme.txt" }]; }, onActivated: noopEvent, onUpdated: noopEvent },
    windows: { onFocusChanged: noopEvent },
  };
  const request = (message) => new Promise((resolve) => {
    assert.equal(onMessage(message, { id: "branchway-test" }, resolve), true);
  });
  try {
    await import("../extension/background/service-worker.js");
    const save = (url, clientId) => request({ type: "GITLAB_INSTANCE_SAVE", url, clientId });
    assert.match((await save("https://gitlab.company.test", "company-app")).error, /权限/);
    assert.equal((await request({ type: "GITLAB_INSTANCE_LIST" })).instances.length, 0);
    permissions.add("https://gitlab.company.test/*");
    assert.equal((await save("https://gitlab.company.test", "company-app")).instances[0].host, "gitlab.company.test");
    await save("https://gitlab.company.test:8443", "other-app");
    const context = (await request({ type: "GET_ACTIVE_REPOSITORY_CONTEXT" })).context;
    assert.equal(context.repositoryPath, "group/subgroup/project");
    assert.equal(context.host, "gitlab.company.test");
    const key = "branchway.oauth.GitLab.gitlab.company.test";
    const otherKey = "branchway.oauth.GitLab.gitlab.company.test%3A8443";
    values[key] = { accessToken: "first-fixture-token" };
    values[`${key}.pending`] = { deviceCode: "first-device" };
    values[otherKey] = { accessToken: "other-fixture-token" };
    values["branchway.oauth.GitLab"] = { accessToken: "cloud-fixture-token" };
    await save("https://gitlab.company.test", "replacement-app");
    assert.equal(values[key], undefined);
    assert.equal(values[`${key}.pending`], undefined);
    assert.equal(values[otherKey].accessToken, "other-fixture-token");
    await request({ type: "GITLAB_INSTANCE_REMOVE", origin: "https://gitlab.company.test" });
    assert.equal(permissions.has("https://gitlab.company.test/*"), true);
    assert.equal((await request({ type: "GET_ACTIVE_REPOSITORY_CONTEXT" })).context.status, "unsupported");
    permissions.clear();
    const denied = await request({ type: "PLATFORM_FETCH", provider: "GitLab", host: "gitlab.company.test:8443", url: "https://gitlab.company.test:8443/api/v4/projects" });
    assert.match(denied.error, /访问权限/);
    await request({ type: "GITLAB_INSTANCE_REMOVE", origin: "https://gitlab.company.test:8443" });
    assert.equal(values[otherKey], undefined);
    assert.equal(values["branchway.oauth.GitLab"].accessToken, "cloud-fixture-token");
    assert.equal((await request({ type: "GITLAB_INSTANCE_LIST" })).instances.length, 0);
  } finally {
    globalThis.chrome = originalChrome;
  }
});
