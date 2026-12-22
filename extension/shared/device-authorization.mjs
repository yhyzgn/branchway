import { AUTH_VARIABLES, OAUTH_CONFIG } from "./platform-config.mjs";

const tokenKey = (provider) => `branchway.oauth.${provider}`;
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

  function providerSettings(provider) {
    if (!config[provider] || !endpoints[provider]) throw new Error("不支持此代码平台。");
    return { config: config[provider], endpoints: endpoints[provider] };
  }

  async function settingsFor(provider) {
    const base = providerSettings(provider);
    const saved = (await storage.get(clientIdKey(provider)))[clientIdKey(provider)];
    return { config: { ...base.config, oauthClientId: saved ?? base.config.oauthClientId }, endpoints: base.endpoints };
  }

  async function configure(provider, value) {
    providerSettings(provider);
    if (typeof value !== "string") throw new Error("Client ID 格式无效。");
    const clientId = value.trim();
    if (clientId && !/^[A-Za-z0-9._-]{1,200}$/.test(clientId)) throw new Error("Client ID 格式无效。");
    const currentId = (await storage.get(clientIdKey(provider)))[clientIdKey(provider)] ?? providerSettings(provider).config.oauthClientId;
    if (currentId !== clientId) await storage.remove([tokenKey(provider), `${tokenKey(provider)}.pending`]);
    if (clientId) await storage.set({ [clientIdKey(provider)]: clientId });
    else await storage.remove(clientIdKey(provider));
    return { clientId };
  }

  async function start(provider) {
    const { config: settings, endpoints: urls } = await settingsFor(provider);
    const clientId = settings.oauthClientId;
    if (!clientId) throw new Error(`${provider} OAuth Client ID 尚未配置。`);
    const form = { client_id: clientId, scope: (settings.oauthScopes || []).join(" ") };
    const result = await oauthRequest(fetchImpl, urls.deviceCodeUrl, form);
    if (result.error) throw new Error(result.error_description || result.error);
    if (typeof result.device_code !== "string" || !result.device_code || typeof result.user_code !== "string" || !result.user_code ||
        !Number.isFinite(Number(result.interval)) || Number(result.interval) < 0 || !Number.isFinite(Number(result.expires_in)) || Number(result.expires_in) <= 0) {
      throw new Error(`${provider} 未返回有效的设备授权信息。`);
    }
    const verificationUrl = new URL(result.verification_uri || urls.verificationUrl);
    if (verificationUrl.origin !== new URL(urls.verificationUrl).origin) throw new Error("平台返回了不受支持的授权地址。");
    const pending = {
      deviceCode: result.device_code,
      userCode: result.user_code,
      verificationUrl: verificationUrl.href,
      interval: Math.max(5, Number(result.interval)),
      nextPollAt: now() + Math.max(5, Number(result.interval)) * 1000,
      expiresAt: now() + Number(result.expires_in) * 1000,
    };
    await storage.set({ [`${tokenKey(provider)}.pending`]: pending });
    return { userCode: pending.userCode, verificationUrl: pending.verificationUrl, interval: pending.interval, expiresAt: pending.expiresAt };
  }

  async function poll(provider) {
    const { config: settings, endpoints: urls } = await settingsFor(provider);
    const key = `${tokenKey(provider)}.pending`;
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
    if (typeof result.access_token !== "string" || !result.access_token) throw new Error("授权没有返回访问令牌。");
    const expiresIn = Number(result.expires_in);
    await storage.set({ [tokenKey(provider)]: { accessToken: result.access_token, refreshToken: typeof result.refresh_token === "string" ? result.refresh_token : "", expiresAt: Number.isFinite(expiresIn) && expiresIn > 0 ? Date.now() + expiresIn * 1000 : 0 } });
    await storage.remove(key);
    return { authorized: true };
  }

  async function status(provider) {
    providerSettings(provider);
    const key = tokenKey(provider);
    const values = await storage.get([key, `${key}.pending`, clientIdKey(provider)]);
    const stored = values[key];
    let saved = stored && typeof stored.accessToken === "string" ? stored : null;
    const pending = values[`${key}.pending`];
    if (stored && !saved) await storage.remove(key);
    if (saved?.expiresAt && saved.expiresAt <= now() && (typeof saved.refreshToken !== "string" || !saved.refreshToken)) {
      await storage.remove(key);
      saved = null;
    }
    return { authorized: Boolean(saved?.accessToken), expiresAt: saved?.expiresAt || 0, clientId: values[clientIdKey(provider)] ?? providerSettings(provider).config.oauthClientId,
      pending: pending && pending.expiresAt > now() ? { userCode: pending.userCode, verificationUrl: pending.verificationUrl, interval: pending.interval, expiresAt: pending.expiresAt } : null };
  }

  async function cancel(provider) {
    providerSettings(provider);
    await storage.remove(`${tokenKey(provider)}.pending`);
    return { cancelled: true };
  }

  async function signOut(provider) {
    providerSettings(provider);
    await storage.remove([tokenKey(provider), `${tokenKey(provider)}.pending`]);
    return { authorized: false };
  }

  async function authorizedFetch(provider, url, init = {}) {
    providerSettings(provider);
    const allowed = provider === "GitHub" ? ["https://api.github.com/", "https://github.com/login/"] : ["https://gitlab.com/api/v4/", "https://gitlab.com/oauth/"];
    if (typeof url !== "string" || !allowed.some((prefix) => url.startsWith(prefix)) || init.method && init.method.toUpperCase() !== "GET") throw new Error("扩展拒绝了不允许的平台请求。");
    const settings = await settingsFor(provider);
    const stored = (await storage.get(tokenKey(provider)))[tokenKey(provider)];
    let saved = stored && typeof stored.accessToken === "string" ? stored : null;
    if (saved?.expiresAt && saved.expiresAt <= Date.now() + 60000) {
      if (!saved.refreshToken) {
        await storage.remove(tokenKey(provider));
        saved = null;
      } else {
        let refresh = refreshes.get(provider);
        if (!refresh) {
          refresh = (async () => {
            const result = await oauthRequest(fetchImpl, settings.endpoints.tokenUrl, {
              client_id: settings.config.oauthClientId,
              grant_type: "refresh_token",
              refresh_token: saved.refreshToken,
            });
            if (typeof result.access_token !== "string" || !result.access_token) throw new Error(result.error_description || result.error || "令牌续期失败，请重新登录。");
            const expiresIn = Number(result.expires_in);
            const next = { accessToken: result.access_token, refreshToken: typeof result.refresh_token === "string" ? result.refresh_token : saved.refreshToken,
              expiresAt: Number.isFinite(expiresIn) && expiresIn > 0 ? now() + expiresIn * 1000 : 0 };
            await storage.set({ [tokenKey(provider)]: next });
            return next;
          })();
          refreshes.set(provider, refresh);
        }
        try {
          saved = await refresh;
        } finally {
          if (refreshes.get(provider) === refresh) refreshes.delete(provider);
        }
      }
    }
    const headers = new Headers(init.headers || {});
    headers.delete("Authorization");
    if (saved?.accessToken) headers.set("Authorization", `Bearer ${saved.accessToken}`);
    const response = await fetchImpl(url, { ...init, method: "GET", credentials: "omit", redirect: "error", headers });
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

  return { configure, start, poll, status, cancel, signOut, authorizedFetch };
}
