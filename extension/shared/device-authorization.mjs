import { AUTH_VARIABLES, OAUTH_CONFIG } from "./platform-config.mjs";
import { GITLAB_INSTANCES_KEY, normalizeGitLabApplicationId, normalizeGitLabInstance } from "./gitlab-instances.mjs";

const tokenKey = (provider, host) => provider === "GitLab" && host && host !== "gitlab.com"
  ? `branchway.oauth.GitLab.${encodeURIComponent(host)}`
  : `branchway.oauth.${provider}`;
const clientIdKey = (provider) => `${tokenKey(provider)}.clientId`;

async function oauthRequest(fetchImpl, url, body) {
  const response = await fetchImpl(url, {
    method: "POST",
    credentials: "omit",
    redirect: "error",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
  const data = await response.json();
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("平台返回了无法识别的授权结果。");
  if (!response.ok && !data.error) throw new Error(`OAuth 请求失败（HTTP ${response.status}）。`);
  return data;
}

export function createDeviceAuthorization({ storage, fetch: fetchImpl = fetch, config = AUTH_VARIABLES, endpoints = OAUTH_CONFIG, now = Date.now }) {
  const refreshes = new Map();
  const revisions = new Map();

  function checkRevision(key, revision) {
    if ((revisions.get(key) || 0) !== revision) throw new Error("授权已取消或变更，请重新登录。");
  }

  function providerSettings(provider) {
    if (!config[provider] || !endpoints[provider]) throw new Error("不支持此代码平台。");
    return { config: config[provider], endpoints: endpoints[provider] };
  }

  async function settingsFor(provider, host) {
    const base = providerSettings(provider);
    if (provider !== "GitLab" || !host || host === "gitlab.com") {
      const key = clientIdKey(provider);
      const saved = (await storage.get(key))[key];
      if (saved !== undefined) {
        if (saved !== base.config.oauthClientId) await storage.remove([tokenKey(provider), `${tokenKey(provider)}.pending`]);
        await storage.remove(key);
      }
      return { ...base, host: provider === "GitLab" ? "gitlab.com" : "github.com", storageKey: tokenKey(provider) };
    }

    const instance = normalizeGitLabInstance(`https://${host}`);
    const rows = (await storage.get(GITLAB_INSTANCES_KEY))[GITLAB_INSTANCES_KEY];
    const configured = Array.isArray(rows) ? rows.find((row) => row?.origin === instance.origin) : null;
    if (!configured) throw new Error(`尚未添加 GitLab 实例 ${instance.host}；请先在“平台账户”中添加该实例。`);
    const clientId = normalizeGitLabApplicationId(configured.clientId);
    const origin = instance.origin;
    return {
      config: { oauthClientId: clientId, oauthScopes: ["read_api"] },
      endpoints: {
        deviceCodeUrl: `${origin}/oauth/authorize_device`,
        tokenUrl: `${origin}/oauth/token`,
        verificationUrl: `${origin}/oauth/device`,
      },
      host: instance.host,
      storageKey: tokenKey(provider, instance.host),
    };
  }

  async function start(provider, host) {
    const { config: settings, endpoints: urls, storageKey } = await settingsFor(provider, host);
    const clientId = settings.oauthClientId;
    const revision = (revisions.get(storageKey) || 0) + 1;
    revisions.set(storageKey, revision);
    if (!clientId) throw new Error(`${provider} OAuth Client ID 尚未配置。`);
    const result = await oauthRequest(fetchImpl, urls.deviceCodeUrl, { client_id: clientId, scope: (settings.oauthScopes || []).join(" ") });
    checkRevision(storageKey, revision);
    if (result.error) throw new Error(result.error_description || result.error);
    if (typeof result.device_code !== "string" || !result.device_code || typeof result.user_code !== "string" || !result.user_code ||
        !Number.isFinite(Number(result.interval)) || Number(result.interval) < 0 || !Number.isFinite(Number(result.expires_in)) || Number(result.expires_in) <= 0) {
      throw new Error(`${provider} 未返回有效的设备授权信息。`);
    }
    const verificationUrl = new URL(result.verification_uri || urls.verificationUrl);
    if (verificationUrl.origin !== new URL(urls.verificationUrl).origin || verificationUrl.username || verificationUrl.password) throw new Error("平台返回了不受支持的授权地址。");
    const pending = {
      deviceCode: result.device_code,
      userCode: result.user_code,
      verificationUrl: verificationUrl.href,
      interval: Math.max(5, Number(result.interval)),
      nextPollAt: now() + Math.max(5, Number(result.interval)) * 1000,
      expiresAt: now() + Number(result.expires_in) * 1000,
    };
    await storage.set({ [`${storageKey}.pending`]: pending });
    return { userCode: pending.userCode, verificationUrl: pending.verificationUrl, interval: pending.interval, expiresAt: pending.expiresAt };
  }

  async function poll(provider, host) {
    const { config: settings, endpoints: urls, storageKey } = await settingsFor(provider, host);
    const revision = revisions.get(storageKey) || 0;
    const key = `${storageKey}.pending`;
    const pending = (await storage.get(key))[key];
    if (!pending || pending.expiresAt <= now()) {
      await storage.remove(key);
      throw new Error("授权码已过期，请重新开始登录。");
    }
    if (pending.nextPollAt > now()) return { pending: true, interval: Math.ceil((pending.nextPollAt - now()) / 1000) };
    const result = await oauthRequest(fetchImpl, urls.tokenUrl, {
      client_id: settings.oauthClientId,
      device_code: pending.deviceCode,
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    });
    checkRevision(storageKey, revision);
    if (result.error === "authorization_pending") {
      pending.nextPollAt = now() + pending.interval * 1000;
      await storage.set({ [key]: pending });
      return { pending: true, interval: pending.interval };
    }
    if (result.error === "slow_down") {
      pending.interval += 5;
      pending.nextPollAt = now() + pending.interval * 1000;
      await storage.set({ [key]: pending });
      return { pending: true, interval: pending.interval };
    }
    if (result.error) throw new Error(result.error_description || result.error);
    if (typeof result.access_token !== "string" || !result.access_token) throw new Error("授权没有返回访问令牌。");
    const expiresIn = Number(result.expires_in);
    await storage.set({ [storageKey]: { accessToken: result.access_token, refreshToken: typeof result.refresh_token === "string" ? result.refresh_token : "", expiresAt: Number.isFinite(expiresIn) && expiresIn > 0 ? now() + expiresIn * 1000 : 0 } });
    await storage.remove(key);
    return { authorized: true };
  }

  async function status(provider, host) {
    const { config: settings, storageKey } = await settingsFor(provider, host);
    const values = await storage.get([storageKey, `${storageKey}.pending`]);
    const stored = values[storageKey];
    let saved = stored && typeof stored.accessToken === "string" ? stored : null;
    const pending = values[`${storageKey}.pending`];
    if (stored && !saved) await storage.remove(storageKey);
    if (saved?.expiresAt && saved.expiresAt <= now() && (typeof saved.refreshToken !== "string" || !saved.refreshToken)) {
      await storage.remove(storageKey);
      saved = null;
    }
    return { authorized: Boolean(saved?.accessToken), configured: Boolean(settings.oauthClientId), expiresAt: saved?.expiresAt || 0,
      pending: pending && pending.expiresAt > now() ? { userCode: pending.userCode, verificationUrl: pending.verificationUrl, interval: pending.interval, expiresAt: pending.expiresAt } : null };
  }

  async function cancel(provider, host) {
    const { storageKey } = await settingsFor(provider, host);
    revisions.set(storageKey, (revisions.get(storageKey) || 0) + 1);
    await storage.remove(`${storageKey}.pending`);
    return { cancelled: true };
  }

  async function signOut(provider, host) {
    const { storageKey } = await settingsFor(provider, host);
    revisions.set(storageKey, (revisions.get(storageKey) || 0) + 1);
    refreshes.delete(storageKey);
    await storage.remove([storageKey, `${storageKey}.pending`]);
    return { authorized: false };
  }

  async function authorizedFetch(provider, url, init = {}, host) {
    providerSettings(provider);
    let target;
    try {
      target = new URL(url);
    } catch {
      throw new Error("扩展拒绝了不允许的平台请求。");
    }
    const expectedHost = provider === "GitHub" ? "api.github.com" : host || "gitlab.com";
    if (target.protocol !== "https:" || target.username || target.password || target.host !== expectedHost ||
        (provider === "GitHub" ? !target.pathname.startsWith("/") : !target.pathname.startsWith("/api/v4/")) ||
        init.method && init.method.toUpperCase() !== "GET") {
      throw new Error("扩展拒绝了不允许的平台请求。");
    }
    const settings = await settingsFor(provider, provider === "GitLab" ? expectedHost : "github.com");
    const storageKey = settings.storageKey;
    const revision = revisions.get(storageKey) || 0;
    const stored = (await storage.get(storageKey))[storageKey];
    let saved = stored && typeof stored.accessToken === "string" ? stored : null;
    if (saved?.expiresAt && saved.expiresAt <= now() + 60000) {
      if (!saved.refreshToken) {
        await storage.remove(storageKey);
        saved = null;
      } else {
        let refresh = refreshes.get(storageKey);
        if (!refresh) {
          refresh = (async () => {
            const result = await oauthRequest(fetchImpl, settings.endpoints.tokenUrl, {
              client_id: settings.config.oauthClientId,
              grant_type: "refresh_token",
              refresh_token: saved.refreshToken,
            });
            checkRevision(storageKey, revision);
            if (typeof result.access_token !== "string" || !result.access_token) throw new Error(result.error_description || result.error || "令牌续期失败，请重新登录。");
            const expiresIn = Number(result.expires_in);
            const next = { accessToken: result.access_token, refreshToken: typeof result.refresh_token === "string" ? result.refresh_token : saved.refreshToken,
              expiresAt: Number.isFinite(expiresIn) && expiresIn > 0 ? now() + expiresIn * 1000 : 0 };
            await storage.set({ [storageKey]: next });
            return next;
          })();
          refreshes.set(storageKey, refresh);
        }
        try {
          saved = await refresh;
        } finally {
          if (refreshes.get(storageKey) === refresh) refreshes.delete(storageKey);
        }
      }
    }
    checkRevision(storageKey, revision);
    const headers = new Headers(init.headers || {});
    headers.delete("Authorization");
    if (saved?.accessToken) headers.set("Authorization", `Bearer ${saved.accessToken}`);
    const response = await fetchImpl(target.href, { ...init, method: "GET", credentials: "omit", redirect: "error", headers });
    const contentType = response.headers.get("content-type") || "";
    let body;
    let base64 = false;
    if (contentType.includes("json")) {
      body = await response.text();
    } else {
      const bytes = new Uint8Array(await response.arrayBuffer());
      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
      body = btoa(binary);
      base64 = true;
    }
    const headersOut = [...response.headers].filter(([name]) => !["set-cookie", "set-cookie2", "authorization"].includes(name.toLowerCase()));
    return { status: response.status, statusText: response.statusText, headers: headersOut, body, base64 };
  }

  return { start, poll, status, cancel, signOut, authorizedFetch };
}
