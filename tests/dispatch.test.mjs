import { test } from "node:test";
import assert from "node:assert/strict";
import { createGitHubService } from "../lib/github.ts";
import { workflowInputs, validateInputs } from "../lib/workflow-inputs.ts";
import { readRequestBody, InvalidRequestBodyError, RequestBodyTooLargeError } from "../lib/request-body.ts";

const yaml = `
on:
  workflow_dispatch:
    inputs:
      target:
        description: Target
        required: true
        type: choice
        options: [staging, production]
      force:
        type: boolean
        default: false
      count:
        type: number
`;
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

test("workflow dispatch schema handles supported syntax and validates supplied inputs", () => {
  const schema = workflowInputs(yaml);
  assert.equal(schema.length, 3);
  assert.equal(schema[1].defaultValue, "false");
  assert.deepEqual({ ...validateInputs(schema, { target: "staging", force: "false", count: "3.5" }) }, { target: "staging", force: "false", count: "3.5" });
  for (const invalid of [{}, { target: "unknown" }, { target: "staging", force: "yes" }, { target: "staging", count: "NaN" }, { target: "staging", extra: "x" }]) {
    assert.throws(() => validateInputs(schema, invalid));
  }
  const optionalString = workflowInputs("on:\n  workflow_dispatch:\n    inputs:\n      name:\n        type: string\n        default: existing\n");
  assert.deepEqual({ ...validateInputs(optionalString, { name: "" }) }, { name: "" });
  assert.deepEqual({ ...validateInputs(optionalString, {}) }, {});
  const inputsYaml = (count) => `on:\n  workflow_dispatch:\n    inputs:\n${Array.from({ length: count }, (_, i) => `      input_${i}:\n        type: string\n`).join("")}`;
  assert.equal(workflowInputs(inputsYaml(25)).length, 25);
  assert.throws(() => workflowInputs(inputsYaml(26)));
  assert.deepEqual(workflowInputs("on: [push, workflow_dispatch]"), []);
  assert.deepEqual(workflowInputs("on:\n  workflow_dispatch:\n"), []);
  assert.equal(workflowInputs("on: push"), null);
  assert.throws(() => workflowInputs("on:\n  workflow_dispatch:\n    inputs:\n      x:\n        type: unexpected"));
  assert.throws(() => workflowInputs("on: ["));
});

test("request bodies are bounded while streaming and reject invalid UTF-8", async () => {
  const exact = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode("é")); controller.close(); } });
  assert.equal(await readRequestBody(exact, 2), "é");
  let cancelled = false;
  const oversized = new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(4)); controller.enqueue(new Uint8Array(4)); },
    cancel() { cancelled = true; },
  });
  await assert.rejects(() => readRequestBody(oversized, 5), RequestBodyTooLargeError);
  assert.equal(cancelled, true);
  const invalid = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array([0xff])); controller.close(); } });
  await assert.rejects(() => readRequestBody(invalid, 10), InvalidRequestBodyError);
});

function fixture({ actions = "write", push = true, source = yaml, networkFailure = false, malformedResponse = false } = {}) {
  const requests = [];
  const service = createGitHubService("example-token", async (input, options) => {
    const url = new URL(input);
    requests.push({ path: url.pathname, query: url.searchParams, options });
    if (url.pathname === "/user/installations") return json({ installations: [{ id: 1, permissions: { actions } }] });
    if (url.pathname === "/user/installations/1/repositories") return json({ repositories: [{ id: 1, name: "repo", full_name: "owner/repo", owner: { login: "owner" }, permissions: { pull: true, push } }] });
    if (url.pathname.endsWith("/branches")) return json([{ name: "main" }, { name: "release/1" }]);
    if (url.pathname.endsWith("/actions/workflows/7")) return json({ id: 7, name: "Deploy", path: ".github/workflows/deploy.yml", state: "active" });
    if (url.pathname.endsWith("/contents/.github/workflows/deploy.yml")) return json({ encoding: "base64", content: Buffer.from(source).toString("base64"), size: source.length });
    if (url.pathname.endsWith("/dispatches")) {
      if (networkFailure) throw new Error("network failure");
      if (malformedResponse) return new Response("not JSON", { status: 200 });
      return new Response(null, { status: 204 });
    }
    if (url.pathname.endsWith("/jobs")) return json({ jobs: [{ id: 10, name: "build", status: "completed", conclusion: "success", steps: [] }] });
    if (url.pathname.endsWith("/artifacts")) return json({ artifacts: [{ id: 20, name: "output", expired: false, size_in_bytes: 12 }] });
    throw new Error(`unexpected request ${url.pathname}`);
  });
  return { service, requests };
}

test("dispatch rechecks installation and user write permissions, branch, schema and sends exactly one request", async () => {
  const { service, requests } = fixture();
  await service.dispatch(1, 7, "release/1", { target: "staging", force: "false" });
  const post = requests.filter((request) => request.path.endsWith("/dispatches"));
  assert.equal(post.length, 1);
  assert.deepEqual(JSON.parse(post[0].options.body), { ref: "release/1", inputs: { target: "staging", force: "false" } });
  assert.equal(requests.find((request) => request.path.includes("/contents/")).query.get("ref"), "release/1");
  for (const permissions of [{ actions: "read" }, { push: false }]) {
    const denied = fixture(permissions);
    await assert.rejects(() => denied.service.dispatch(1, 7, "main", { target: "staging" }), (error) => error.kind === "authorization");
    assert.equal(denied.requests.some((request) => request.path.endsWith("/dispatches")), false);
  }
  for (const [ref, inputs] of [["deleted", { target: "staging" }], ["main", { target: "invalid" }]]) {
    const denied = fixture();
    await assert.rejects(() => denied.service.dispatch(1, 7, ref, inputs));
    assert.equal(denied.requests.some((request) => request.path.endsWith("/dispatches")), false);
  }
  const missing = fixture({ source: "on: push" });
  await assert.rejects(() => missing.service.dispatch(1, 7, "main", {}), (error) => error.kind === "authorization");
});

test("a lost dispatch response remains uncertain and is never retried", async () => {
  for (const scenario of [{ networkFailure: true }, { malformedResponse: true }]) {
    const { service, requests } = fixture(scenario);
    await assert.rejects(() => service.dispatch(1, 7, "main", { target: "staging" }), (error) => error.kind === "uncertain");
    assert.equal(requests.filter((request) => request.path.endsWith("/dispatches")).length, 1);
  }
});

test("jobs and artifacts recheck repository access", async () => {
  const { service, requests } = fixture();
  assert.equal((await service.listJobs(1, 99))[0].name, "build");
  assert.equal((await service.listArtifacts(1, 99))[0].name, "output");
  assert.equal(requests.filter((request) => request.path === "/user/installations").length, 2);
  await assert.rejects(() => service.listJobs(1, -1), (error) => error.kind === "authorization");
});
