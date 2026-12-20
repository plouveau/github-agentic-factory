import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildWorkflowMermaid,
  parseWorkflowDefinition,
  sanitizeMermaidLabel,
  shouldShowStepsByDefault,
} from "../lib/workflow-parser.ts";
import { createGitHubService } from "../lib/github.ts";

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });

test("parses repository lint.yml triggers, concurrency, job and steps into Mermaid", () => {
  const source = readFileSync(".github/workflows/lint.yml", "utf8");
  const parsed = parseWorkflowDefinition(source);
  assert.equal(parsed.name, "Lint");
  assert.equal(parsed.triggers.length, 1);
  assert.equal(parsed.triggers[0].event, "pull_request");
  assert.deepEqual(parsed.triggers[0].types, ["opened", "synchronize", "reopened"]);
  assert.equal(parsed.triggers[0].summary, "PR ouverte, PR mise à jour, PR réouverte");
  assert.equal(parsed.concurrency?.cancelInProgress, true);
  assert.equal(parsed.jobs.length, 1);
  assert.equal(parsed.jobs[0].steps.length, 4);
  assert.equal(shouldShowStepsByDefault(parsed), true);

  const detailed = buildWorkflowMermaid(parsed, { includeSteps: true });
  assert.match(detailed, /^flowchart LR/);
  assert.match(detailed, /PR ouverte, PR mise à jour, PR réouverte/);
  assert.match(detailed, /subgraph SG_J0/);
  assert.match(detailed, /npm run lint/);
});

test("parses agentic issue-triage.lock.yml with DAG dependencies, conditions and agentic metadata", () => {
  const source = readFileSync(".github/workflows/issue-triage.lock.yml", "utf8");
  const parsed = parseWorkflowDefinition(source);
  assert.equal(parsed.name, "Issue Triage");
  assert.equal(parsed.triggers.length, 1);
  assert.equal(parsed.triggers[0].event, "issues");
  assert.equal(parsed.triggers[0].summary, "Issue ouverte");
  assert.equal(parsed.agentic?.agentId, "copilot");
  assert.ok(parsed.agentic?.mcpTools.includes("add_labels"));
  assert.ok(parsed.jobs.length >= 5);
  const safeOutputs = parsed.jobs.find((job) => job.id === "safe_outputs");
  assert.ok(safeOutputs);
  assert.ok(safeOutputs.needs.includes("agent"));
  assert.ok(safeOutputs.condition);
  assert.equal(shouldShowStepsByDefault(parsed), false);

  const mermaid = buildWorkflowMermaid(parsed, { includeSteps: false });
  assert.match(mermaid, /Issue ouverte/);
  assert.match(mermaid, /-\.->\|si condition\|/);
});

test("sanitizes unsafe characters in Mermaid labels and handles schedule/push/dispatch triggers", () => {
  assert.equal(sanitizeMermaidLabel('Test "quoted" [node] <script>; `x`'), "Test quoted node script x");
  const yaml = `
name: Release "v2"
on:
  push:
    branches: [main]
    paths: ["app/**"]
  schedule:
    - cron: "0 6 * * 1"
  workflow_dispatch:
    inputs:
      env:
        type: choice
        options: [staging, prod]
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Build <app>
        run: npm run build
  deploy:
    needs: build
    if: github.ref == 'refs/heads/main'
    environment: production
    runs-on: ubuntu-latest
    steps:
      - run: echo deploy
`;
  const parsed = parseWorkflowDefinition(yaml);
  assert.equal(parsed.hasManualDispatch, true);
  assert.equal(parsed.triggers.length, 3);
  assert.ok(parsed.triggers[0].summary.includes("branches : main"));
  assert.ok(parsed.triggers[1].summary.includes("0 6 * * 1"));
  assert.ok(parsed.triggers[2].summary.includes("Déclenchement manuel"));
  const diagram = buildWorkflowMermaid(parsed, { direction: "TD", includeSteps: false });
  assert.match(diagram, /^flowchart TD/);
  assert.equal(diagram.includes("<script>"), false);
});

test("downloadArtifact rechecks repo access, blocks expired artifacts and never forwards GitHub token on redirect", async () => {
  const seen = [];
  const service = createGitHubService("secret-token", async (input, options) => {
    const url = new URL(input);
    seen.push({ url: url.toString(), auth: options?.headers?.Authorization ?? null });
    if (url.pathname === "/user/installations") return json({ installations: [{ id: 1, permissions: { actions: "read" } }] });
    if (url.pathname === "/user/installations/1/repositories") {
      return json({ repositories: [{ id: 1, name: "repo", full_name: "owner/repo", default_branch: "main", owner: { login: "owner" }, permissions: { pull: true } }] });
    }
    if (url.pathname.endsWith("/actions/artifacts/55")) {
      return json({ id: 55, name: "build-output", expired: false, size_in_bytes: 4 });
    }
    if (url.pathname.endsWith("/actions/artifacts/56")) {
      return json({ id: 56, name: "old-output", expired: true, size_in_bytes: 4 });
    }
    if (url.pathname.endsWith("/actions/artifacts/55/zip")) {
      return new Response(null, { status: 302, headers: { location: "https://storage.example.test/archive.zip" } });
    }
    if (url.hostname === "storage.example.test") {
      return new Response("PK\x03\x04", { status: 200, headers: { "content-length": "4" } });
    }
    throw new Error(`unexpected request ${url.toString()}`);
  });

  const download = await service.downloadArtifact(1, 55);
  assert.equal(download.name, "build-output");
  assert.equal(download.contentLength, "4");
  const blobRequest = seen.find((entry) => entry.url === "https://storage.example.test/archive.zip");
  assert.ok(blobRequest);
  assert.equal(blobRequest.auth, null);

  await assert.rejects(() => service.downloadArtifact(1, 56), (error) => error.kind === "unavailable");
  await assert.rejects(() => service.downloadArtifact(1, -1), (error) => error.kind === "authorization");
});

test("getWorkflowSource reads YAML for disabled workflows and handles dynamic workflows gracefully", async () => {
  const sourceYaml = "name: Check\non:\n  issues:\n    types: [opened]\njobs:\n  check:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ok\n";
  const service = createGitHubService("secret-token", async (input) => {
    const url = new URL(input);
    if (url.pathname === "/user/installations") return json({ installations: [{ id: 1, permissions: { actions: "read" } }] });
    if (url.pathname === "/user/installations/1/repositories") {
      return json({ repositories: [{ id: 1, name: "repo", full_name: "owner/repo", default_branch: "main", owner: { login: "owner" }, permissions: { pull: true } }] });
    }
    if (url.pathname.endsWith("/actions/workflows/10")) {
      return json({ id: 10, name: "Check", path: ".github/workflows/check.yml", state: "disabled_manually" });
    }
    if (url.pathname.endsWith("/actions/workflows/11")) {
      return json({ id: 11, name: "Pages", path: "dynamic/pages/pages-build-deployment", state: "active" });
    }
    if (url.pathname.endsWith("/contents/.github/workflows/check.yml")) {
      return json({ encoding: "base64", content: Buffer.from(sourceYaml).toString("base64"), size: sourceYaml.length });
    }
    throw new Error(`unexpected request ${url.pathname}`);
  });

  const disabled = await service.getWorkflowSource(1, 10);
  assert.equal(disabled.source, sourceYaml);
  const dynamicWf = await service.getWorkflowSource(1, 11);
  assert.equal(dynamicWf.source, null);
  assert.ok(dynamicWf.reason);
});

test("getWorkflowSource distinguishes missing file (404) from missing installation Contents permission", async () => {
  const mkService = ({ contents, fileStatus }) =>
    createGitHubService("secret-token", async (input) => {
      const url = new URL(input);
      if (url.pathname === "/user/installations") {
        return json({ installations: [{ id: 1, permissions: { actions: "read", ...(contents ? { contents } : {}) } }] });
      }
      if (url.pathname === "/user/installations/1/repositories") {
        return json({ repositories: [{ id: 1, name: "repo", full_name: "owner/repo", default_branch: "main", owner: { login: "owner" }, permissions: { pull: true } }] });
      }
      if (url.pathname.endsWith("/actions/workflows/12")) {
        return json({ id: 12, name: "Branch Only", path: ".github/workflows/branch-only.yml", state: "active" });
      }
      if (url.pathname.endsWith("/contents/.github/workflows/branch-only.yml")) {
        return json({ message: "Not Found" }, fileStatus);
      }
      throw new Error(`unexpected request ${url.pathname}`);
    });

  const missingOnBranch = await mkService({ contents: "read", fileStatus: 404 }).getWorkflowSource(1, 12);
  assert.equal(missingOnBranch.source, null);
  assert.match(missingOnBranch.reason, /introuvable/i);

  await assert.rejects(
    () => mkService({ contents: undefined, fileStatus: 403 }).getWorkflowSource(1, 12),
    (error) => error.kind === "authorization" && /approuvez les nouvelles permissions/i.test(error.message),
  );

  await assert.rejects(
    () => mkService({ contents: "read", fileStatus: 403 }).getWorkflowSource(1, 12),
    (error) => error.kind === "authorization" && /HTTP 403/i.test(error.message),
  );
});
