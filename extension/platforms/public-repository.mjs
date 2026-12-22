import { getProviderConfig } from "../shared/platform-config.mjs";

function encoded(value) {
  if (typeof value !== "string" || !value || value === "." || value === ".." || /[\\\0]/.test(value)) throw new TypeError("无效的引用或路径。");
  return encodeURIComponent(value);
}

function encodedPath(path) {
  if (typeof path !== "string" || path.split("/").some((part) => !part || part === "." || part === ".." || /[\\\0]/.test(part))) {
    throw new TypeError("无效的仓库路径。");
  }
  return path.split("/").map(encoded).join("/");
}

function errorFor(status) {
  if (status === 404) return "仓库或路径不存在、不可用或非公开（HTTP 404），无法区分这些情况。";
  if (status === 401) return "平台 API 拒绝了身份验证（HTTP 401）；令牌可能已失效，请重新登录。";
  if (status === 403) return "访问被拒绝或请求额度已用尽（HTTP 403），请检查公开访问权限并稍后重试。";
  if (status === 429) return "请求过于频繁（HTTP 429），请等待限流重置后重试。";
  return `公开仓库 API 请求失败（HTTP ${status}），请稍后重试。`;
}

export function createRepositoryClient(context, { fetch: fetchImpl = globalThis.fetch, auth } = {}) {
  if (context?.status !== "supported") {
    throw new TypeError("A supported GitHub or GitLab repository context is required.");
  }
  const { provider, host, repositoryPath } = context;
  let origin;
  try {
    origin = new URL(`https://${host}`);
  } catch {
    throw new TypeError("无效的公开仓库地址。");
  }
  if (origin.host !== host || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash || !["github.com", "gitlab.com"].includes(origin.hostname) && provider === "GitHub") {
    throw new TypeError("无效的公开仓库地址。");
  }
  const config = getProviderConfig(provider, {
    auth,
    ...(provider === "GitLab" ? { host, apiRoot: `https://${host}/api/v4`, webRoot: `https://${host}` } : {}),
  });
  if (host !== config.host ||
      typeof repositoryPath !== "string" || repositoryPath.split("/").length < 2 ||
      repositoryPath.split("/").some((part) => !part || part === "." || part === ".." || /[\\\0?#]/.test(part))) {
    throw new TypeError("无效的公开仓库地址。");
  }
  const accessToken = typeof config.auth.accessToken === "string" ? config.auth.accessToken.trim() : "";
  const authenticated = Boolean(accessToken || config.auth.authenticated);
  const apiRoot = config.apiRoot;
  const repo = provider === "GitHub"
    ? `${apiRoot}/repos/${encodedPath(repositoryPath)}`
    : `${apiRoot}/projects/${encoded(repositoryPath)}`;

  async function request(url, { signal, headers = {} } = {}) {
    signal?.throwIfAborted();
    const timeoutSignal = typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(30000) : null;
    const requestSignal = timeoutSignal && typeof AbortSignal.any === "function"
      ? AbortSignal.any([...(signal ? [signal] : []), timeoutSignal]) : signal;
    let response;
    try {
      response = await fetchImpl(url, {
        method: "GET",
        credentials: "omit",
        redirect: "error",
        signal: requestSignal,
        headers: { ...headers, ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
      });
    } catch (error) {
      if (signal?.aborted || error?.name === "AbortError") throw error;
      throw new Error(`无法连接 ${provider} 公开 API，可能是网络错误、重定向被拒绝或请求超时，请稍后重试。`, { cause: error });
    }
    signal?.throwIfAborted();
    if (!response.ok) {
      const retry = response.headers?.get("retry-after");
      const error = new Error(errorFor(response.status) + (retry ? ` Retry-After: ${retry}，请等待后重试。` : ""));
      error.status = response.status;
      throw error;
    }
    return response;
  }

  async function json(url, options) {
    return (await request(url, options)).json();
  }

  function pageUrl(base, page, query = "") {
    return `${base}${base.includes("?") ? "&" : "?"}per_page=100&page=${page}${query}`;
  }

  async function getRepository({ signal } = {}) {
    const data = await json(repo, { signal });
    const visibility = provider === "GitHub" ? (data.private ? "private" : data.visibility || "public") : data.visibility;
    if (visibility !== "public" && !authenticated) {
      throw new Error("仅支持公开仓库，已拒绝私有或内部仓库数据。");
    }
    let empty = data.default_branch == null || (provider === "GitLab" && data.empty_repo === true);
    if (provider === "GitHub" && !empty && data.size === 0) {
      try {
        await json(`${repo}/git/trees/${encoded(data.default_branch)}`, { signal });
      } catch (error) {
        if (error.status !== 409) throw error;
        empty = true;
      }
    }
    const owner = repositoryPath.slice(0, repositoryPath.lastIndexOf("/"));
    return {
      id: `${host}/${repositoryPath}`,
      provider,
      host,
      repositoryPath,
      owner,
      name: repositoryPath.slice(repositoryPath.lastIndexOf("/") + 1),
      webUrl: `${config.webRoot}/${encodedPath(repositoryPath)}`,
      defaultRef: data.default_branch ?? null,
      empty,
      visibility,
      authenticated,
    };
  }

  async function listRefs(type, { page = 1, signal } = {}) {
    if (type !== "branch" && type !== "tag") throw new TypeError("Ref type must be 'branch' or 'tag'.");
    const base = provider === "GitHub"
      ? `${repo}/${type === "branch" ? "branches" : "tags"}`
      : `${repo}/repository/${type === "branch" ? "branches" : "tags"}`;
    const response = await request(pageUrl(base, page), { signal });
    const rows = await response.json();
    const items = rows.map((item) => ({
      name: item.name,
      type,
      sha: provider === "GitHub" ? item.commit.sha : item.commit.id,
    }));
    const link = response.headers?.get?.("link") ?? "";
    const next = link.match(/<[^>]+[?&]page=(\d+)[^>]*>;\s*rel="next"/);
    const gitlabNext = response.headers.get("x-next-page");
    const nextPage = provider === "GitLab" && gitlabNext !== null
      ? (gitlabNext ? Number(gitlabNext) : null)
      : next ? Number(next[1]) : (rows.length === 100 ? page + 1 : null);
    return { items, nextPage };
  }

  async function listTree(ref, path = "", { signal } = {}) {
    const cleanPath = path.replace(/^\/+|\/+$/g, "");
    if (provider === "GitHub") {
      let root;
      try {
        root = await json(`${repo}/git/trees/${encoded(ref)}`, { signal });
      } catch (error) {
        if (error.status === 409 && (await getRepository({ signal })).empty) return [];
        throw error;
      }
      if (root.truncated) throw new Error("GitHub 目录树被截断，无法显示完整目录。");
      let tree = root.tree;
      for (const segment of cleanPath ? cleanPath.split("/") : []) {
        const folder = tree.find((entry) => entry.path === segment && entry.type === "tree");
        if (!folder) throw new Error(`在引用 '${ref}' 中找不到目录 '${cleanPath}'。`);
        const subtree = await json(`${repo}/git/trees/${encoded(folder.sha)}`, { signal });
        if (subtree.truncated) throw new Error("GitHub 目录树被截断，无法显示完整目录。");
        tree = subtree.tree;
      }
      return tree.map((entry) => ({
        name: entry.path,
        path: cleanPath ? `${cleanPath}/${entry.path}` : entry.path,
        type: entry.type === "tree" ? "folder" : entry.type === "commit" ? "submodule" : "file",
        sha: entry.sha,
        ...(entry.type === "blob" ? { size: entry.size } : {}),
        ...(entry.type === "tree" ? { children: [] } : {}),
      }));
    }
    const items = [];
    for (let page = 1; ; page += 1) {
      const query = `&ref=${encoded(ref)}${cleanPath ? `&path=${encoded(cleanPath)}` : ""}`;
      const rows = await json(pageUrl(`${repo}/repository/tree`, page, query), { signal });
      items.push(...rows.map((entry) => ({
        name: entry.name,
        path: entry.path,
        type: entry.type === "tree" ? "folder" : entry.type === "commit" ? "submodule" : "file",
        sha: entry.id,
        ...(entry.type === "blob" ? { size: entry.size } : {}),
        ...(entry.type === "tree" ? { children: [] } : {}),
      })));
      if (rows.length < 100) return items;
    }
  }

  async function listPaths(ref, { path = "", signal } = {}) {
    const cleanPath = path.replace(/^\/+|\/+$/g, "");
    if (provider === "GitHub") {
      const tree = await json(`${repo}/git/trees/${encoded(ref)}?recursive=1`, { signal });
      if (tree.truncated) throw new Error("GitHub 递归目录树被截断，无法提供完整文件搜索。");
      return tree.tree.filter((entry) => entry.type === "blob" && (!cleanPath || entry.path.startsWith(`${cleanPath}/`)))
        .map((entry) => ({ name: entry.path.slice(entry.path.lastIndexOf("/") + 1), path: entry.path, type: "file", sha: entry.sha, size: entry.size }));
    }
    const items = [];
    for (let page = 1; ; page += 1) {
      const query = `&ref=${encoded(ref)}&recursive=true${cleanPath ? `&path=${encoded(cleanPath)}` : ""}`;
      const rows = await json(pageUrl(`${repo}/repository/tree`, page, query), { signal });
      items.push(...rows.filter((entry) => entry.type === "blob").map((entry) => ({ name: entry.name, path: entry.path, type: "file", sha: entry.id, size: entry.size })));
      if (rows.length < 100) return items;
    }
  }

  function buildFileUrl(ref, path) {
    const route = provider === "GitHub" ? "blob" : "-/blob";
    return `https://${host}/${encodedPath(repositoryPath)}/${route}/${encoded(ref)}/${encodedPath(path)}`;
  }

  function buildRawUrl(ref, path) {
    const route = provider === "GitHub" ? "raw" : "-/raw";
    return `https://${host}/${encodedPath(repositoryPath)}/${route}/${encoded(ref)}/${encodedPath(path)}`;
  }

  async function downloadFile(ref, path, { signal } = {}) {
    const url = provider === "GitHub"
      ? `${repo}/contents/${encodedPath(path)}?ref=${encoded(ref)}`
      : `${repo}/repository/files/${encoded(path)}/raw?ref=${encoded(ref)}`;
    const response = await request(url, { signal, headers: provider === "GitHub" ? { Accept: "application/vnd.github.raw+json" } : {} });
    return response.blob();
  }

  async function matchingRefs(prefix, type, { signal } = {}) {
    const base = provider === "GitHub"
      ? `${repo}/git/matching-refs/${type === "branch" ? "heads" : "tags"}/${encoded(prefix)}`
      : `${repo}/repository/${type === "branch" ? "branches" : "tags"}?search=${encoded(`^${prefix}`)}`;
    const items = [];
    for (let page = 1; ; page += 1) {
      let rows;
      try {
        rows = await json(pageUrl(base, page), { signal });
      } catch (error) {
        if (error.status === 404 && provider === "GitHub") return items;
        throw error;
      }
      items.push(...rows.map((item) => ({
        name: provider === "GitHub" ? item.ref.slice(`refs/${type === "branch" ? "heads" : "tags"}/`.length) : item.name,
        type,
        sha: provider === "GitHub" ? item.object.sha : item.commit.id,
        annotated: provider === "GitHub" && item.object.type === "tag",
      })));
      if (provider === "GitHub" || rows.length < 100) return items;
    }
  }

  async function commitSha(match, signal) {
    let sha = match.sha;
    if (match.annotated) {
      let object;
      do {
        ({ object } = await json(`${repo}/git/tags/${encoded(sha)}`, { signal }));
        sha = object.sha;
      } while (object.type === "tag");
      if (object.type !== "commit") throw new Error("标签未指向提交，无法浏览文件。");
    }
    return sha;
  }

  async function resolveLocation(metadata, location = context, { signal } = {}) {
    return resolveRepositoryLocation(metadata, location, { matchingRefs, commitSha, json, repo, provider }, signal);
  }

  return { getRepository, listRefs, listTree, listPaths, buildFileUrl, buildRawUrl, downloadFile, resolveLocation };
}

async function resolveRepositoryLocation(repo, context, client, signal) {
  const routeRef = context.ref;
  if (!routeRef) {
    if (!repo.defaultRef && !repo.empty) throw new Error("无法确定仓库默认分支。");
    if (repo.empty) return { ref: repo.defaultRef, kind: "branch", path: "", sha: null };
    let sha = repo.defaultSha;
    if (!sha) {
      const url = client.provider === "GitHub"
        ? `${client.repo}/branches/${encoded(repo.defaultRef)}`
        : `${client.repo}/repository/branches/${encoded(repo.defaultRef)}`;
      const branch = await client.json(url, { signal });
      sha = client.provider === "GitHub" ? branch.commit.sha : branch.commit.id;
    }
    return { ref: repo.defaultRef, kind: "branch", path: context.filePath ?? "", sha };
  }
  const routeParts = [routeRef, ...(context.filePath ? context.filePath.split("/") : [])];
  const refs = [];
  for (const type of ["branch", "tag"]) {
    refs.push(...await client.matchingRefs(routeRef, type, { signal }));
  }
  for (let length = routeParts.length; length > 0; length -= 1) {
    const candidate = routeParts.slice(0, length).join("/");
    const matches = refs.filter((item) => item.name === candidate);
    if (matches.length > 1) throw new Error(`分支与标签同名 '${candidate}'，无法从页面地址确定版本，请明确选择分支或标签。`);
    const match = matches[0];
    if (match) return { ref: match.name, kind: match.type, path: routeParts.slice(length).join("/"), sha: await client.commitSha(match, signal) };
  }
  if (/^(?:[0-9a-f]{7,40})$/i.test(routeRef)) {
    const url = client.provider === "GitHub"
      ? `${client.repo}/commits/${encoded(routeRef)}`
      : `${client.repo}/repository/commits/${encoded(routeRef)}`;
    try {
      const commit = await client.json(url, { signal });
      return { ref: routeRef, kind: "commit", path: context.filePath ?? "", sha: commit.sha ?? commit.id };
    } catch (error) {
      if (error.status !== 404) throw error;
    }
  }
  throw new Error(`无法将 '${routeRef}' 解析为公开仓库中的分支、标签或提交。`);
}

export function resolveLocation(repo, context, options = {}) {
  return createRepositoryClient(context).resolveLocation(repo, context, options);
}
