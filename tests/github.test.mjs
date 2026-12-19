import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createGitHubService } from "../lib/github.ts";
import { createAttempt, verifyAttempt, createSession, getSession, deleteSession } from "../lib/session.ts";
import { getConfig } from "../lib/config.ts";

const repo = (id, pull = true) => ({ id, name: `repo-${id}`, full_name: `owner/repo-${id}`, owner: { login: "owner" }, permissions: { pull } });
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });

test("OAuth attempt is bound to an authenticated, expiring cookie and uses PKCE", (t) => {
  const { state, challenge, cookie } = createAttempt();
  assert.equal(verifyAttempt(state, "x".repeat(43)), null);
  assert.equal(verifyAttempt("é".repeat(43), cookie), null);
  assert.equal(verifyAttempt("x".repeat(43), cookie), null);
  const [payload, signature] = cookie.split(".");
  assert.equal(verifyAttempt(state, `${payload}.${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`), null);
  const verifier = verifyAttempt(state, cookie);
  assert.ok(verifier);
  assert.equal(challenge, createHash("sha256").update(verifier).digest("base64url"));
  const now = Date.now();
  t.mock.method(Date, "now", () => now + 601000);
  assert.equal(verifyAttempt(state, cookie), null);
});

test("unclaimed OAuth attempts cannot exhaust server-side attempt storage", () => {
  for (let i = 0; i < 10001; i++) createAttempt();
  const { state, cookie } = createAttempt();
  assert.ok(verifyAttempt(state, cookie));
});

test("sessions expire, are opaque and can be removed", async () => {
  const session = createSession("example-token", 0.02);
  assert.notEqual(session.id, "example-token");
  assert.equal(getSession(session.id)?.token, "example-token");
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(getSession(session.id), null);
  const another = createSession("example-token");
  deleteSession(another.id);
  assert.equal(getSession(another.id), null);
  assert.throws(() => createSession("example-token", 0));
});

test("configuration requires a safe origin", () => {
  const before = { ...process.env };
  try {
    process.env.GITHUB_CLIENT_ID = "client";
    process.env.GITHUB_CLIENT_SECRET = "secret";
    process.env.NODE_ENV = "development";
    process.env.APP_URL = "http://localhost:3000";
    assert.equal(getConfig()?.secure, false);
    process.env.APP_URL = "http://example.com";
    assert.equal(getConfig(), null);
    process.env.APP_URL = "https://example.com/path";
    assert.equal(getConfig(), null);
    process.env.APP_URL = "https://example.com";
    assert.equal(getConfig()?.secure, true);
    process.env.NODE_ENV = "production";
    process.env.APP_URL = "http://localhost:3000";
    assert.equal(getConfig(), null);
  } finally {
    process.env = before;
  }
});

test("only installed repositories with effective read permission are returned, including paginated results", async () => {
  const requests = [];
  const service = createGitHubService("example-token", async (input, options) => {
    const url = new URL(input);
    requests.push(url.pathname);
    assert.equal(options.headers.Authorization, "Bearer example-token");
    if (url.pathname === "/user/installations") return json({ installations: [
      { id: 1, permissions: { actions: "read" } },
      { id: 2, permissions: { actions: "none" } },
    ] });
    if (url.pathname === "/user/installations/1/repositories") {
      return json({ repositories: url.searchParams.get("page") === "1" ? Array.from({ length: 100 }, (_, i) => repo(i + 1)) : [repo(101), repo(102, false)] });
    }
    throw new Error(`unexpected request ${url.pathname}`);
  });
  const repositories = await service.listRepositories();
  assert.equal(repositories.length, 101);
  assert.equal(repositories.some((item) => item.id === 102), false);
  assert.equal(requests.includes("/user/installations/2/repositories"), false);
});

test("each workflow and run operation rechecks repository access", async () => {
  let allowed = true;
  let actionRequests = 0;
  const service = createGitHubService("example-token", async (input) => {
    const url = new URL(input);
    if (url.pathname === "/user/installations") return json({ installations: [{ id: 1, permissions: { actions: "read" } }] });
    if (url.pathname === "/user/installations/1/repositories") return json({ repositories: allowed ? [repo(1)] : [] });
    actionRequests++;
    if (url.pathname.endsWith("/workflows")) return json({ workflows: [{ id: 5, name: "CI", path: ".github/workflows/ci.yml", state: "active" }] });
    if (url.pathname.endsWith("/runs/9")) return json({ id: 9, name: "CI", status: "completed", conclusion: "success", created_at: "2026-01-01" });
    return json({ workflow_runs: [] });
  });
  assert.equal((await service.listWorkflows(1))[0].name, "CI");
  assert.equal((await service.listRuns(1)).length, 0);
  assert.equal((await service.getRun(1, 9)).conclusion, "success");
  allowed = false;
  for (const operation of [() => service.listWorkflows(1), () => service.listRuns(1), () => service.getRun(1, 9)]) {
    await assert.rejects(operation, (error) => error.kind === "authorization");
  }
  assert.equal(actionRequests, 3);
});

test("GitHub errors are explicit and never include the token", async () => {
  for (const [status, kind] of [[401, "authentication"], [403, "authorization"], [404, "authorization"], [500, "unavailable"]]) {
    const service = createGitHubService("example-token", async () => json({}, status));
    await assert.rejects(() => service.getUser(), (error) => error.kind === kind && !error.message.includes("example-token"));
  }
  const limited = createGitHubService("example-token", async () => json({}, 403, { "x-ratelimit-remaining": "0" }));
  await assert.rejects(() => limited.getUser(), (error) => error.kind === "unavailable");
  const secondary = createGitHubService("example-token", async () => json({}, 403, { "retry-after": "60", "x-ratelimit-remaining": "123" }));
  await assert.rejects(() => secondary.getUser(), (error) => error.kind === "unavailable");
});

test("pagination accepts exactly 10000 items but rejects a larger list", async () => {
  for (const total of [10000, 10001]) {
    let pages = 0;
    const service = createGitHubService("example-token", async () => {
      pages++;
      return json({ total_count: total, installations: Array.from({ length: 100 }, (_, id) => ({ id, permissions: {} })) });
    });
    if (total === 10000) assert.deepEqual(await service.listRepositories(), []);
    else await assert.rejects(() => service.listRepositories(), (error) => error.kind === "unavailable");
    assert.equal(pages, 100);
  }
});
