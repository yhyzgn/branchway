import assert from "node:assert/strict";
import test from "node:test";
import { createDeviceAuthorization } from "../extension/shared/device-authorization.mjs";
import { AUTH_VARIABLES } from "../extension/shared/platform-config.mjs";

function memoryStorage(initial = {}) {
  const values = { ...initial };
  return {
    values,
    async get(keys) {
      const names = Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(names.filter((key) => key in values).map((key) => [key, values[key]]));
    },
    async set(items) { Object.assign(values, items); },
    async remove(keys) { for (const key of (Array.isArray(keys) ? keys : [keys])) delete values[key]; },
  };
}

const config = { GitHub: { oauthClientId: "github-client", oauthScopes: [] }, GitLab: { oauthClientId: "gitlab-client", oauthScopes: ["read_api"] } };
const endpoints = {
  GitHub: { deviceCodeUrl: "https://github.test/device", tokenUrl: "https://github.test/token", verificationUrl: "https://github.test/device" },
  GitLab: { deviceCodeUrl: "https://gitlab.test/device", tokenUrl: "https://gitlab.test/token", verificationUrl: "https://gitlab.test/device" },
};

function jsonResponse(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });
}

test("publisher app configuration enables device login for both providers", () => {
  assert.ok(AUTH_VARIABLES.GitHub.oauthClientId);
  assert.ok(AUTH_VARIABLES.GitLab.oauthClientId);
  assert.deepEqual(AUTH_VARIABLES.GitLab.oauthScopes, ["read_api"]);
});

test("device authorization stores only extension-local token records and polls both providers", async () => {
  const storage = memoryStorage();
  const calls = [];
  const pollCount = new Map();
  let now = 1000;
  const auth = createDeviceAuthorization({ storage, config, endpoints, now: () => now, fetch: async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith("/device")) return jsonResponse({ device_code: "device-code", user_code: "ABCD-EFGH", verification_uri: url, expires_in: 900, interval: 1 });
    const provider = url.startsWith("https://github.test/") ? "GitHub" : "GitLab";
    const count = pollCount.get(provider) || 0;
    pollCount.set(provider, count + 1);
    return count === 0 ? jsonResponse({ error: "authorization_pending" }, 400) : jsonResponse({ access_token: "access-token", refresh_token: "refresh-token", expires_in: 3600 });
  } });

  for (const provider of ["GitHub", "GitLab"]) {
    const started = await auth.start(provider);
    assert.equal(started.userCode, "ABCD-EFGH");
    assert.equal((await auth.status(provider)).pending.userCode, "ABCD-EFGH");
    now += 5000;
    assert.deepEqual(await auth.poll(provider), { pending: true, interval: 5 });
    now += 5000;
    assert.deepEqual(await auth.poll(provider), { authorized: true });
    const status = await auth.status(provider);
    assert.equal(status.authorized, true);
    assert.equal(status.pending, null);
    assert.equal(storage.values[`branchway.oauth.${provider}`].accessToken, "access-token");
  }
  assert.equal(calls[0].options.credentials, "omit");
  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.body.get("client_id"), "github-client");
});

test("device polling honors slow_down backoff and clears expired codes", async () => {
  const storage = memoryStorage();
  let now = 500;
  let tokenCalls = 0;
  const auth = createDeviceAuthorization({ storage, config, endpoints, now: () => now, fetch: async (url) => {
    if (url.endsWith("/device")) return jsonResponse({ device_code: "temporary", user_code: "ZXCV-BNMA", verification_uri: url, expires_in: 60, interval: 5 });
    tokenCalls += 1;
    return jsonResponse(tokenCalls === 1 ? { error: "slow_down" } : { error: "authorization_pending" }, 400);
  } });
  const started = await auth.start("GitHub");
  now += started.interval * 1000;
  assert.deepEqual(await auth.poll("GitHub"), { pending: true, interval: 10 });
  now += 9000;
  assert.deepEqual(await auth.poll("GitHub"), { pending: true, interval: 1 });
  now += 1000;
  assert.deepEqual(await auth.poll("GitHub"), { pending: true, interval: 10 });
  assert.equal(tokenCalls, 2);

  await auth.start("GitLab");
  now += 901000;
  await assert.rejects(auth.poll("GitLab"), /过期/);
  assert.equal((await auth.status("GitLab")).pending, null);
});
test("authorized API proxy adds the token without exposing it to the panel", async () => {
  const storage = memoryStorage({ "branchway.oauth.GitHub": { accessToken: "x", refreshToken: "", expiresAt: 0 } });
  let request;
  const auth = createDeviceAuthorization({ storage, config, endpoints, fetch: async (url, options) => {
    request = { url, options };
    return url.endsWith("/raw") ? new Response(Uint8Array.of(0, 128, 255), { headers: { "content-type": "application/octet-stream", "set-cookie": "private=value" } }) : jsonResponse({ ok: true });
  } });
  const response = await auth.authorizedFetch("GitHub", "https://api.github.com/repos/acme/project");
  assert.equal(response.status, 200);
  assert.equal(JSON.parse(response.body).ok, true);
  assert.equal(request.options.headers.get("Authorization"), "Bearer x");
  assert.equal(request.options.credentials, "omit");
  assert.equal((await auth.status("GitHub")).accessToken, undefined);
  const raw = await auth.authorizedFetch("GitHub", "https://api.github.com/repos/acme/project/raw");
  assert.equal(raw.base64, true);
  assert.deepEqual(Uint8Array.from(atob(raw.body), (character) => character.charCodeAt(0)), Uint8Array.of(0, 128, 255));
  assert.equal(raw.headers.some(([name]) => name === "set-cookie"), false);
  await assert.rejects(auth.authorizedFetch("GitHub", "https://evil.test/steal"), /不允许/);
  await assert.rejects(auth.authorizedFetch("GitHub", "https://api.github.com/repos/acme/project", { method: "POST" }), /不允许/);
});

test("bundled app IDs control authorization and obsolete local overrides are removed", async () => {
  const storage = memoryStorage({
    "branchway.oauth.GitHub.clientId": "old-app",
    "branchway.oauth.GitHub": { accessToken: "x", refreshToken: "r", expiresAt: 0 },
    "branchway.oauth.GitHub.pending": { deviceCode: "old" },
  });
  const auth = createDeviceAuthorization({ storage, config, endpoints, fetch: async () => jsonResponse({}) });
  assert.deepEqual(await auth.status("GitHub"), { authorized: false, configured: true, expiresAt: 0, pending: null });
  assert.equal(storage.values["branchway.oauth.GitHub.clientId"], undefined);
  assert.equal(storage.values["branchway.oauth.GitHub"], undefined);
  assert.equal(storage.values["branchway.oauth.GitHub.pending"], undefined);
  assert.equal((await auth.status("GitLab")).configured, true);
});

test("migration preserves authorization when the old app ID matches the bundled ID", async () => {
  const storage = memoryStorage({
    "branchway.oauth.GitHub.clientId": "github-client",
    "branchway.oauth.GitHub": { accessToken: "existing-token", expiresAt: 0 },
  });
  const auth = createDeviceAuthorization({ storage, config, endpoints });
  assert.equal((await auth.status("GitHub")).authorized, true);
  assert.equal(storage.values["branchway.oauth.GitHub.clientId"], undefined);
  assert.equal(storage.values["branchway.oauth.GitHub"].accessToken, "existing-token");
});

test("API-first migration discards tokens from a different old app", async () => {
  const storage = memoryStorage({
    "branchway.oauth.GitHub.clientId": "old-app",
    "branchway.oauth.GitHub": { accessToken: "old-token", expiresAt: 0 },
  });
  const auth = createDeviceAuthorization({ storage, config, endpoints, fetch: async (url, options) => {
    assert.equal(options.headers.has("Authorization"), false);
    return jsonResponse({ ok: true });
  } });
  await auth.authorizedFetch("GitHub", "https://api.github.com/repos/acme/project");
  assert.equal(storage.values["branchway.oauth.GitHub"], undefined);
});

test("unconfigured app rejects login before issuing a network request", async () => {
  const auth = createDeviceAuthorization({ storage: memoryStorage(), config: { ...config, GitLab: { oauthClientId: "" } }, endpoints,
    fetch: async () => { assert.fail("An unconfigured app must not request authorization"); } });
  assert.equal((await auth.status("GitLab")).configured, false);
  await assert.rejects(auth.start("GitLab"), /尚未配置/);
});

test("bundled Client ID is used for refresh requests", async () => {
  const storage = memoryStorage({ "branchway.oauth.GitLab": { accessToken: "x", refreshToken: "r", expiresAt: Date.now() + 1000 } });
  let apiAuthorization;
  const auth = createDeviceAuthorization({ storage, config, endpoints, fetch: async (url, options) => {
    if (url.endsWith("/token")) {
      assert.equal(options.body.get("client_id"), "gitlab-client");
      return jsonResponse({ access_token: "y", refresh_token: "z", expires_in: 3600 });
    }
    apiAuthorization = options.headers.get("Authorization");
    return jsonResponse({ ok: true });
  } });
  assert.equal((await auth.status("GitLab")).authorized, true);
  await auth.authorizedFetch("GitLab", "https://gitlab.com/api/v4/projects/acme%2Frepo");
  assert.equal(apiAuthorization, "Bearer y");
  assert.equal(storage.values["branchway.oauth.GitLab"].refreshToken, "z");
});

test("self-managed GitLab uses the configured host app and isolated token key", async () => {
  const storage = memoryStorage({
    "branchway.gitlab.instances": [{ origin: "https://gitlab.company.test", clientId: "instance-client" }],
  });
  const calls = [];
  let now = 1000;
  const auth = createDeviceAuthorization({ storage, config, endpoints, now: () => now, fetch: async (url, options) => {
    calls.push({ url, options });
    if (url === "https://gitlab.company.test/oauth/authorize_device") {
      return jsonResponse({ device_code: "instance-device", user_code: "ABCD-1234", verification_uri: "https://gitlab.company.test/oauth/device", expires_in: 900, interval: 5 });
    }
    if (url === "https://gitlab.company.test/oauth/token") return jsonResponse({ access_token: "instance-token", expires_in: 3600 });
    return jsonResponse({ ok: true });
  } });
  const started = await auth.start("GitLab", "gitlab.company.test");
  assert.equal(started.verificationUrl, "https://gitlab.company.test/oauth/device");
  assert.equal(calls[0].options.body.get("client_id"), "instance-client");
  const status = await auth.status("GitLab", "gitlab.company.test");
  assert.equal(status.configured, true);
  now += 5000;
  await auth.poll("GitLab", "gitlab.company.test");
  assert.equal(storage.values["branchway.oauth.GitLab.gitlab.company.test"].accessToken, "instance-token");
  await assert.rejects(auth.status("GitLab", "other.company.test"), /尚未添加/);
  await assert.rejects(auth.authorizedFetch("GitLab", "https://gitlab.company.test/api/v4/projects/acme%2Frepo", {}, "other.company.test"), /不允许/);
  await assert.rejects(auth.authorizedFetch("GitLab", "https://gitlab.company.test/api/v4/projects/acme%2Frepo"), /不允许/);
  await auth.authorizedFetch("GitLab", "https://gitlab.company.test/api/v4/projects/acme%2Frepo", {}, "gitlab.company.test");
  assert.equal(calls.at(-1).options.headers.get("Authorization"), "Bearer instance-token");
  await auth.authorizedFetch("GitLab", "https://gitlab.com/api/v4/projects/acme%2Frepo");
  assert.equal(calls.at(-1).options.headers.has("Authorization"), false);
  await auth.signOut("GitLab", "gitlab.company.test");
  assert.equal((await auth.status("GitLab", "gitlab.company.test")).authorized, false);
});

test("self-managed GitLab rejects an unregistered host before network access", async () => {
  const auth = createDeviceAuthorization({ storage: memoryStorage(), config, endpoints, fetch: async () => assert.fail("unregistered host must not request") });
  await assert.rejects(auth.start("GitLab", "gitlab.company.test"), /尚未添加/);
});

test("removing authorization while a token response is in flight cannot restore it", async () => {
  for (const operation of ["start", "poll", "refresh"]) {
    const host = "gitlab.company.test";
    const key = `branchway.oauth.GitLab.${host}`;
    const storage = memoryStorage({
      "branchway.gitlab.instances": [{ origin: `https://${host}`, clientId: "instance-client" }],
      [key]: { accessToken: "old-fixture-token", refreshToken: "fixture-refresh", expiresAt: 2000 },
      [`${key}.pending`]: { deviceCode: "fixture-device", nextPollAt: 0, expiresAt: 90000 },
    });
    let release;
    let entered;
    const waiting = new Promise((resolve) => { entered = resolve; });
    const auth = createDeviceAuthorization({ storage, config, endpoints, now: () => 1000, fetch: async () => {
      entered();
      return new Promise((resolve) => { release = resolve; });
    } });
    const request = operation === "refresh" ? auth.authorizedFetch("GitLab", `https://${host}/api/v4/projects`, {}, host) : auth[operation]("GitLab", host);
    await waiting;
    await auth.signOut("GitLab", host);
    release(jsonResponse(operation === "start" ? { device_code: "late-device", user_code: "LATE", interval: 5, expires_in: 900 } : { access_token: "late-fixture-token", expires_in: 3600 }));
    await assert.rejects(request, /取消或变更/);
    assert.equal(storage.values[key], undefined);
    assert.equal(storage.values[`${key}.pending`], undefined);
  }
});

test("sign out removes token and unfinished device authorization", async () => {
  const storage = memoryStorage({
    "branchway.oauth.GitLab": { accessToken: "x" },
    "branchway.oauth.GitLab.pending": { deviceCode: "pending" },
  });
  const auth = createDeviceAuthorization({ storage, config, endpoints, fetch: async () => jsonResponse({}) });
  await auth.signOut("GitLab");
  assert.deepEqual(await storage.get(["branchway.oauth.GitLab", "branchway.oauth.GitLab.pending"]), {});
});
