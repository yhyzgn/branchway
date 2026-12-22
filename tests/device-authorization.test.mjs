import assert from "node:assert/strict";
import test from "node:test";
import { createDeviceAuthorization } from "../extension/shared/device-authorization.mjs";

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

test("Client ID is trimmed, validated and clearable in local settings", async () => {
  const storage = memoryStorage();
  const auth = createDeviceAuthorization({ storage, config, endpoints, fetch: async () => jsonResponse({}) });
  assert.equal((await auth.status("GitHub")).clientId, "github-client");
  assert.deepEqual(await auth.configure("GitHub", "  my-client_2  "), { clientId: "my-client_2" });
  assert.equal((await auth.status("GitHub")).clientId, "my-client_2");
  await assert.rejects(auth.configure("GitHub", "not a valid ID"), /格式无效/);
  assert.equal((await auth.status("GitHub")).clientId, "my-client_2");
  assert.deepEqual(await auth.configure("GitHub", "   "), { clientId: "" });
  assert.equal((await auth.status("GitHub")).clientId, "github-client");
  assert.deepEqual(storage.values, {});
});

test("Client ID changes discard prior credentials and API calls refresh expiring tokens", async () => {
  const storage = memoryStorage({ "branchway.oauth.GitLab": { accessToken: "x", refreshToken: "r", expiresAt: Date.now() + 1000 } });
  let apiAuthorization;
  const auth = createDeviceAuthorization({ storage, config, endpoints, fetch: async (url, options) => {
    if (url.endsWith("/token")) return jsonResponse({ access_token: "y", refresh_token: "z", expires_in: 3600 });
    apiAuthorization = options.headers.get("Authorization");
    return jsonResponse({ ok: true });
  } });
  await auth.configure("GitLab", "new-client");
  assert.equal((await auth.status("GitLab")).authorized, false);
  await storage.set({ "branchway.oauth.GitLab": { accessToken: "x", refreshToken: "r", expiresAt: Date.now() + 1000 } });
  await auth.authorizedFetch("GitLab", "https://gitlab.com/api/v4/projects/acme%2Frepo");
  assert.equal(apiAuthorization, "Bearer y");
  assert.equal(storage.values["branchway.oauth.GitLab"].refreshToken, "z");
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
