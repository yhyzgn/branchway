import test from "node:test";
import assert from "node:assert/strict";
import { createRepositoryClient, resolveLocation } from "../extension/platforms/public-repository.mjs";

const github = { status: "supported", provider: "GitHub", host: "github.com", repositoryPath: "owner/repo", ref: null, filePath: "" };
const gitlab = { ...github, provider: "GitLab", host: "gitlab.com", repositoryPath: "group/subgroup/project" };
const gh = "https://api.github.com/repos/owner/repo";
const gl = "https://gitlab.com/api/v4/projects/group%2Fsubgroup%2Fproject";
function mock(routes) {
  const calls = [];
  const fetch = async (url, options) => {
    calls.push({ url, options });
    assert.equal(options.method, "GET");
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    assert.ok(options.signal);
    assert.ok(Object.hasOwn(routes, url), `Unexpected URL: ${url}`);
    const result = routes[url];
    if (result instanceof Error) throw result;
    return result instanceof Response ? result : Response.json(result);
  };
  return { fetch, calls };
}

test("public metadata preserves namespace and ignores untrusted response URLs", async () => {
  for (const [context, base, data] of [
    [github, gh, { private: false, default_branch: "main", size: 1 }],
    [gitlab, gl, { visibility: "public", default_branch: "main" }],
  ]) {
    const network = mock({ [base]: { ...data, web_url: "https://evil.test", url: "https://evil.test" } });
    const repo = await createRepositoryClient(context, network).getRepository();
    assert.equal(repo.id, `${context.host}/${context.repositoryPath}`);
    assert.equal(repo.owner, context.repositoryPath.slice(0, context.repositoryPath.lastIndexOf("/")));
    assert.equal(repo.empty, false);
    assert.equal(repo.webUrl, `https://${context.host}/${context.repositoryPath}`);
    assert.equal(network.calls[0].options.headers.Authorization, undefined);
  }
});

test("rejects private/internal metadata and unsupported hosts", async () => {
  for (const [context, base, data] of [[github, gh, { private: true }], [gitlab, gl, { visibility: "internal" }]]) {
    await assert.rejects(createRepositoryClient(context, mock({ [base]: data })).getRepository(), /公开仓库/);
  }
  assert.throws(() => createRepositoryClient({ ...github, host: "evil.test" }), /无效/);
});

test("self-managed GitLab preserves origin, nested namespace, ref and download bytes", async () => {
  const host = "gitlab.company.test:8443";
  const context = { ...gitlab, host };
  const base = `https://${host}/api/v4/projects/group%2Fsubgroup%2Fproject`;
  const bytes = Uint8Array.of(0, 128, 255);
  const network = mock({
    [base]: { visibility: "private", default_branch: "main" },
    [`${base}/repository/tree?per_page=100&page=1&ref=main`]: [{ name: "readme.txt", path: "readme.txt", type: "blob", id: "abc" }],
    [`${base}/repository/files/readme.txt/raw?ref=feature%2Fa`]: new Response(bytes),
  });
  const client = createRepositoryClient(context, { ...network, auth: { authenticated: true } });
  assert.equal((await client.getRepository()).id, `${host}/${gitlab.repositoryPath}`);
  assert.equal((await client.listTree("main"))[0].path, "readme.txt");
  assert.equal(client.buildFileUrl("feature/a", "readme.txt"), `https://${host}/group/subgroup/project/-/blob/feature%2Fa/readme.txt`);
  assert.equal(client.buildRawUrl("feature/a", "readme.txt"), `https://${host}/group/subgroup/project/-/raw/feature%2Fa/readme.txt`);
  assert.deepEqual(new Uint8Array(await (await client.downloadFile("feature/a", "readme.txt")).arrayBuffer()), bytes);
  assert.equal(network.calls[0].options.headers.Authorization, undefined);
  for (const host of ["user@gitlab.company.test", "gitlab.company.test/path", "gitlab.company.test?query", "gitlab.company.test#fragment"]) {
    assert.throws(() => createRepositoryClient({ ...gitlab, host }), /无效/);
  }
});

test("empty metadata and GitHub zero size are not conflated", async () => {
  const empty = createRepositoryClient(github, mock({ [gh]: { private: false, default_branch: null } }));
  assert.equal((await empty.getRepository()).empty, true);
  for (const [tree, expected] of [[{ tree: [] }, false], [new Response("", { status: 409 }), true]]) {
    const client = createRepositoryClient(github, mock({
      [gh]: { private: false, default_branch: "main", size: 0 },
      [`${gh}/git/trees/main`]: tree,
    }));
    assert.equal((await client.getRepository()).empty, expected);
  }
  const lab = createRepositoryClient(gitlab, mock({ [gl]: { visibility: "public", default_branch: null, empty_repo: true } }));
  assert.equal((await lab.getRepository()).empty, true);
});

test("optional bearer authorization stays cookie-free and permits authorized metadata", async () => {
  for (const [context, base, data] of [
    [github, gh, { private: true, default_branch: "main", size: 1 }],
    [gitlab, gl, { visibility: "private", default_branch: "main" }],
  ]) {
    const network = mock({ [base]: data });
    const repo = await createRepositoryClient(context, { fetch: network.fetch, auth: { accessToken: " token-from-local-config " } }).getRepository();
    assert.equal(repo.visibility, "private");
    assert.equal(repo.authenticated, true);
    assert.equal(network.calls[0].options.headers.Authorization, "Bearer token-from-local-config");
    assert.equal(network.calls[0].options.credentials, "omit");
  }
});

test("branch and tag pages map SHAs and follow numeric pages, not response URLs", async () => {
  const network = mock({
    [`${gh}/branches?per_page=100&page=1`]: Response.json([{ name: "feature/a", commit: { sha: "abc" } }], { headers: { link: '<https://evil.test/?page=2>; rel="next"' } }),
    [`${gh}/branches?per_page=100&page=2`]: [],
    [`${gl}/repository/tags?per_page=100&page=3`]: Response.json([{ name: "v/1", commit: { id: "def" } }], { headers: { "x-next-page": "4" } }),
  });
  const client = createRepositoryClient(github, network);
  assert.deepEqual(await client.listRefs("branch"), { items: [{ name: "feature/a", type: "branch", sha: "abc" }], nextPage: 2 });
  assert.equal((await client.listRefs("branch", { page: 2 })).nextPage, null);
  assert.deepEqual(await createRepositoryClient(gitlab, network).listRefs("tag", { page: 3 }), { items: [{ name: "v/1", type: "tag", sha: "def" }], nextPage: 4 });
});

test("GitHub traverses directory SHA trees and reports submodules", async () => {
  const client = createRepositoryClient(github, mock({
    [`${gh}/git/trees/feature%2Fa`]: { tree: [{ path: "src", type: "tree", sha: "dir" }] },
    [`${gh}/git/trees/dir`]: { tree: [
      { path: "a #?.bin", type: "blob", sha: "file", size: 4 },
      { path: "nested", type: "tree", sha: "nested" },
      { path: "module", type: "commit", sha: "module" },
    ] },
  }));
  assert.deepEqual(await client.listTree("feature/a", "src"), [
    { name: "a #?.bin", path: "src/a #?.bin", type: "file", sha: "file", size: 4 },
    { name: "nested", path: "src/nested", type: "folder", sha: "nested", children: [] },
    { name: "module", path: "src/module", type: "submodule", sha: "module" },
  ]);
});

test("GitLab directory and recursive searches consume every page without contents", async () => {
  for (const recursive of [false, true]) {
    const query = `&ref=feature%2Fa${recursive ? "&recursive=true" : ""}&path=src`;
    const rows = Array.from({ length: 100 }, (_, index) => ({ name: `f${index}`, path: `src/f${index}`, type: "blob", id: String(index) }));
    const network = mock({
      [`${gl}/repository/tree?per_page=100&page=1${query}`]: rows,
      [`${gl}/repository/tree?per_page=100&page=2${query}`]: [{ name: "last", path: "src/last", type: "blob", id: "last" }],
    });
    const client = createRepositoryClient(gitlab, network);
    const items = recursive ? await client.listPaths("feature/a", { path: "src" }) : await client.listTree("feature/a", "src");
    assert.equal(items.at(-1).path, "src/last");
    assert.equal(items.length, 101);
  }
});

test("GitHub recursive paths filter folders and fail explicitly for truncated trees", async () => {
  const url = `${gh}/git/trees/main?recursive=1`;
  const client = createRepositoryClient(github, mock({ [url]: { tree: [
    { path: "src", type: "tree" }, { path: "src/a", type: "blob", sha: "a", size: 2 }, { path: "other", type: "blob", sha: "b" },
  ] } }));
  assert.deepEqual(await client.listPaths("main", { path: "src" }), [{ name: "a", path: "src/a", type: "file", sha: "a", size: 2 }]);
  await assert.rejects(createRepositoryClient(github, mock({ [url]: { tree: [], truncated: true } })).listPaths("main"), /截断/);
  await assert.rejects(createRepositoryClient(github, mock({ [`${gh}/git/trees/main`]: { tree: [], truncated: true } })).listTree("main"), /截断/);
});

test("binary downloads preserve bytes and encode refs and filenames", async () => {
  const bytes = new Uint8Array([0, 255, 128, 13, 10]);
  for (const [context, url] of [
    [github, `${gh}/contents/src/a%20%23%3F.bin?ref=feature%2Fa`],
    [gitlab, `${gl}/repository/files/src%2Fa%20%23%3F.bin/raw?ref=feature%2Fa`],
  ]) {
    const network = mock({ [url]: new Response(bytes) });
    const client = createRepositoryClient(context, network);
    assert.deepEqual(new Uint8Array(await (await client.downloadFile("feature/a", "src/a #?.bin")).arrayBuffer()), bytes);
    assert.match(client.buildFileUrl("feature/a", "src/a #?.bin"), /feature%2Fa\/src\/a%20%23%3F.bin$/);
    assert.match(client.buildRawUrl("feature/a", "src/a #?.bin"), /raw\/feature%2Fa\/src\/a%20%23%3F.bin$/);
    if (context.provider === "GitHub") assert.equal(network.calls[0].options.headers.Accept, "application/vnd.github.raw+json");
    assert.throws(() => client.buildFileUrl("main", "../secret"), /无效/);
  }
});

test("HTTP failures, rate guidance and network failures are explicit", async () => {
  for (const status of [401, 403, 404, 429, 500]) {
    const client = createRepositoryClient(github, mock({ [gh]: new Response("", { status, headers: { "retry-after": "60" } }) }));
    await assert.rejects(client.getRepository(), (error) => error.status === status && error.message.includes(String(status)) && error.message.includes("60"));
  }
  await assert.rejects(createRepositoryClient(github, mock({ [gh]: new TypeError("offline") })).getRepository(), /网络/);
});

test("aborted work never issues fetch", async () => {
  const controller = new AbortController();
  controller.abort();
  const network = mock({});
  await assert.rejects(createRepositoryClient(github, network).getRepository({ signal: controller.signal }), { name: "AbortError" });
  assert.equal(network.calls.length, 0);
});

test("location uses longest matching slash branch/tag and root avoids refs requests", async () => {
  const network = mock({
    [`${gh}/git/matching-refs/heads/feature?per_page=100&page=1`]: [{ ref: "refs/heads/feature/a", object: { type: "commit", sha: "branch-sha" } }, { ref: "refs/heads/feature", object: { type: "commit", sha: "base-sha" } }],
    [`${gh}/git/matching-refs/tags/feature?per_page=100&page=1`]: [{ ref: "refs/tags/feature/a/release", object: { type: "commit", sha: "tag-sha" } }],
  });
  const client = createRepositoryClient(github, network);
  const metadata = { defaultRef: "main", empty: false };
  assert.deepEqual(await client.resolveLocation({ ...metadata, defaultSha: "default-sha" }), { ref: "main", kind: "branch", path: "", sha: "default-sha" });
  assert.equal(network.calls.length, 0);
  assert.deepEqual(await client.resolveLocation(metadata, { ...github, ref: "feature", filePath: "a/release/src/a.js" }), { ref: "feature/a/release", kind: "tag", path: "src/a.js", sha: "tag-sha" });
});

test("GitLab location search and commit routes preserve kind, failure stays explicit", async () => {
  const network = mock({
    [`${gl}/repository/branches?search=%5Efeature&per_page=100&page=1`]: [{ name: "feature/a", commit: { id: "branch-sha" } }],
    [`${gl}/repository/tags?search=%5Efeature&per_page=100&page=1`]: [],
    [`${gl}/repository/branches?search=%5Eabcdef1&per_page=100&page=1`]: [],
    [`${gl}/repository/tags?search=%5Eabcdef1&per_page=100&page=1`]: [],
    [`${gl}/repository/commits/abcdef1`]: { id: "abcdef123" },
  });
  const client = createRepositoryClient(gitlab, network);
  assert.deepEqual(await client.resolveLocation({}, { ...gitlab, ref: "feature", filePath: "a/test" }), { ref: "feature/a", kind: "branch", path: "test", sha: "branch-sha" });
  assert.deepEqual(await client.resolveLocation({}, { ...gitlab, ref: "abcdef1", filePath: "file" }), { ref: "abcdef1", kind: "commit", path: "file", sha: "abcdef123" });
  await assert.rejects(client.resolveLocation({}, { ...gitlab, ref: "feature", filePath: "missing" }), /无法.*解析/);
});

test("annotated tag resolution dereferences commit SHA and rejects same-name ambiguity", async () => {
  const network = mock({
    [`${gh}/git/matching-refs/heads/release?per_page=100&page=1`]: [],
    [`${gh}/git/matching-refs/tags/release?per_page=100&page=1`]: [{ ref: "refs/tags/release", object: { type: "tag", sha: "tag-object" } }],
    [`${gh}/git/tags/tag-object`]: { object: { type: "commit", sha: "commit-sha" } },
  });
  assert.deepEqual(await createRepositoryClient(github, network).resolveLocation({}, { ...github, ref: "release", filePath: "a" }), {
    ref: "release", kind: "tag", path: "a", sha: "commit-sha",
  });
  const ambiguous = mock({
    [`${gh}/git/matching-refs/heads/release?per_page=100&page=1`]: [{ ref: "refs/heads/release", object: { type: "commit", sha: "branch-sha" } }],
    [`${gh}/git/matching-refs/tags/release?per_page=100&page=1`]: [{ ref: "refs/tags/release", object: { type: "commit", sha: "tag-sha" } }],
  });
  await assert.rejects(createRepositoryClient(github, ambiguous).resolveLocation({}, { ...github, ref: "release" }), /同名/);
});

test("exported resolver uses the same safe request contract", async () => {
  assert.deepEqual(await resolveLocation({ defaultRef: "main", defaultSha: "sha" }, github), { ref: "main", kind: "branch", path: "", sha: "sha" });
});
