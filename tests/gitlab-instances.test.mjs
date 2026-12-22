import test from "node:test";
import assert from "node:assert/strict";
import { normalizeGitLabInstance, normalizeGitLabApplicationId, permissionPatternForGitLab } from "../extension/shared/gitlab-instances.mjs";

test("instance settings normalize HTTPS origins and preserve separate ports", () => {
  assert.deepEqual(normalizeGitLabInstance(" https://GitLab.Company.test/ "), {
    origin: "https://gitlab.company.test", host: "gitlab.company.test", hostname: "gitlab.company.test",
  });
  const instance = normalizeGitLabInstance("https://gitlab.company.test:8443");
  assert.equal(instance.host, "gitlab.company.test:8443");
  assert.equal(permissionPatternForGitLab(instance), "https://gitlab.company.test/*");
  assert.equal(normalizeGitLabApplicationId(" public-app-id "), "public-app-id");
});

test("invalid addresses and IDs never become instance settings", () => {
  for (const value of [undefined, "", "not a URL", "http://gitlab.company.test", "https://user:pass@gitlab.company.test", "https://gitlab.company.test/gitlab", "https://gitlab.company.test/?query=1", "https://gitlab.company.test/#fragment", "https://gitlab.com", "https://github.com", "https://api.github.com"]) {
    assert.throws(() => normalizeGitLabInstance(value), Error);
  }
  for (const value of [undefined, "", "two words", "a".repeat(201)]) assert.throws(() => normalizeGitLabApplicationId(value), /Application ID/);
});
