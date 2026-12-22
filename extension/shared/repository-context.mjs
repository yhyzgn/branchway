const supportedHosts = new Map([
  ["github.com", "GitHub"],
  ["gitlab.com", "GitLab"],
]);

const reservedRootPaths = new Map([
  ["GitHub", new Set(["about", "account", "apps", "codespaces", "collections", "dashboard", "enterprise", "explore", "features", "gist", "issues", "join", "login", "logout", "marketplace", "new", "notifications", "orgs", "organizations", "password_reset", "pricing", "pulls", "readme", "search", "sessions", "settings", "signup", "site", "sponsors", "topics", "users"])],
  ["GitLab", new Set(["admin", "dashboard", "explore", "groups", "help", "projects", "users"])],
]);

function decodePathSegments(pathname, provider) {
  try {
    const raw = pathname.split("/").filter(Boolean);
    const routeIndex = provider === "GitHub" ? 2 : raw.indexOf("-") + 1;
    const refIndex = ["blob", "tree"].includes(raw[routeIndex]) ? routeIndex + 1 : -1;
    const segments = raw.map((segment, index) => {
      const decoded = decodeURIComponent(segment);
      if (/[\\\0]/.test(decoded) || (decoded.includes("/") && index !== refIndex) || decoded.split("/").some((part) => part === "." || part === ".." || !part)) return null;
      return decoded;
    });
    return segments.includes(null) ? null : segments;
  } catch {
    return null;
  }
}

function unsupported(reason) {
  return { status: "unsupported", reason };
}

function repositoryContext(provider, host, repositoryPath, route) {
  const [section, ref, ...filePath] = route;
  const view = section === "tree" || section === "blob" ? section : "repository";

  return {
    status: "supported",
    provider,
    host,
    repositoryPath,
    ref: view === "repository" ? null : ref || null,
    view,
    filePath: view === "blob" ? filePath.join("/") : view === "tree" ? filePath.join("/") : "",
  };
}

/**
 * Resolve a GitHub or GitLab repository URL to a safe, displayable page context.
 * Branch names containing `/` are ambiguous in platform file URLs and are not
 * guessed here; the first path segment after tree/blob is the displayed ref.
 */
export function parseRepositoryContext(rawUrl, { gitlabHosts = [] } = {}) {
  if (typeof rawUrl !== "string" || !rawUrl) return unsupported("no-url");

  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return unsupported("invalid-url");
  }

  if (url.protocol !== "https:") return unsupported("unsupported-protocol");
  if (url.username || url.password) return unsupported("invalid-url");

  const hostname = url.hostname.toLowerCase();
  const host = url.host.toLowerCase();
  const provider = supportedHosts.get(hostname) || (gitlabHosts.some((knownHost) => String(knownHost).toLowerCase() === host) ? "GitLab" : null);
  if (!provider) return unsupported("unsupported-host");

  const segments = decodePathSegments(url.pathname, provider);
  if (!segments) return unsupported("invalid-path");

  if (provider === "GitHub") {
    if (segments.length < 2 || reservedRootPaths.get(provider).has(segments[0].toLowerCase())) return unsupported("not-a-repository");
    const [owner, repository, ...route] = segments;
    if (!owner || !repository) return unsupported("not-a-repository");
    if (url.port) return unsupported("unsupported-host");
    return repositoryContext(provider, url.host, `${owner}/${repository.replace(/\.git$/i, "")}`, route);
  }

  if (hostname === "gitlab.com" && url.port) return unsupported("unsupported-host");
  const separator = segments.indexOf("-");
  if (separator >= 0) {
    if (separator < 2 || separator === segments.length - 1) return unsupported("not-a-repository");
    const repositoryPath = segments.slice(0, separator).join("/");
    return repositoryContext(provider, url.host, repositoryPath, segments.slice(separator + 1));
  }

  if (segments.length < 2 || reservedRootPaths.get(provider).has(segments[0].toLowerCase())) return unsupported("not-a-repository");
  return repositoryContext(provider, url.host, segments.join("/"), []);
}
