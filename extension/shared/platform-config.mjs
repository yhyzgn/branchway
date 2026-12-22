// Public client IDs identify the registered app; they are not secrets. Never add client secrets here.
export const AUTH_VARIABLES = {
  GitHub: { oauthClientId: "Iv23liPrBCWKmXLg3rS2", oauthScopes: [] },
  GitLab: { oauthClientId: "$$SEC2$$", oauthScopes: ["read_api"] },
};

export const OAUTH_CONFIG = {
  GitHub: {
    deviceCodeUrl: "https://github.com/login/device/code",
    tokenUrl: "https://github.com/login/oauth/access_token",
    verificationUrl: "https://github.com/login/device",
  },
  GitLab: {
    deviceCodeUrl: "https://gitlab.com/oauth/authorize_device",
    tokenUrl: "https://gitlab.com/oauth/token",
    verificationUrl: "https://gitlab.com/oauth/device",
  },
};

export const PLATFORM_CONFIG = {
  GitHub: {
    host: "github.com",
    apiRoot: "https://api.github.com",
    webRoot: "https://github.com",
    oauthAuthorizeUrl: "https://github.com/login/oauth/authorize",
    oauthTokenUrl: "https://github.com/login/oauth/access_token",
  },
  GitLab: {
    host: "gitlab.com",
    apiRoot: "https://gitlab.com/api/v4",
    webRoot: "https://gitlab.com",
    oauthAuthorizeUrl: "https://gitlab.com/oauth/authorize",
    oauthTokenUrl: "https://gitlab.com/oauth/token",
  },
};

export function getProviderConfig(provider, overrides = {}) {
  const platform = PLATFORM_CONFIG[provider];
  const auth = AUTH_VARIABLES[provider];
  if (!platform || !auth) throw new TypeError(`Unsupported provider: ${provider}`);
  return {
    ...platform,
    ...Object.fromEntries(["host", "apiRoot", "webRoot"].filter((key) => overrides[key]).map((key) => [key, overrides[key]])),
    oauth: { ...OAUTH_CONFIG[provider], ...(overrides.oauth || {}) },
    auth: { ...auth, ...(overrides.auth || {}) },
  };
}
