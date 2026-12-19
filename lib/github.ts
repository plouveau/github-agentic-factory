import { workflowInputs, validateInputs, type WorkflowInput } from "./workflow-inputs.ts";

export type Repository = { id: number; name: string; owner: string; fullName: string };
export type Workflow = { id: number; name: string; path: string; state: string };
export type Run = { id: number; name: string; status: string; conclusion: string | null; createdAt: string };
export type Job = { id: number; name: string; status: string; conclusion: string | null; steps?: { number: number; name: string; status: string; conclusion: string | null }[] };
export type Artifact = { id: number; name: string; expired: boolean; size_in_bytes: number };

type GitHubRepository = {
  id: number;
  name: string;
  full_name: string;
  owner: { login: string };
  permissions?: { pull?: boolean; push?: boolean };
};
type Installation = { id: number; permissions: { actions?: string } };

export class GitHubError extends Error {
  readonly kind: "authentication" | "authorization" | "unavailable" | "uncertain";
  constructor(kind: "authentication" | "authorization" | "unavailable" | "uncertain", message: string) {
    super(message);
    this.kind = kind;
  }
}

export interface GitHubService {
  getUser(): Promise<{ login: string }>;
  listRepositories(): Promise<Repository[]>;
  listWorkflows(repositoryId: number): Promise<Workflow[]>;
  listRuns(repositoryId: number): Promise<Run[]>;
  getRun(repositoryId: number, runId: number): Promise<Run>;
  listJobs(repositoryId: number, runId: number): Promise<Job[]>;
  listArtifacts(repositoryId: number, runId: number): Promise<Artifact[]>;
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
    if (response.status === 401) throw new GitHubError("authentication", "Votre autorisation GitHub a expiré ou a été révoquée. Reconnectez-vous.");
    if (response.status === 403 || response.status === 404) {
      if (response.status === 403 && (response.headers.get("x-ratelimit-remaining") === "0" || response.headers.has("retry-after"))) {
        throw new GitHubError("unavailable", "La limite de requêtes GitHub est atteinte. Réessayez plus tard.");
      }
      throw new GitHubError("authorization", "Accès GitHub refusé ou ressource inaccessible. Vérifiez vos droits et l’installation de l’application.");
    }
    if (!response.ok) throw new GitHubError(body !== undefined && response.status >= 500 ? "uncertain" : "unavailable", `GitHub a répondu avec une erreur (${response.status}).`);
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
    const repositories: Repository[] = [];
    for (const installation of installations) {
      if (!(write ? installation.permissions?.actions === "write" : ["read", "write"].includes(installation.permissions?.actions ?? ""))) continue;
      const accessible = await pages<GitHubRepository>(`/user/installations/${installation.id}/repositories`, "repositories");
      for (const repository of accessible) {
        if (repository.permissions?.pull === true && (!write || repository.permissions.push === true)) {
          repositories.push({ id: repository.id, name: repository.name, owner: repository.owner.login, fullName: repository.full_name });
        }
      }
    }
    return [...new Map(repositories.map((repo) => [repo.id, repo])).values()].sort((a, b) => a.fullName.localeCompare(b.fullName));
  }

  async function repositoryPath(repositoryId: number, write = false): Promise<string> {
    if (!Number.isSafeInteger(repositoryId) || repositoryId <= 0) throw new GitHubError("authorization", "Dépôt invalide ou inaccessible.");
    const repository = (await accessibleRepositories(write)).find((item) => item.id === repositoryId);
    if (!repository) throw new GitHubError("authorization", write ? "Lancement refusé : accès en écriture au dépôt et permission Actions en écriture requis." : "Ce dépôt n’est plus accessible avec vos droits et l’installation de l’application.");
    return `/repos/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.name)}`;
  }

  function toRun(run: { id: number; name: string | null; status: string; conclusion: string | null; created_at: string }): Run {
    return { id: run.id, name: run.name ?? "Exécution sans nom", status: run.status, conclusion: run.conclusion, createdAt: run.created_at };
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

  async function dispatchInputs(path: string, workflowId: number, ref: string): Promise<WorkflowInput[] | null> {
    if (!Number.isSafeInteger(workflowId) || workflowId <= 0 || !ref || ref.length > 255) throw new GitHubError("authorization", "Workflow ou branche invalide.");
    if (!(await branches(path)).includes(ref)) throw new GitHubError("authorization", "Branche inaccessible ou supprimée.");
    const workflow = await request<Workflow>(`${path}/actions/workflows/${workflowId}`);
    if (workflow.id !== workflowId || workflow.state !== "active" || !/^\.github\/workflows\/[^/\\]+\.ya?ml$/i.test(workflow.path)) throw new GitHubError("authorization", "Workflow indisponible ou chemin invalide.");
    const file = await request<{ encoding: string; content: string; size: number }>(`${path}/contents/${workflow.path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(ref)}`);
    if (file.encoding !== "base64" || typeof file.content !== "string" || file.content.length > 360_000 || file.size > 256_000) throw new GitHubError("unavailable", "Définition de workflow inaccessible ou trop volumineuse.");
    try {
      return workflowInputs(Buffer.from(file.content, "base64").toString("utf8"));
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
    async listRuns(repositoryId) {
      const path = await repositoryPath(repositoryId);
      const runs = await pages<Parameters<typeof toRun>[0]>(`${path}/actions/runs`, "workflow_runs");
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
