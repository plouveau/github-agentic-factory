import { workflowInputs, validateInputs, type WorkflowInput } from "./workflow-inputs.ts";
import { MAX_WORKFLOW_SOURCE_BYTES } from "./workflow-parser.ts";

export type Repository = {
  id: number;
  name: string;
  owner: string;
  fullName: string;
  defaultBranch?: string;
  hasContentsRead?: boolean;
};
export type Workflow = { id: number; name: string; path: string; state: string };
export type Run = {
  id: number;
  name: string;
  displayTitle?: string;
  runNumber?: number;
  event?: string;
  headBranch?: string | null;
  status: string;
  conclusion: string | null;
  createdAt: string;
  updatedAt?: string;
  workflowId?: number;
  actor?: string;
};
export type Job = { id: number; name: string; status: string; conclusion: string | null; steps?: { number: number; name: string; status: string; conclusion: string | null }[] };
export type Artifact = { id: number; name: string; expired: boolean; size_in_bytes: number; created_at?: string; expires_at?: string };
export type WorkflowSource = { workflow: Workflow; ref: string | null; source: string | null; reason?: string };
export type ArtifactDownload = { name: string; body: ReadableStream<Uint8Array> | null; contentLength: string | null };

type GitHubRepository = {
  id: number;
  name: string;
  full_name: string;
  default_branch?: string;
  owner: { login: string };
  permissions?: { pull?: boolean; push?: boolean };
};
type Installation = { id: number; permissions: { actions?: string; contents?: string } };

export class GitHubError extends Error {
  readonly kind: "authentication" | "authorization" | "unavailable" | "uncertain";
  readonly status?: number;
  constructor(kind: "authentication" | "authorization" | "unavailable" | "uncertain", message: string, status?: number) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

export interface GitHubService {
  getUser(): Promise<{ login: string }>;
  listRepositories(): Promise<Repository[]>;
  listWorkflows(repositoryId: number): Promise<Workflow[]>;
  getWorkflowSource(repositoryId: number, workflowId: number, ref?: string): Promise<WorkflowSource>;
  listRuns(repositoryId: number, workflowId?: number): Promise<Run[]>;
  getRun(repositoryId: number, runId: number): Promise<Run>;
  listJobs(repositoryId: number, runId: number): Promise<Job[]>;
  listArtifacts(repositoryId: number, runId: number): Promise<Artifact[]>;
  downloadArtifact(repositoryId: number, artifactId: number): Promise<ArtifactDownload>;
  listBranches(repositoryId: number): Promise<string[]>;
  getDispatchInputs(repositoryId: number, workflowId: number, ref: string): Promise<WorkflowInput[] | null>;
  dispatch(repositoryId: number, workflowId: number, ref: string, inputs: Record<string, string>): Promise<void>;
}

export function createGitHubService(token: string, fetcher: typeof fetch = fetch): GitHubService {
  async function request<T>(path: string, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetcher(`https://api.github.com${path}`, {
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
          "X-GitHub-Api-Version": "2022-11-28",
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }),
        cache: "no-store",
        redirect: "error",
      });
    } catch {
      throw new GitHubError(body === undefined ? "unavailable" : "uncertain", body === undefined ? "GitHub est inaccessible. Réessayez ultérieurement." : "Réponse GitHub non reçue : lancement non confirmé. Vérifiez les exécutions avant toute nouvelle tentative.");
    }
    if (response.status === 401) throw new GitHubError("authentication", "Votre autorisation GitHub a expiré ou a été révoquée. Reconnectez-vous.", 401);
    if (response.status === 403 || response.status === 404) {
      if (response.status === 403 && (response.headers.get("x-ratelimit-remaining") === "0" || response.headers.has("retry-after"))) {
        throw new GitHubError("unavailable", "La limite de requêtes GitHub est atteinte. Réessayez plus tard.", 403);
      }
      throw new GitHubError("authorization", "Accès GitHub refusé ou ressource inaccessible. Vérifiez vos droits et l’installation de l’application.", response.status);
    }
    if (!response.ok) throw new GitHubError(body !== undefined && response.status >= 500 ? "uncertain" : "unavailable", `GitHub a répondu avec une erreur (${response.status}).`, response.status);
    if (response.status === 204) return undefined as T;
    try {
      return await response.json() as T;
    } catch {
      throw new GitHubError(body === undefined ? "unavailable" : "uncertain", "La réponse de GitHub est invalide.");
    }
  }

  async function pages<T>(path: string, key: string): Promise<T[]> {
    const result: T[] = [];
    for (let page = 1; page <= 100; page++) {
      const data = await request<Record<string, unknown>>(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`);
      const items = data[key];
      if (!Array.isArray(items)) throw new GitHubError("unavailable", "La réponse de GitHub est invalide.");
      result.push(...items as T[]);
      if (items.length < 100 || (Number.isSafeInteger(data.total_count) && data.total_count === result.length)) return result;
    }
    throw new GitHubError("unavailable", "La liste GitHub dépasse la limite de pagination de l’application.");
  }

  async function accessibleRepositories(write = false): Promise<Repository[]> {
    const installations = await pages<Installation>("/user/installations", "installations");
    const byId = new Map<number, Repository>();
    for (const installation of installations) {
      if (!(write ? installation.permissions?.actions === "write" : ["read", "write"].includes(installation.permissions?.actions ?? ""))) continue;
      const hasContentsRead = ["read", "write"].includes(installation.permissions?.contents ?? "");
      const accessible = await pages<GitHubRepository>(`/user/installations/${installation.id}/repositories`, "repositories");
      for (const repository of accessible) {
        if (repository.permissions?.pull === true && (!write || repository.permissions.push === true)) {
          const existing = byId.get(repository.id);
          byId.set(repository.id, {
            id: repository.id,
            name: repository.name,
            owner: repository.owner.login,
            fullName: repository.full_name,
            defaultBranch: repository.default_branch,
            hasContentsRead: (existing?.hasContentsRead ?? false) || hasContentsRead,
          });
        }
      }
    }
    return [...byId.values()].sort((a, b) => a.fullName.localeCompare(b.fullName));
  }

  async function accessibleRepository(repositoryId: number, write = false): Promise<Repository> {
    if (!Number.isSafeInteger(repositoryId) || repositoryId <= 0) throw new GitHubError("authorization", "Dépôt invalide ou inaccessible.");
    const repository = (await accessibleRepositories(write)).find((item) => item.id === repositoryId);
    if (!repository) throw new GitHubError("authorization", write ? "Lancement refusé : accès en écriture au dépôt et permission Actions en écriture requis." : "Ce dépôt n’est plus accessible avec vos droits et l’installation de l’application.");
    return repository;
  }

  async function repositoryPath(repositoryId: number, write = false): Promise<string> {
    const repository = await accessibleRepository(repositoryId, write);
    return `/repos/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.name)}`;
  }

  function toRun(run: {
    id: number;
    name: string | null;
    display_title?: string | null;
    run_number?: number;
    event?: string;
    head_branch?: string | null;
    status: string;
    conclusion: string | null;
    created_at: string;
    updated_at?: string;
    workflow_id?: number;
    actor?: { login?: string } | null;
  }): Run {
    return {
      id: run.id,
      name: run.name ?? "Exécution sans nom",
      displayTitle: run.display_title ?? undefined,
      runNumber: run.run_number,
      event: run.event,
      headBranch: run.head_branch,
      status: run.status,
      conclusion: run.conclusion,
      createdAt: run.created_at,
      updatedAt: run.updated_at,
      workflowId: run.workflow_id,
      actor: run.actor?.login,
    };
  }

  async function runPath(repositoryId: number, runId: number): Promise<string> {
    if (!Number.isSafeInteger(runId) || runId <= 0) throw new GitHubError("authorization", "Exécution invalide ou inaccessible.");
    return `${await repositoryPath(repositoryId)}/actions/runs/${runId}`;
  }

  async function branches(path: string): Promise<string[]> {
    const result: string[] = [];
    for (let page = 1; page <= 100; page++) {
      const items = await request<{ name: string }[]>(`${path}/branches?per_page=100&page=${page}`);
      if (!Array.isArray(items)) throw new GitHubError("unavailable", "La réponse de GitHub est invalide.");
      result.push(...items.map((item) => item.name));
      if (items.length < 100) return result;
    }
    throw new GitHubError("unavailable", "La liste GitHub dépasse la limite de pagination de l’application.");
  }

  async function readWorkflowFile(path: string, workflowPath: string, ref?: string): Promise<string> {
    const query = ref ? `?ref=${encodeURIComponent(ref)}` : "";
    const file = await request<{ encoding: string; content: string; size: number }>(
      `${path}/contents/${workflowPath.split("/").map(encodeURIComponent).join("/")}${query}`,
    );
    if (file.encoding !== "base64" || typeof file.content !== "string" || file.content.length > 720_000 || file.size > MAX_WORKFLOW_SOURCE_BYTES) {
      throw new GitHubError("unavailable", "Définition de workflow inaccessible ou trop volumineuse.");
    }
    return Buffer.from(file.content, "base64").toString("utf8");
  }

  async function dispatchInputs(path: string, workflowId: number, ref: string): Promise<WorkflowInput[] | null> {
    if (!Number.isSafeInteger(workflowId) || workflowId <= 0 || !ref || ref.length > 255) throw new GitHubError("authorization", "Workflow ou branche invalide.");
    if (!(await branches(path)).includes(ref)) throw new GitHubError("authorization", "Branche inaccessible ou supprimée.");
    const workflow = await request<Workflow>(`${path}/actions/workflows/${workflowId}`);
    if (workflow.id !== workflowId || workflow.state !== "active" || !/^\.github\/workflows\/[^/\\]+\.ya?ml$/i.test(workflow.path)) throw new GitHubError("authorization", "Workflow indisponible ou chemin invalide.");
    const source = await readWorkflowFile(path, workflow.path, ref);
    try {
      return workflowInputs(source);
    } catch {
      throw new GitHubError("unavailable", "Définition ou paramètres du workflow non pris en charge. Utilisez GitHub pour ce workflow.");
    }
  }

  return {
    getUser: () => request<{ login: string }>("/user"),
    listRepositories: () => accessibleRepositories(),
    async listWorkflows(repositoryId) {
      const path = await repositoryPath(repositoryId);
      return pages<Workflow>(`${path}/actions/workflows`, "workflows");
    },
    async getWorkflowSource(repositoryId, workflowId, ref) {
      if (!Number.isSafeInteger(workflowId) || workflowId <= 0 || (ref !== undefined && (!ref || ref.length > 255))) {
        throw new GitHubError("authorization", "Workflow ou branche invalide.");
      }
      const repository = await accessibleRepository(repositoryId);
      const path = `/repos/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.name)}`;
      if (ref !== undefined && !(await branches(path)).includes(ref)) {
        throw new GitHubError("authorization", "Branche inaccessible ou supprimée.");
      }
      const workflow = await request<Workflow>(`${path}/actions/workflows/${workflowId}`);
      if (workflow.id !== workflowId) throw new GitHubError("authorization", "Workflow invalide ou inaccessible.");
      if (!/^\.github\/workflows\/[^/\\]+\.ya?ml$/i.test(workflow.path)) {
        return {
          workflow,
          ref: ref ?? null,
          source: null,
          reason: "Ce workflow est géré dynamiquement par GitHub et ne dispose pas de fichier YAML dans le dépôt.",
        };
      }
      try {
        const source = await readWorkflowFile(path, workflow.path, ref);
        return { workflow, ref: ref ?? null, source };
      } catch (error) {
        if (error instanceof GitHubError && (error.status === 403 || error.status === 404)) {
          if (repository.hasContentsRead === false) {
            throw new GitHubError(
              "authorization",
              `L’installation GitHub App active sur ce dépôt n’a pas encore la permission Contents en lecture (HTTP ${error.status}). Si vous venez de l’activer dans les réglages de la GitHub App, approuvez les nouvelles permissions dans les paramètres d’installation GitHub puis déconnectez-vous et reconnectez-vous.`,
              error.status,
            );
          }
          if (error.status === 404) {
            return {
              workflow,
              ref: ref ?? null,
              source: null,
              reason: `Le fichier « ${workflow.path} » est introuvable sur la branche ${ref ?? repository.defaultBranch ?? "par défaut"} (HTTP 404). Il existe peut-être uniquement sur une autre branche ou a été supprimé/renommé.`,
            };
          }
          throw new GitHubError(
            "authorization",
            "GitHub a refusé l’accès au fichier du workflow (HTTP 403). Si vous venez de modifier les permissions de la GitHub App, déconnectez-vous puis reconnectez-vous pour renouveler la session.",
            403,
          );
        }
        throw error;
      }
    },
    async listRuns(repositoryId, workflowId) {
      if (workflowId !== undefined && (!Number.isSafeInteger(workflowId) || workflowId <= 0)) {
        throw new GitHubError("authorization", "Workflow invalide ou inaccessible.");
      }
      const path = await repositoryPath(repositoryId);
      const endpoint = workflowId ? `${path}/actions/workflows/${workflowId}/runs` : `${path}/actions/runs`;
      const runs = await pages<Parameters<typeof toRun>[0]>(endpoint, "workflow_runs");
      return runs.map(toRun);
    },
    async getRun(repositoryId, runId) {
      return toRun(await request<Parameters<typeof toRun>[0]>(await runPath(repositoryId, runId)));
    },
    async listJobs(repositoryId, runId) {
      return pages<Job>(`${await runPath(repositoryId, runId)}/jobs?filter=latest`, "jobs");
    },
    async listArtifacts(repositoryId, runId) {
      return pages<Artifact>(`${await runPath(repositoryId, runId)}/artifacts`, "artifacts");
    },
    async downloadArtifact(repositoryId, artifactId) {
      if (!Number.isSafeInteger(artifactId) || artifactId <= 0) {
        throw new GitHubError("authorization", "Artefact invalide ou inaccessible.");
      }
      const path = await repositoryPath(repositoryId);
      const artifact = await request<Artifact>(`${path}/actions/artifacts/${artifactId}`);
      if (artifact.id !== artifactId) throw new GitHubError("authorization", "Artefact invalide ou inaccessible.");
      if (artifact.expired) throw new GitHubError("unavailable", "Cet artefact a expiré et n’est plus téléchargeable.");
      let response: Response;
      try {
        response = await fetcher(`https://api.github.com${path}/actions/artifacts/${artifactId}/zip`, {
          headers: {
            Accept: "application/vnd.github+json",
            Authorization: `Bearer ${token}`,
            "X-GitHub-Api-Version": "2022-11-28",
          },
          cache: "no-store",
          redirect: "manual",
        });
      } catch {
        throw new GitHubError("unavailable", "GitHub est inaccessible pour le téléchargement de l’artefact.");
      }
      if (response.status === 401) throw new GitHubError("authentication", "Votre autorisation GitHub a expiré ou a été révoquée. Reconnectez-vous.");
      if (response.status === 410) throw new GitHubError("unavailable", "Cet artefact a expiré et n’est plus téléchargeable.");
      if (response.status === 403 || response.status === 404) {
        if (response.status === 403 && (response.headers.get("x-ratelimit-remaining") === "0" || response.headers.has("retry-after"))) {
          throw new GitHubError("unavailable", "La limite de requêtes GitHub est atteinte. Réessayez plus tard.");
        }
        throw new GitHubError("authorization", "Accès refusé pour le téléchargement de cet artefact.");
      }
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) throw new GitHubError("unavailable", "URL de téléchargement d’artefact manquante.");
        let target: URL;
        try {
          target = new URL(location);
        } catch {
          throw new GitHubError("unavailable", "URL de téléchargement d’artefact invalide.");
        }
        if (target.protocol !== "https:") throw new GitHubError("unavailable", "URL de téléchargement d’artefact non sécurisée.");
        let archiveResponse: Response;
        try {
          archiveResponse = await fetcher(target.toString(), { cache: "no-store", redirect: "error" });
        } catch {
          throw new GitHubError("unavailable", "Impossible de récupérer l’archive de l’artefact.");
        }
        if (!archiveResponse.ok) throw new GitHubError("unavailable", `Le téléchargement de l’artefact a échoué (${archiveResponse.status}).`);
        return {
          name: artifact.name,
          body: archiveResponse.body,
          contentLength: archiveResponse.headers.get("content-length"),
        };
      }
      if (!response.ok) throw new GitHubError("unavailable", `GitHub a répondu avec une erreur (${response.status}).`);
      return {
        name: artifact.name,
        body: response.body,
        contentLength: response.headers.get("content-length"),
      };
    },
    async listBranches(repositoryId) {
      return branches(await repositoryPath(repositoryId));
    },
    async getDispatchInputs(repositoryId, workflowId, ref) {
      return dispatchInputs(await repositoryPath(repositoryId), workflowId, ref);
    },
    async dispatch(repositoryId, workflowId, ref, inputs) {
      const path = await repositoryPath(repositoryId, true);
      const schema = await dispatchInputs(path, workflowId, ref);
      if (!schema) throw new GitHubError("authorization", "Ce workflow ne déclare pas workflow_dispatch sur cette branche.");
      const validated = validateInputs(schema, inputs);
      await request<void>(`${path}/actions/workflows/${workflowId}/dispatches`, { ref, inputs: validated });
    },
  };
}
