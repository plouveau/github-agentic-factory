import Link from "next/link";
import { AppShell } from "./components/app-shell";
import {
  ConnectionPrompt,
  errorMessage,
  eventLabel,
  formatDate,
  GitHubErrorState,
  loadGitHubContext,
  RepositoryBar,
  repoUrl,
  StateBox,
  statusLabel,
  statusTone,
} from "./components/github-context";
import { Icon } from "./components/icons";
import type { Run, Workflow } from "../lib/github";

export const dynamic = "force-dynamic";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ repository?: string; auth_error?: string }>;
}) {
  const params = await searchParams;
  const ctx = await loadGitHubContext(params.repository);
  const connected = ctx.state === "ready" || ctx.state === "error";
  const userLogin = ctx.state === "ready" ? ctx.user.login : undefined;

  let workflows: Workflow[] | undefined;
  let runs: Run[] | undefined;
  let workflowError: string | undefined;
  let runError: string | undefined;

  if (ctx.state === "ready" && ctx.repository) {
    const [wfResult, runResult] = await Promise.allSettled([
      ctx.service.listWorkflows(ctx.repository.id),
      ctx.service.listRuns(ctx.repository.id),
    ]);
    if (wfResult.status === "fulfilled") workflows = wfResult.value;
    else workflowError = errorMessage(wfResult.reason);
    if (runResult.status === "fulfilled") runs = runResult.value;
    else runError = errorMessage(runResult.reason);
  }

  const repoQuery = ctx.state === "ready" && ctx.repository ? `?repository=${ctx.repository.id}` : "";
  const activeWorkflows = workflows?.filter((w) => w.state === "active").length ?? 0;
  const agenticWorkflows = workflows?.filter((w) => w.path.endsWith(".lock.yml")).length ?? 0;
  const latestRun = runs?.[0];

  return (
    <AppShell pageTitle="Vue d’ensemble" connected={connected} userLogin={userLogin}>
      <section id="overview" className="hero">
        <div className="hero-copy">
          <div className="eyebrow">
            <span className="eyebrow-line" /> VOTRE CENTRE DE CONTRÔLE
          </div>
          <h1>
            De l’idée à l’action,
            <br />
            <span>en toute clarté.</span>
          </h1>
          <p>
            Explorez l’architecture Mermaid de vos workflows GitHub et agentiques, suivez leurs
            exécutions passées et récupérez leurs artefacts depuis des espaces dédiés.
          </p>
          <div className="hero-actions">
            <Link className="button button-primary" href={`/workflows${repoQuery}`}>
              Explorer les workflows <Icon name="arrow" size={18} />
            </Link>
            <Link className="text-link" href={`/executions${repoQuery}`}>
              Consulter les exécutions <Icon name="arrow" size={16} />
            </Link>
          </div>
        </div>
        <div className="hero-graphic" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="orbit orbit-three" />
          <div className="orbit-node node-one" />
          <div className="orbit-node node-two" />
          <div className="orbit-node node-three" />
          <div className="graphic-core">
            <Icon name="spark" size={39} />
          </div>
          <span className="graphic-label label-one">WORKFLOWS</span>
          <span className="graphic-label label-two">AGENTS</span>
          <span className="graphic-label label-three">GITHUB</span>
        </div>
        <span className="hero-index" aria-hidden="true">
          01 / CONTROL CENTER
        </span>
      </section>

      <div className="content">
        {ctx.state === "unconfigured" && <ConnectionPrompt configured={false} />}
        {ctx.state === "unauthenticated" && (
          <ConnectionPrompt configured={true} authError={Boolean(params.auth_error)} />
        )}
        {ctx.state === "error" && <GitHubErrorState message={ctx.error} />}

        {ctx.state === "ready" && (
          <>
            <RepositoryBar
              action="/"
              userLogin={ctx.user.login}
              repositories={ctx.repositories}
              repository={ctx.repository}
              invalidRepository={ctx.invalidRepository}
            />

            {!ctx.repository ? (
              <section className="activity-section">
                <div className="feature-grid">
                  <Link className="feature-card feature-card-link" href="/workflows">
                    <div className="card-top">
                      <span className="feature-icon">
                        <Icon name="workflow" size={19} />
                      </span>
                      <span className="card-index">01</span>
                    </div>
                    <h3>Workflows &amp; diagrammes Mermaid</h3>
                    <p>
                      Listez les workflows d’un dépôt, visualisez leur graphe Mermaid et inspectez
                      leurs conditions d’activation (issue ouverte, PR ouverte, cron, manuel).
                    </p>
                    <div className="card-footer">
                      <span>Ouvrir la page Workflows</span>
                      <Icon name="arrow" size={15} />
                    </div>
                  </Link>

                  <Link className="feature-card feature-card-link" href="/executions">
                    <div className="card-top">
                      <span className="feature-icon">
                        <Icon name="activity" size={19} />
                      </span>
                      <span className="card-index">02</span>
                    </div>
                    <h3>Exécutions &amp; artefacts</h3>
                    <p>
                      Parcourez l’historique des exécutions passées, filtrez par workflow ou statut
                      et téléchargez directement les artefacts produits.
                    </p>
                    <div className="card-footer">
                      <span>Ouvrir la page Exécutions</span>
                      <Icon name="arrow" size={15} />
                    </div>
                  </Link>

                  <div className="feature-card">
                    <div className="card-top">
                      <span className="feature-icon">
                        <Icon name="github" size={19} />
                      </span>
                      <span className="card-index">03</span>
                    </div>
                    <h3>Sélectionnez un dépôt</h3>
                    <p>
                      Choisissez un dépôt ci-dessus pour obtenir un aperçu rapide de ses workflows
                      et de ses dernières exécutions.
                    </p>
                    <div className="card-footer">
                      <span>{ctx.repositories.length} dépôt(s) disponible(s)</span>
                      <Icon name="branch" size={15} />
                    </div>
                  </div>
                </div>
              </section>
            ) : (
              <section className="activity-section" aria-labelledby="summary-title">
                <div className="section-heading">
                  <div>
                    <span className="section-kicker">{ctx.repository.fullName}</span>
                    <h2 id="summary-title">
                      Aperçu du dépôt<span className="accent">.</span>
                    </h2>
                  </div>
                  <a
                    className="text-link"
                    href={`${repoUrl(ctx.repository)}/actions`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Ouvrir Actions sur GitHub <Icon name="external" size={14} />
                  </a>
                </div>

                <div className="feature-grid">
                  <Link className="feature-card feature-card-link" href={`/workflows${repoQuery}`}>
                    <div className="card-top">
                      <span className="feature-icon">
                        <Icon name="workflow" size={19} />
                      </span>
                      <span className="card-index">WORKFLOWS</span>
                    </div>
                    <h3>
                      {workflowError
                        ? "Indisponible"
                        : `${workflows?.length ?? 0} workflow${(workflows?.length ?? 0) > 1 ? "s" : ""}`}
                    </h3>
                    <p>
                      {workflowError
                        ? workflowError
                        : `${activeWorkflows} actif${activeWorkflows > 1 ? "s" : ""}${agenticWorkflows > 0 ? ` · ${agenticWorkflows} agentique${agenticWorkflows > 1 ? "s" : ""}` : ""}. Visualisez le graphe Mermaid et les déclencheurs.`}
                    </p>
                    <div className="card-footer">
                      <span>Visualiser les workflows</span>
                      <Icon name="arrow" size={15} />
                    </div>
                  </Link>

                  <Link className="feature-card feature-card-link" href={`/executions${repoQuery}`}>
                    <div className="card-top">
                      <span className="feature-icon">
                        <Icon name="activity" size={19} />
                      </span>
                      <span className="card-index">EXÉCUTIONS</span>
                    </div>
                    <h3>
                      {runError
                        ? "Indisponible"
                        : `${runs?.length ?? 0} exécution${(runs?.length ?? 0) > 1 ? "s" : ""}`}
                    </h3>
                    <p>
                      {runError
                        ? runError
                        : latestRun
                          ? `Dernière : ${latestRun.name} (${statusLabel(latestRun.status, latestRun.conclusion)}) · ${formatDate(latestRun.createdAt)}`
                          : "Aucune exécution enregistrée pour ce dépôt."}
                    </p>
                    <div className="card-footer">
                      <span>Historique et artefacts</span>
                      <Icon name="arrow" size={15} />
                    </div>
                  </Link>

                  <div className="feature-card">
                    <div className="card-top">
                      <span className="feature-icon">
                        <Icon name="branch" size={19} />
                      </span>
                      <span className="card-index">DÉPÔT</span>
                    </div>
                    <h3>{ctx.repository.name}</h3>
                    <p>
                      Propriétaire : {ctx.repository.owner}
                      {ctx.repository.defaultBranch
                        ? ` · Branche par défaut : ${ctx.repository.defaultBranch}`
                        : ""}
                    </p>
                    <div className="card-footer">
                      <span>Source de vérité GitHub</span>
                      <Icon name="github" size={15} />
                    </div>
                  </div>
                </div>

                {runs && runs.length > 0 && (
                  <div className="activity-section">
                    <div className="activity-heading">
                      <div>
                        <span className="section-kicker">ACTIVITÉ RÉCENTE</span>
                        <h2>
                          Dernières exécutions<span className="accent">.</span>
                        </h2>
                      </div>
                      <Link className="text-link" href={`/executions${repoQuery}`}>
                        Tout voir et récupérer les artefacts →
                      </Link>
                    </div>
                    <ul className="data-list">
                      {runs.slice(0, 5).map((run) => (
                        <li key={run.id}>
                          <div>
                            <Link href={`/executions?repository=${ctx.repository?.id}&run=${run.id}`}>
                              {run.displayTitle ?? run.name}
                            </Link>
                            <p>
                              {run.name}
                              {run.runNumber ? ` #${run.runNumber}` : ""} · {eventLabel(run.event)}
                              {run.headBranch ? ` · ${run.headBranch}` : ""} · {formatDate(run.createdAt)}
                            </p>
                          </div>
                          <span className={`badge badge-${statusTone(run.status, run.conclusion)}`}>
                            {statusLabel(run.status, run.conclusion)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {!runs?.length && !runError && (
                  <div className="activity-section">
                    <StateBox>
                      <p>Aucune exécution récente pour ce dépôt.</p>
                    </StateBox>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
