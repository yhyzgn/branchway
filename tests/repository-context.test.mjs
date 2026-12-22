import test from "node:test";
import assert from "node:assert/strict";
import { parseRepositoryContext } from "../extension/shared/repository-context.mjs";

test("recognizes a GitHub repository root", () => {
  assert.deepEqual(parseRepositoryContext("https://github.com/microsoft/vscode"), {
    status: "supported",
    provider: "GitHub",
    host: "github.com",
    repositoryPath: "microsoft/vscode",
    ref: null,
    view: "repository",
    filePath: "",
  });
});

test("recognizes a GitHub file path and decodes path characters", () => {
  assert.deepEqual(parseRepositoryContext("https://github.com/owner/repo/blob/main/src/my%20file.ts"), {
    status: "supported",
    provider: "GitHub",
    host: "github.com",
    repositoryPath: "owner/repo",
    ref: "main",
    view: "blob",
    filePath: "src/my file.ts",
  });
});

test("recognizes nested GitLab namespaces and tree paths", () => {
  assert.deepEqual(parseRepositoryContext("https://gitlab.com/group/subgroup/project/-/tree/develop/app/models"), {
    status: "supported",
    provider: "GitLab",
    host: "gitlab.com",
    repositoryPath: "group/subgroup/project",
    ref: "develop",
    view: "tree",
    filePath: "app/models",
  });
});

test("does not mistake another page for a file path", () => {
  assert.deepEqual(parseRepositoryContext("https://github.com/owner/repo/issues/42"), {
    status: "supported",
    provider: "GitHub",
    host: "github.com",
    repositoryPath: "owner/repo",
    ref: null,
    view: "repository",
    filePath: "",
  });
});

test("rejects URLs outside the supported HTTPS hosts", () => {
  assert.equal(parseRepositoryContext("http://github.com/owner/repo").reason, "unsupported-protocol");
  assert.equal(parseRepositoryContext("https://github.enterprise.test/owner/repo").reason, "unsupported-host");
  assert.equal(parseRepositoryContext("https://github.com/login").reason, "not-a-repository");
  assert.equal(parseRepositoryContext("https://gitlab.com/users/sign_in").reason, "not-a-repository");
  assert.equal(parseRepositoryContext("https://gitlab.com/group").reason, "not-a-repository");
});

test("recognizes a configured self-managed GitLab host only when explicitly supplied", () => {
  const url = "https://gitlab.company.test/group/subgroup/project/-/tree/main/app";
  assert.equal(parseRepositoryContext(url).reason, "unsupported-host");
  assert.deepEqual(parseRepositoryContext(url, { gitlabHosts: ["gitlab.company.test"] }), {
    status: "supported", provider: "GitLab", host: "gitlab.company.test", repositoryPath: "group/subgroup/project",
    ref: "main", view: "tree", filePath: "app",
  });
  assert.equal(parseRepositoryContext("https://gitlab.company.test:8443/group/project", { gitlabHosts: ["gitlab.company.test"] }).reason, "unsupported-host");
});

test("recognizes encoded branch separators only inside the reference", () => {
  for (const url of ["https://github.com/owner/repo/blob/release%2F1.0/src/main.js", "https://gitlab.com/group/project/-/blob/release%2F1.0/src/main.js"]) {
    const context = parseRepositoryContext(url);
    assert.equal(context.ref, "release/1.0");
    assert.equal(context.filePath, "src/main.js");
  }
  assert.equal(parseRepositoryContext("https://github.com/owner%2Frepo/project").reason, "invalid-path");
  assert.equal(parseRepositoryContext("https://gitlab.com/group/project/-/blob/..%2Fmain/file").reason, "invalid-path");
});

test("rejects malformed and encoded path separators", () => {
  assert.equal(parseRepositoryContext("not a URL").reason, "invalid-url");
  assert.equal(parseRepositoryContext("https://github.com/owner/repo/blob/main/a%2Fb").reason, "invalid-path");
});
