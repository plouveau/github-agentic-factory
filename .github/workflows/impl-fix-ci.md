---
name: "Factory: Fix CI"
description: Fix CI failures on a factory draft PR using the native push-to-pull-request-branch safe-output and re-trigger impl-ci.
intent: Diagnose and repair failing CI checks (lint, typecheck, build, or tests) on a factory PR without exceeding two automatic retries.
on:
  workflow_dispatch:
    inputs:
      pipeline_id:
        description: "Identifiant unique du pipeline"
        required: true
        type: string
      base_ref:
        description: "Branche de base cible"
        required: true
        default: "main"
        type: string
      branch_name:
        description: "Nom de branche factory/..."
        required: true
        type: string
      pr_number:
        description: "Numéro de la Pull Request en draft"
        required: true
        type: string
      plan_run_id:
        description: "Run ID du workflow impl-plan"
        required: true
        type: string
      error_run_id:
        description: "Run ID du workflow impl-ci en échec"
        required: true
        type: string
      ci_attempt:
        description: "Numéro de tentative de correction CI (1 ou 2)"
        required: true
        type: string
      lint_attempt:
        description: "Nombre de corrections lint effectuées (0..2)"
        required: false
        default: "0"
        type: string
      issue_number:
        description: "Numéro d'issue associée (optionnel)"
        required: false
        default: ""
        type: string
  roles: all
  report-blocked-version: false
concurrency:
  job-discriminator: ${{ inputs.pipeline_id }}
permissions:
  contents: read
  actions: read
  pull-requests: read
strict: true
network:
  allowed: []
tools:
  bash: [git, ls, cat, find, grep, npm, node]
  edit: true
steps:
  - name: Download CI error artifact
    uses: actions/download-artifact@v8.0.2
    with:
      name: factory-ci-error
      run-id: ${{ inputs.error_run_id }}
      github-token: ${{ secrets.GITHUB_TOKEN }}
      path: /tmp/gh-aw/agent/factory-ci-error
  - name: Download implementation plan
    continue-on-error: true
    uses: actions/download-artifact@v8.0.2
    with:
      name: factory-plan
      run-id: ${{ inputs.plan_run_id }}
      github-token: ${{ secrets.GITHUB_TOKEN }}
      path: /tmp/gh-aw/agent/factory-plan
  - name: Setup Node.js
    uses: actions/setup-node@v7.2.0
    with:
      node-version: 22
      cache: npm
  - name: Install dependencies from trusted base ref
    run: npm ci --ignore-scripts
  - name: Checkout target factory PR branch
    shell: bash
    env:
      BRANCH_NAME: ${{ inputs.branch_name }}
      GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
    run: |
      set -euo pipefail
      if [[ ! "$BRANCH_NAME" =~ ^factory/[a-z0-9][a-z0-9._/-]{1,80}$ ]]; then
        echo "::error::Invalid branch name '$BRANCH_NAME'."
        exit 1
      fi
      git -c url."https://x-access-token:${GH_TOKEN}@github.com/".insteadOf="https://github.com/" fetch --depth=1 origin "$BRANCH_NAME"
      git checkout -B "$BRANCH_NAME" FETCH_HEAD
safe-outputs:
  report-failure-as-issue: false
  threat-detection:
    continue-on-error: false
    report-as-issue: false
  push-to-pull-request-branch:
    target: ${{ inputs.pr_number }}
    max: 1
jobs:
  dispatch_ci:
    needs: [safe_outputs]
    if: ${{ needs.safe_outputs.result == 'success' }}
    runs-on: ubuntu-latest
    permissions:
      actions: write
    env:
      GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
      PIPELINE_ID: ${{ inputs.pipeline_id }}
      BASE_REF: ${{ inputs.base_ref }}
      BRANCH_NAME: ${{ inputs.branch_name }}
      PR_NUMBER: ${{ inputs.pr_number }}
      PLAN_RUN_ID: ${{ inputs.plan_run_id }}
      CI_ATTEMPT: ${{ inputs.ci_attempt }}
      LINT_ATTEMPT: ${{ inputs.lint_attempt }}
      ISSUE_NUMBER: ${{ inputs.issue_number }}
    steps:
      - name: Re-trigger deterministic CI after safe-output push
        shell: bash
        run: |
          set -euo pipefail
          gh workflow run impl-ci.yml \
            --ref "$BASE_REF" \
            -f "pipeline_id=$PIPELINE_ID" \
            -f "base_ref=$BASE_REF" \
            -f "branch_name=$BRANCH_NAME" \
            -f "pr_number=$PR_NUMBER" \
            -f "plan_run_id=$PLAN_RUN_ID" \
            -f "ci_attempt=$CI_ATTEMPT" \
            -f "lint_attempt=$LINT_ATTEMPT" \
            -f "issue_number=$ISSUE_NUMBER"
---

# Fix CI failures on the draft Pull Request

Diagnose and fix the failing CI checks on PR #${{ inputs.pr_number }} (branch `${{ inputs.branch_name }}`, attempt `${{ inputs.ci_attempt }}/2`), verify locally, and push your fix using the native `push_to_pull_request_branch` safe output.

## Pipeline context

- Pipeline ID: `${{ inputs.pipeline_id }}`
- Pull Request: `#${{ inputs.pr_number }}`
- Branch: `${{ inputs.branch_name }}`
- CI fix attempt: `${{ inputs.ci_attempt }}/2`
- CI error log: `/tmp/gh-aw/agent/factory-ci-error/ci-error.log`
- Plan reference (optional): `/tmp/gh-aw/agent/factory-plan/factory-plan.md`

## Instructions

1. Read `/tmp/gh-aw/agent/factory-ci-error/ci-error.log` (and `/tmp/gh-aw/agent/factory-plan/factory-plan.md` if present) to understand every failing check (`lint`, `typecheck`, `build`, `tests`).
2. Fix the root causes cleanly while preserving the intended implementation and existing test expectations. Do not disable checks or weaken tests to hide failures.
3. Run all verification commands locally to confirm everything passes before pushing:
   - `npm run lint`
   - `npm run typecheck`
   - `npm run build`
   - `node --test tests/*.test.mjs`
4. Do NOT run `git push` manually; instead invoke the safe output `push_to_pull_request_branch` with commit message `fix(ci): resolve CI failures (attempt ${{ inputs.ci_attempt }}/2)`.
5. Do not dispatch any workflow manually — the deterministic `dispatch_ci` job automatically re-triggers `impl-ci.yml` once `push_to_pull_request_branch` completes.
