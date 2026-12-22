export const GITLAB_INSTANCES_KEY = "branchway.gitlab.instances";

export function normalizeGitLabInstance(value) {
  if (typeof value !== "string" || !value.trim()) throw new Error("请输入 GitLab 实例 HTTPS 地址。");
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("GitLab 地址格式无效，请输入完整的 HTTPS 地址。");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("请只输入 GitLab 实例的 HTTPS 根地址，不要添加账号、路径、查询参数或片段。");
  }
  if (["github.com", "api.github.com", "gitlab.com"].includes(url.hostname.toLowerCase())) throw new Error("该主机已由内置平台使用，请直接使用对应平台登录。");
  return { origin: url.origin, host: url.host, hostname: url.hostname.toLowerCase() };
}

export function normalizeGitLabApplicationId(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9._-]{1,200}$/.test(value.trim())) {
    throw new Error("Application ID 格式无效；不要填写 Client Secret。");
  }
  return value.trim();
}

export function permissionPatternForGitLab(instance) {
  const { hostname } = normalizeGitLabInstance(instance.origin);
  return `https://${hostname}/*`;
}
