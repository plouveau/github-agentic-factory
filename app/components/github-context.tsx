import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { getConfig, type GitHubConfig } from "../../lib/config";
import { createGitHubService, GitHubError, type GitHubService, type Repository } from "../../lib/github";
import { getSession } from "../../lib/session";
import { Icon } from "./icons";

export type GitHubPageContext =
  | { state: "unconfigured" }
  | { state: "unauthenticated"; config: GitHubConfig }
  | { state: "error"; config: GitHubConfig; error: string }
  | {
      state: "ready";
      config: GitHubConfig;
      service: GitHubService;
      user: { login: string };
      repositories: Repository[];
      repository?: Repository;
      invalidRepository: boolean;
    };

export function errorMessage(error: unknown): string {
  return error instanceof GitHubError ? error.message : "Une erreur inattendue s’est produite. Réessayez.";
}

export function repoUrl(repository: Repository): string {
  return `https://github.com/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.name)}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 o";
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace(".", ",")} Ko`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2).replace(".", ",")} Go`;
}

export function formatDate(iso?: string): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

export function statusTone(status: string, conclusion: string | null): "success" | "failure" | "warning" | "muted" {
  if (status !== "completed") return "warning";
  if (conclusion === "success") return "success";
  if (conclusion === "failure" || conclusion === "timed_out" || conclusion === "startup_failure") return "failure";
  if (conclusion === "action_required") return "warning";
  return "muted";
}

export function statusLabel(status: string, conclusion: string | null): string {
  if (status !== "completed") {
    const map: Record<string, string> = {
      queued: "En file d’attente",
      in_progress: "En cours",
      waiting: "En attente",
      requested: "Demandée",
      pending: "En attente",
    };
    return map[status] ?? status;
  }
  const map: Record<string, string> = {
    success: "Succès",
    failure: "Échec",
    cancelled: "Annulée",
    skipped: "Ignorée",
    neutral: "Neutre",
    timed_out: "Expirée",
    action_required: "Action requise",
    stale: "Obsolète",
    startup_failure: "Erreur de démarrage",
  };
  return (conclusion && map[conclusion]) ?? conclusion ?? "Terminée";
}

export function eventLabel(event?: string): string {
  if (!event) return "Événement";
  const map: Record<string, string> = {
    issues: "Issue",
    issue_comment: "Commentaire",
    pull_request: "Pull Request",
    pull_request_target: "PR (target)",
    push: "Push",
    workflow_dispatch: "Manuel",
    schedule: "Planifié",
    release: "Release",
    workflow_run: "Suite workflow",
    workflow_call: "Appel",
    repository_dispatch: "API",
    merge_group: "File fusion",
  };
  return map[event] ?? event;
}

export async function loadGitHubContext(selected?: string): Promise<GitHubPageContext> {
  const config = getConfig();
  if (!config) return { state: "unconfigured" };
  const session = getSession((await cookies()).get("github_session")?.value);
  if (!session) return { state: "unauthenticated", config };

  const service = createGitHubService(session.token);
  try {
    const [user, repositories] = await Promise.all([service.getUser(), service.listRepositories()]);
    const selectedId = selected && /^\d+$/.test(selected) ? Number(selected) : undefined;
    const repository = selectedId ? repositories.find((item) => item.id === selectedId) : undefined;
    return {
      state: "ready",
      config,
      service,
      user,
      repositories,
      repository,
      invalidRepository: Boolean(selected && !repository),
    };
  } catch (error) {
    return { state: "error", config, error: errorMessage(error) };
  }
}

export function StateBox({ children }: { children: ReactNode }) {
  return (
    <div className="empty-state" role="status">
      {children}
    </div>
  );
}

export function ConnectionPrompt({
  configured,
  authError,
  sectionTitle,
}: {
  configured: boolean;
  authError?: boolean;
  sectionTitle?: string;
}) {
  return (
    <section id="connection" className="connection-banner" aria-labelledby="connection-title">
      <div className="banner-icon">
        <Icon name="github" size={23} />
      </div>
      <div className="banner-copy">
        <span className="section-kicker">POUR COMMENCER</span>
        <h2 id="connection-title">{sectionTitle ?? "Connectez votre environnement GitHub"}</h2>
        <p>
          {!configured
            ? "La configuration GitHub App est absente ou invalide. Consultez le guide de configuration."
            : authError
              ? "La connexion a échoué ou a été annulée. Réessayez."
              : "Autorisez l’application GitHub pour consulter vos dépôts, workflows, exécutions et artefacts."}
        </p>
      </div>
      {configured && (
        <a className="button button-primary" href="/api/auth/login">
          Se connecter à GitHub
        </a>
      )}
    </section>
  );
}

export function GitHubErrorState({ message }: { message: string }) {
  return (
    <section className="activity-section">
      <StateBox>
        <div>
          <h3>Impossible de consulter GitHub</h3>
          <p>{message}</p>
          <div className="inline-actions">
            <a className="text-link" href="/api/auth/login">
              Se reconnecter à GitHub →
            </a>
            <form method="post" action="/api/auth/logout">
              <button className="availability" type="submit">
                Se déconnecter
              </button>
            </form>
          </div>
        </div>
      </StateBox>
    </section>
  );
}

export function RepositoryBar({
  action,
  userLogin,
  repositories,
  repository,
  invalidRepository,
}: {
  action: "/" | "/workflows" | "/executions";
  userLogin: string;
  repositories: Repository[];
  repository?: Repository;
  invalidRepository?: boolean;
}) {
  return (
    <section className="workspace-bar" aria-label="Sélection du dépôt GitHub">
      <div className="workspace-bar-main">
        {repositories.length === 0 ? (
          <div className="workspace-empty">
            <strong>Aucun dépôt accessible</strong>
            <span>
              Installez la GitHub App sur un dépôt auquel vous avez accès (Actions en lecture).
            </span>
          </div>
        ) : (
          <form className="repository-form" action={action} method="get">
            <label htmlFor="repository-select">Dépôt</label>
            <select
              id="repository-select"
              name="repository"
              defaultValue={repository?.id.toString() ?? ""}
            >
              <option value="">Choisir un dépôt…</option>
              {repositories.map((repo) => (
                <option key={repo.id} value={repo.id}>
                  {repo.fullName}
                </option>
              ))}
            </select>
            <button className="button button-primary button-sm" type="submit">
              Afficher
            </button>
          </form>
        )}
        <div className="workspace-bar-user">
          <span className="user-pill">
            <Icon name="github" size={14} /> {userLogin}
          </span>
          <form method="post" action="/api/auth/logout">
            <button className="availability" type="submit">
              Se déconnecter
            </button>
          </form>
        </div>
      </div>
      {invalidRepository && (
        <p className="inline-warning" role="status">
          Ce dépôt est invalide ou n’est plus accessible. Sélectionnez un dépôt disponible.
        </p>
      )}
    </section>
  );
}
