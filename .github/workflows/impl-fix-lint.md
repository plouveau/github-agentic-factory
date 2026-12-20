---
name: "Factory: Fix Lint"
description: Fix Biome lint errors on a factory branch and dispatch impl-publish-branch to push the fix and re-run lint.
intent: Resolve deterministic lint errors reported by impl-lint without altering the intended behavior of the implementation.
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
      plan_run_id:
        description: "Run ID du workflow impl-plan"
        required: true
        type: string
      error_run_id:
        description: "Run ID du workflow impl-lint en échec"
        required: true
        type: string
      lint_attempt:
        description: "Numéro de tentative de correction lint (1 ou 2)"
        required: true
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
strict: true
network:
  allowed: []
tools:
  bash: [git, ls, cat, find, grep, npm, node]
  edit: true
steps:
  - name: Download lint error artifact
    uses: actions/download-artifact@v8.0.2
    with:
      name: factory-lint-error
      run-id: ${{ inputs.error_run_id }}
      github-token: ${{ secrets.GITHUB_TOKEN }}
      path: /tmp/gh-aw/agent/factory-lint-error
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
  - name: Checkout target factory branch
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
post-steps:
  - name: Export lint-fix git patch artifact
    shell: bash
    run: |
      set -euo pipefail
      mkdir -p /tmp/gh-aw/agent
      git add -N .
      git diff --binary HEAD > /tmp/gh-aw/agent/factory-changes.patch
      if [[ ! -s /tmp/gh-aw/agent/factory-changes.patch ]]; then
        echo "::error::No lint fixes were produced by impl-fix-lint."
        exit 1
      fi
  - name: Upload patch artifact
    uses: actions/upload-artifact@v7.0.2
    with:
      name: factory-patch
      path: /tmp/gh-aw/agent/factory-changes.patch
      retention-days: 7
      if-no-files-found: error
safe-outputs:
  report-failure-as-issue: false
  threat-detection:
    continue-on-error: false
    report-as-issue: false
  dispatch-workflow:
    workflows: [impl-publish-branch]
    max: 1
---

# Fix Biome lint errors

Fix the lint errors reported by `impl-lint` on branch `${{ inputs.branch_name }}` (attempt `${{ inputs.lint_attempt }}/2`), verify locally with `npm run lint`, and dispatch `impl-publish-branch` in `sync` mode.

## Pipeline context

- Pipeline ID: `${{ inputs.pipeline_id }}`
- Branch: `${{ inputs.branch_name }}`
- Lint fix attempt: `${{ inputs.lint_attempt }}/2`
- Lint error log: `/tmp/gh-aw/agent/factory-lint-error/lint-error.log`
- Plan reference (optional): `/tmp/gh-aw/agent/factory-plan/factory-plan.md`
- Current run ID (for `patch_run_id`): `${{ github.run_id }}`

## Instructions

1. Read `/tmp/gh-aw/agent/factory-lint-error/lint-error.log` to identify every Biome error and warning (`--error-on-warnings` is enforced).
2. Fix the root causes cleanly in the affected files without disabling lint rules or relaxing `biome.json`.
3. Run `npm run lint` locally in bash to confirm zero errors and zero warnings.
4. Do NOT run `git commit` or `git push` (the deterministic post-step exports `git diff HEAD` into an artifact).
5. Invoke the safe-output workflow dispatch tool for `impl-publish-branch` (`impl_publish_branch` / `dispatch_workflow`) with:
   - `pipeline_id`: `${{ inputs.pipeline_id }}`
   - `mode`: `sync`
   - `base_ref`: `${{ inputs.base_ref }}`
   - `branch_name`: `${{ inputs.branch_name }}`
   - `plan_run_id`: `${{ inputs.plan_run_id }}`
   - `patch_run_id`: `${{ github.run_id }}`
   - `lint_attempt`: `${{ inputs.lint_attempt }}`
   - `issue_number`: `${{ inputs.issue_number }}`
   - `commit_message`: `fix(lint): resolve Biome lint errors (attempt ${{ inputs.lint_attempt }}/2)`
