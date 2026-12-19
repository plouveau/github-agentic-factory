export type Repository = { id: number; name: string; owner: string; fullName: string };
export type Workflow = { id: number; name: string; path: string; state: string };
export type Run = { id: number; name: string; status: string; conclusion: string | null; createdAt: string };

type GitHubRepository = {
  id: number;
  name: string;
  full_name: string;
  owner: { login: string };
  permissions?: { pull?: boolean };
};
type Installation = { id: number; permissions: { actions?: string } };

export class GitHubError extends Error {
  readonly kind: "authentication" | "authorization" | "unavailable";
  constructor(kind: "authentication" | "authorization" | "unavailable", message: string) {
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
}

export function createGitHubService(token: string, fetcher: typeof fetch = fetch): GitHubService {
  async function request<T>(path: string): Promise<T> {
    let response: Response;
    try {
      response = await fetcher(`https://api.github.com${path}`, {
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
        cache: "no-store",
        redirect: "error",
      });
    } catch {
      throw new GitHubError("unavailable", "GitHub est inaccessible. Réessayez ultérieurement.");
    }
    if (response.status === 401) throw new GitHubError("authentication", "Votre autorisation GitHub a expiré ou a été révoquée. Reconnectez-vous.");
    if (response.status === 403 || response.status === 404) {
      if (response.status === 403 && (response.headers.get("x-ratelimit-remaining") === "0" || response.headers.has("retry-after"))) {
        throw new GitHubError("unavailable", "La limite de requêtes GitHub est atteinte. Réessayez plus tard.");
      }
      throw new GitHubError("authorization", "Accès GitHub refusé ou ressource inaccessible. Vérifiez vos droits et l’installation de l’application.");
    }
    if (!response.ok) throw new GitHubError("unavailable", `GitHub a répondu avec une erreur (${response.status}).`);
    try {
      return await response.json() as T;
    } catch {
      throw new GitHubError("unavailable", "La réponse de GitHub est invalide.");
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

  async function listRepositories(): Promise<Repository[]> {
    const installations = await pages<Installation>("/user/installations", "installations");
    const repositories: Repository[] = [];
    for (const installation of installations) {
      if (!["read", "write"].includes(installation.permissions?.actions ?? "")) continue;
      const accessible = await pages<GitHubRepository>(`/user/installations/${installation.id}/repositories`, "repositories");
      for (const repository of accessible) {
        if (repository.permissions?.pull === true) {
          repositories.push({ id: repository.id, name: repository.name, owner: repository.owner.login, fullName: repository.full_name });
        }
      }
    }
    return [...new Map(repositories.map((repo) => [repo.id, repo])).values()].sort((a, b) => a.fullName.localeCompare(b.fullName));
  }

  async function repositoryPath(repositoryId: number): Promise<string> {
    if (!Number.isSafeInteger(repositoryId) || repositoryId <= 0) throw new GitHubError("authorization", "Dépôt invalide ou inaccessible.");
    const repository = (await listRepositories()).find((item) => item.id === repositoryId);
    if (!repository) throw new GitHubError("authorization", "Ce dépôt n’est plus accessible avec vos droits et l’installation de l’application.");
    return `/repos/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.name)}`;
  }

  function toRun(run: { id: number; name: string | null; status: string; conclusion: string | null; created_at: string }): Run {
    return { id: run.id, name: run.name ?? "Exécution sans nom", status: run.status, conclusion: run.conclusion, createdAt: run.created_at };
  }

  return {
    getUser: () => request<{ login: string }>("/user"),
    listRepositories,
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
      if (!Number.isSafeInteger(runId) || runId <= 0) throw new GitHubError("authorization", "Exécution invalide ou inaccessible.");
      const path = await repositoryPath(repositoryId);
      return toRun(await request<Parameters<typeof toRun>[0]>(`${path}/actions/runs/${runId}`));
    },
  };
}
