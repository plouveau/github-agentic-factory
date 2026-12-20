import { parseDocument } from "yaml";

export type WorkflowTrigger = {
  event: string;
  label: string;
  summary: string;
  types: string[];
  branches: string[];
  branchesIgnore: string[];
  tags: string[];
  paths: string[];
  pathsIgnore: string[];
  schedules: string[];
  workflows: string[];
  inputsCount: number;
};

export type WorkflowStepSummary = {
  number: number;
  name: string;
  kind: "action" | "run";
  detail: string;
  condition?: string;
};

export type WorkflowJobSummary = {
  id: string;
  name: string;
  needs: string[];
  runsOn?: string;
  uses?: string;
  condition?: string;
  environment?: string;
  permissions: string[];
  steps: WorkflowStepSummary[];
};

export type AgenticMetadata = {
  agentId?: string;
  compilerVersion?: string;
  intent?: string;
  description?: string;
  mcpTools: string[];
  threatDetection?: string;
};

export type ParsedWorkflow = {
  name: string;
  triggers: WorkflowTrigger[];
  jobs: WorkflowJobSummary[];
  permissions: string[];
  concurrency?: { group: string; cancelInProgress?: boolean };
  hasManualDispatch: boolean;
  agentic?: AgenticMetadata;
};

export const MAX_WORKFLOW_SOURCE_BYTES = 512_000;

const EVENT_LABELS: Record<string, string> = {
  issues: "Issues",
  issue_comment: "Commentaire d’issue",
  pull_request: "Pull Request",
  pull_request_target: "Pull Request (target)",
  pull_request_review: "Revue de PR",
  pull_request_review_comment: "Commentaire de revue de PR",
  push: "Push",
  workflow_dispatch: "Déclenchement manuel",
  workflow_call: "Workflow réutilisable",
  workflow_run: "Suite à un workflow",
  schedule: "Planification (cron)",
  release: "Release",
  repository_dispatch: "Déclenchement API",
  merge_group: "File de fusion",
  discussion: "Discussion",
  discussion_comment: "Commentaire de discussion",
  create: "Création de branche/tag",
  delete: "Suppression de branche/tag",
  check_run: "Check run",
  check_suite: "Check suite",
  deployment: "Déploiement",
  deployment_status: "Statut de déploiement",
  fork: "Fork",
  watch: "Étoile (star)",
  label: "Label",
  milestone: "Jalon",
};

const ISSUE_TYPES: Record<string, string> = {
  opened: "Issue ouverte",
  edited: "Issue modifiée",
  deleted: "Issue supprimée",
  transferred: "Issue transférée",
  pinned: "Issue épinglée",
  unpinned: "Issue désépinglée",
  closed: "Issue fermée",
  reopened: "Issue réouverte",
  assigned: "Issue assignée",
  unassigned: "Issue désassignée",
  labeled: "Label ajouté",
  unlabeled: "Label retiré",
  locked: "Issue verrouillée",
  unlocked: "Issue déverrouillée",
  milestoned: "Jalon ajouté",
  demilestoned: "Jalon retiré",
};

const PR_TYPES: Record<string, string> = {
  opened: "PR ouverte",
  synchronize: "PR mise à jour",
  reopened: "PR réouverte",
  closed: "PR fermée",
  edited: "PR modifiée",
  ready_for_review: "PR prête pour revue",
  converted_to_draft: "PR passée en brouillon",
  labeled: "Label ajouté",
  unlabeled: "Label retiré",
  assigned: "PR assignée",
  unassigned: "PR désassignée",
  review_requested: "Revue demandée",
  review_request_removed: "Demande de revue retirée",
  auto_merge_enabled: "Fusion auto activée",
  auto_merge_disabled: "Fusion auto désactivée",
  enqueued: "Mise en file de fusion",
  dequeued: "Retirée de la file de fusion",
};

const COMMENT_TYPES: Record<string, string> = {
  created: "Créé",
  edited: "Modifié",
  deleted: "Supprimé",
};

const REVIEW_TYPES: Record<string, string> = {
  submitted: "Revue soumise",
  edited: "Revue modifiée",
  dismissed: "Revue annulée",
};

const RELEASE_TYPES: Record<string, string> = {
  published: "Publiée",
  unpublished: "Dépubliée",
  created: "Créée",
  edited: "Modifiée",
  deleted: "Supprimée",
  prereleased: "Pré-version",
  released: "Finalisée",
};

function stringArray(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string" || typeof item === "number").map(String);
  return [];
}

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function translateEventType(event: string, type: string): string {
  if (event === "issues") return ISSUE_TYPES[type] ?? type;
  if (event === "pull_request" || event === "pull_request_target") return PR_TYPES[type] ?? type;
  if (event === "issue_comment" || event === "pull_request_review_comment" || event === "discussion_comment") return COMMENT_TYPES[type] ?? type;
  if (event === "pull_request_review") return REVIEW_TYPES[type] ?? type;
  if (event === "release") return RELEASE_TYPES[type] ?? type;
  return type;
}

function summarizeTrigger(trigger: Omit<WorkflowTrigger, "summary">): string {
  const parts: string[] = [];
  if (trigger.types.length > 0) {
    parts.push(trigger.types.map((type) => translateEventType(trigger.event, type)).join(", "));
  } else if (trigger.event === "schedule" && trigger.schedules.length > 0) {
    parts.push(`Planifié (${trigger.schedules.join(", ")})`);
  } else if (trigger.event === "workflow_dispatch") {
    parts.push(trigger.inputsCount > 0 ? `Déclenchement manuel (${trigger.inputsCount} paramètre${trigger.inputsCount > 1 ? "s" : ""})` : "Déclenchement manuel");
  } else if (trigger.event === "workflow_run" && trigger.workflows.length > 0) {
    parts.push(`Suite à ${trigger.workflows.join(", ")}`);
  } else {
    parts.push(trigger.label);
  }

  if (trigger.branches.length > 0) parts.push(`branches : ${trigger.branches.join(", ")}`);
  if (trigger.branchesIgnore.length > 0) parts.push(`hors branches : ${trigger.branchesIgnore.join(", ")}`);
  if (trigger.tags.length > 0) parts.push(`tags : ${trigger.tags.join(", ")}`);
  if (trigger.paths.length > 0) parts.push(`chemins : ${trigger.paths.join(", ")}`);
  if (trigger.pathsIgnore.length > 0) parts.push(`hors chemins : ${trigger.pathsIgnore.join(", ")}`);
  return parts.join(" · ");
}

function parseTrigger(event: string, config: unknown): WorkflowTrigger {
  const label = EVENT_LABELS[event] ?? event;
  const base: Omit<WorkflowTrigger, "summary"> = {
    event,
    label,
    types: [],
    branches: [],
    branchesIgnore: [],
    tags: [],
    paths: [],
    pathsIgnore: [],
    schedules: [],
    workflows: [],
    inputsCount: 0,
  };

  if (event === "schedule" && Array.isArray(config)) {
    base.schedules = config
      .map((entry) => (entry && typeof entry === "object" && !Array.isArray(entry) && typeof (entry as Record<string, unknown>).cron === "string" ? (entry as Record<string, unknown>).cron as string : null))
      .filter((cron): cron is string => cron !== null);
  } else if (config && typeof config === "object" && !Array.isArray(config)) {
    const record = config as Record<string, unknown>;
    base.types = stringArray(record.types);
    base.branches = stringArray(record.branches);
    base.branchesIgnore = stringArray(record["branches-ignore"]);
    base.tags = stringArray(record.tags);
    base.paths = stringArray(record.paths);
    base.pathsIgnore = stringArray(record["paths-ignore"]);
    base.workflows = stringArray(record.workflows);
    if (record.inputs && typeof record.inputs === "object" && !Array.isArray(record.inputs)) {
      base.inputsCount = Object.keys(record.inputs).length;
    }
  }

  return { ...base, summary: summarizeTrigger(base) };
}

function parseTriggers(onValue: unknown): WorkflowTrigger[] {
  if (typeof onValue === "string") return [parseTrigger(onValue, null)];
  if (Array.isArray(onValue)) {
    return onValue.filter((entry): entry is string => typeof entry === "string").map((event) => parseTrigger(event, null));
  }
  if (onValue && typeof onValue === "object") {
    return Object.entries(onValue as Record<string, unknown>).map(([event, config]) => parseTrigger(event, config));
  }
  return [];
}

function parsePermissions(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, level]) => typeof level === "string")
      .map(([scope, level]) => `${scope}: ${level}`);
    return entries.length > 0 ? entries : ["aucune (restreint)"];
  }
  return [];
}

function formatRunsOn(value: unknown): string | undefined {
  if (typeof value === "string") return collapseWhitespace(value);
  if (Array.isArray(value)) return value.map(String).join(", ");
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.group === "string") return `group:${record.group}`;
    if (Array.isArray(record.labels)) return record.labels.map(String).join(", ");
  }
  return undefined;
}

function formatEnvironment(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const name = (value as Record<string, unknown>).name;
    if (typeof name === "string") return name;
  }
  return undefined;
}

function shortenActionRef(uses: string): string {
  const atIndex = uses.indexOf("@");
  if (atIndex === -1) return uses;
  const repo = uses.slice(0, atIndex);
  const ref = uses.slice(atIndex + 1);
  if (/^[0-9a-f]{40}$/i.test(ref)) return `${repo}@${ref.slice(0, 7)}`;
  return uses;
}

function parseStep(stepValue: unknown, index: number): WorkflowStepSummary | null {
  if (!stepValue || typeof stepValue !== "object" || Array.isArray(stepValue)) return null;
  const step = stepValue as Record<string, unknown>;
  const uses = typeof step.uses === "string" ? step.uses : undefined;
  const run = typeof step.run === "string" ? step.run : undefined;
  const explicitName = typeof step.name === "string" ? collapseWhitespace(step.name) : undefined;
  const condition = typeof step.if === "string" ? collapseWhitespace(step.if) : undefined;
  if (uses) {
    const detail = shortenActionRef(uses);
    return { number: index + 1, name: explicitName ?? detail, kind: "action", detail, condition };
  }
  if (run) {
    const firstLine = run.split(/\r?\n/).map((line) => line.trim()).find((line) => line.length > 0 && !line.startsWith("#")) ?? "script";
    return { number: index + 1, name: explicitName ?? firstLine, kind: "run", detail: firstLine, condition };
  }
  return { number: index + 1, name: explicitName ?? `Étape ${index + 1}`, kind: "run", detail: explicitName ?? "", condition };
}

function parseAgenticMetadata(source: string): AgenticMetadata | undefined {
  const headerLines = source.split(/\r?\n/, 60);
  let agentId: string | undefined;
  let compilerVersion: string | undefined;
  let intent: string | undefined;
  let description: string | undefined;
  const mcpTools: string[] = [];
  let threatDetection: string | undefined;
  let detected = false;

  for (const line of headerLines) {
    if (line.startsWith("# gh-aw-metadata:")) {
      detected = true;
      try {
        const meta = JSON.parse(line.slice("# gh-aw-metadata:".length).trim()) as Record<string, unknown>;
        if (typeof meta.agent_id === "string") agentId = meta.agent_id;
        if (typeof meta.compiler_version === "string") compilerVersion = meta.compiler_version;
      } catch {
        // ignore malformed metadata comment
      }
    } else if (line.startsWith("# gh-aw-manifest:")) {
      detected = true;
      try {
        const manifest = JSON.parse(line.slice("# gh-aw-manifest:".length).trim()) as Record<string, unknown>;
        if (Array.isArray(manifest.mcp_servers)) {
          for (const server of manifest.mcp_servers) {
            if (server && typeof server === "object" && Array.isArray((server as Record<string, unknown>).tools)) {
              for (const tool of (server as Record<string, unknown>).tools as unknown[]) {
                if (typeof tool === "string" && !mcpTools.includes(tool)) mcpTools.push(tool);
              }
            }
          }
        }
        if (manifest.threat_detection && typeof manifest.threat_detection === "object") {
          const mode = (manifest.threat_detection as Record<string, unknown>).mode;
          if (typeof mode === "string") threatDetection = mode;
        }
      } catch {
        // ignore malformed manifest comment
      }
    } else if (line.startsWith("# Intent:")) {
      intent = line.slice("# Intent:".length).trim();
    } else if (detected && !description && line.startsWith("# ") && !line.startsWith("# This file") && !line.startsWith("# To update") && !line.startsWith("# Not all") && !line.startsWith("# For more") && !line.startsWith("# Secrets") && !line.startsWith("# Custom") && !line.startsWith("# Container") && !line.startsWith("#   ") && !line.startsWith("#  ")) {
      const candidate = line.slice(2).trim();
      if (candidate.length > 15 && !/[_|/\\]{3,}/.test(candidate)) description = candidate;
    }
  }

  if (!detected) return undefined;
  return { agentId, compilerVersion, intent, description, mcpTools, threatDetection };
}

export function parseWorkflowDefinition(source: string, fallbackName = "Workflow"): ParsedWorkflow {
  if (source.length > MAX_WORKFLOW_SOURCE_BYTES) throw new Error("Définition de workflow trop volumineuse.");
  const document = parseDocument(source, { uniqueKeys: false });
  if (document.errors.length > 0) throw new Error("Définition YAML du workflow invalide.");
  const raw = document.toJS({ maxAliasCount: 25 }) as unknown;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Définition du workflow invalide.");
  const workflow = raw as Record<string, unknown>;

  const name = typeof workflow.name === "string" && workflow.name.trim() ? workflow.name.trim() : fallbackName;
  const triggers = parseTriggers(workflow.on);
  const permissions = parsePermissions(workflow.permissions);
  const hasManualDispatch = triggers.some((trigger) => trigger.event === "workflow_dispatch");

  let concurrency: ParsedWorkflow["concurrency"];
  if (typeof workflow.concurrency === "string") {
    concurrency = { group: workflow.concurrency };
  } else if (workflow.concurrency && typeof workflow.concurrency === "object" && !Array.isArray(workflow.concurrency)) {
    const conc = workflow.concurrency as Record<string, unknown>;
    if (typeof conc.group === "string") {
      concurrency = {
        group: conc.group,
        cancelInProgress: typeof conc["cancel-in-progress"] === "boolean" ? conc["cancel-in-progress"] : undefined,
      };
    }
  }

  const jobs: WorkflowJobSummary[] = [];
  if (workflow.jobs && typeof workflow.jobs === "object" && !Array.isArray(workflow.jobs)) {
    for (const [id, jobValue] of Object.entries(workflow.jobs as Record<string, unknown>)) {
      if (!jobValue || typeof jobValue !== "object" || Array.isArray(jobValue)) continue;
      const job = jobValue as Record<string, unknown>;
      const steps = Array.isArray(job.steps)
        ? job.steps.map((step, index) => parseStep(step, index)).filter((step): step is WorkflowStepSummary => step !== null)
        : [];
      jobs.push({
        id,
        name: typeof job.name === "string" && job.name.trim() ? collapseWhitespace(job.name) : id,
        needs: stringArray(job.needs),
        runsOn: formatRunsOn(job["runs-on"]),
        uses: typeof job.uses === "string" ? shortenActionRef(job.uses) : undefined,
        condition: typeof job.if === "string" ? collapseWhitespace(job.if) : undefined,
        environment: formatEnvironment(job.environment),
        permissions: parsePermissions(job.permissions),
        steps,
      });
    }
  }

  return {
    name,
    triggers,
    jobs,
    permissions,
    concurrency,
    hasManualDispatch,
    agentic: parseAgenticMetadata(source),
  };
}

export function sanitizeMermaidLabel(value: string, maxLength = 46): string {
  const cleaned = value
    .replace(/[\r\n\t]+/g, " ")
    .replace(/["`<>#;{}[\]()|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "element";
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength - 1).trimEnd()}…` : cleaned;
}

export function shouldShowStepsByDefault(parsed: ParsedWorkflow): boolean {
  const totalSteps = parsed.jobs.reduce((sum, job) => sum + job.steps.length, 0);
  return parsed.jobs.length > 0 && parsed.jobs.length <= 2 && totalSteps > 0 && totalSteps <= 12;
}

export function buildWorkflowMermaid(
  parsed: ParsedWorkflow,
  options: { direction?: "LR" | "TD"; includeSteps?: boolean } = {},
): string {
  const direction = options.direction ?? "LR";
  const includeSteps = options.includeSteps ?? false;
  const lines: string[] = [
    `flowchart ${direction}`,
    "  classDef trigger fill:#14333d,stroke:#6ce6d0,color:#f3f7fa,stroke-width:1.5px;",
    "  classDef job fill:#111b2b,stroke:#4a637d,color:#f3f7fa,stroke-width:1.5px;",
    "  classDef conditional fill:#1d2536,stroke:#e4be7f,color:#f3f7fa,stroke-width:1.5px,stroke-dasharray:4 2;",
    "  classDef step fill:#0d1624,stroke:#2d4057,color:#c8d5e2,stroke-width:1px;",
    "  classDef empty fill:#101927,stroke:#324459,color:#9aa8b9,stroke-width:1px;",
  ];

  const triggerNodeIds: string[] = [];
  if (parsed.triggers.length > 0) {
    lines.push('  subgraph SG_TRIGGERS["Déclencheurs"]');
    parsed.triggers.forEach((trigger, index) => {
      const id = `T${index}`;
      triggerNodeIds.push(id);
      const label = sanitizeMermaidLabel(trigger.summary, 52);
      lines.push(`    ${id}(["${label}"]):::trigger`);
    });
    lines.push("  end");
  } else {
    triggerNodeIds.push("T0");
    lines.push('  T0(["Aucun déclencheur détecté"]):::empty');
  }

  if (parsed.jobs.length === 0) {
    lines.push('  J_EMPTY["Aucun job défini"]:::empty');
    for (const triggerId of triggerNodeIds) {
      lines.push(`  ${triggerId} --> J_EMPTY`);
    }
    return lines.join("\n");
  }

  const jobIds = new Set(parsed.jobs.map((job) => job.id));
  const entryNode = new Map<string, string>();
  const exitNode = new Map<string, string>();

  parsed.jobs.forEach((job, jobIndex) => {
    const nodeKey = `J${jobIndex}`;
    const jobClass = job.condition ? "conditional" : "job";
    if (includeSteps && job.steps.length > 0) {
      const maxDisplayed = 10;
      const displayedSteps = job.steps.slice(0, maxDisplayed);
      const remaining = job.steps.length - displayedSteps.length;
      const subTitle = sanitizeMermaidLabel(job.runsOn ? `${job.name} · ${job.runsOn}` : job.name, 52);
      lines.push(`  subgraph SG_${nodeKey}["${subTitle}"]`);
      const stepIds: string[] = [];
      displayedSteps.forEach((step, stepIndex) => {
        const sId = `S${jobIndex}_${stepIndex}`;
        stepIds.push(sId);
        const stepLabel = sanitizeMermaidLabel(step.name, 42);
        lines.push(`    ${sId}["${stepLabel}"]:::step`);
      });
      if (remaining > 0) {
        const moreId = `S${jobIndex}_MORE`;
        stepIds.push(moreId);
        lines.push(`    ${moreId}["+ ${remaining} autre${remaining > 1 ? "s" : ""} étape${remaining > 1 ? "s" : ""}"]:::empty`);
      }
      for (let i = 0; i < stepIds.length - 1; i++) {
        lines.push(`    ${stepIds[i]} --> ${stepIds[i + 1]}`);
      }
      lines.push("  end");
      entryNode.set(job.id, stepIds[0]);
      exitNode.set(job.id, stepIds[stepIds.length - 1]);
    } else {
      const metaParts: string[] = [];
      if (job.runsOn) metaParts.push(job.runsOn);
      if (job.uses) metaParts.push(job.uses);
      if (job.steps.length > 0) metaParts.push(`${job.steps.length} étape${job.steps.length > 1 ? "s" : ""}`);
      if (job.condition) metaParts.push("conditionnel");
      const title = sanitizeMermaidLabel(job.name, 40);
      const subtitle = metaParts.length > 0 ? sanitizeMermaidLabel(metaParts.join(" · "), 46) : "";
      const fullLabel = subtitle ? `${title}<br/>${subtitle}` : title;
      lines.push(`  ${nodeKey}["${fullLabel}"]:::${jobClass}`);
      entryNode.set(job.id, nodeKey);
      exitNode.set(job.id, nodeKey);
    }
  });

  for (const job of parsed.jobs) {
    const target = entryNode.get(job.id);
    if (!target) continue;
    const validNeeds = job.needs.filter((need) => jobIds.has(need));
    if (validNeeds.length === 0) {
      for (const triggerId of triggerNodeIds) {
        lines.push(`  ${triggerId} ${job.condition ? "-.->" : "-->"} ${target}`);
      }
    } else {
      for (const need of validNeeds) {
        const source = exitNode.get(need);
        if (source) {
          lines.push(`  ${source} ${job.condition ? "-.->|si condition|" : "-->"} ${target}`);
        }
      }
    }
  }

  return lines.join("\n");
}
