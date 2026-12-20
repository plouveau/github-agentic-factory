import Link from "next/link";
import { AppShell } from "../components/app-shell";
import {
  ConnectionPrompt,
  errorMessage,
  eventLabel,
  formatBytes,
  formatDate,
  GitHubErrorState,
  loadGitHubContext,
  RepositoryBar,
  repoUrl,
  StateBox,
  statusLabel,
  statusTone,
} from "../components/github-context";
import { Icon } from "../components/icons";
import type { Artifact, Job, Run, Workflow } from "../../lib/github";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

function matchesStatusFilter(run: Run, filter: string): boolean {
  if (!filter || filter === "all") return true;
  if (filter === "success") return run.status === "completed" && run.conclusion === "success";
  if (filter === "failure") {
    return (
      run.status === "completed" &&
      (run.conclusion === "failure" || run.conclusion === "timed_out" || run.conclusion === "startup_failure")
    );
  }
  if (filter === "in_progress") return run.status !== "completed";
  if (filter === "cancelled") {
    return run.status === "completed" && (run.conclusion === "cancelled" || run.conclusion === "skipped");
  }
  return true;
}

function buildExecutionsHref(params: {
  repository: number;
  workflow?: string;
  status?: string;
  run?: number;
  page?: number;
}): string {
  const query = new URLSearchParams({ repository: String(params.repository) });
  if (params.workflow) query.set("workflow", params.workflow);
  if (params.status && params.status !== "all") query.set("status", params.status);
  if (params.run) query.set("run", String(params.run));
  if (params.page && params.page > 1) query.set("page", String(params.page));
  return `/executions?${query.toString()}`;
}

export default async function ExecutionsPage({
  searchParams,
}: {
  searchParams: Promise<{
    repository?: string;
    workflow?: string;
    status?: string;
    run?: string;
    page?: string;
  }>;
}) {
  const params = await searchParams;
  const ctx = await loadGitHubContext(params.repository);
  const connected = ctx.state === "ready" || ctx.state === "error";
  const userLogin = ctx.state === "ready" ? ctx.user.login : undefined;

  const statusFilter = ["all", "success", "failure", "in_progress", "cancelled"].includes(params.status ?? "")
    ? (params.status ?? "all")
    : "all";
  const workflowFilterId = params.workflow && /^\d+$/.test(params.workflow) ? Number(params.workflow) : undefined;
  const requestedRunId = params.run && /^\d+$/.test(params.run) ? Number(params.run) : undefined;
  const requestedPage = params.page && /^\d+$/.test(params.page) ? Math.max(1, Number(params.page)) : 1;

  let workflows: Workflow[] | undefined;
  let allRuns: Run[] | undefined;
  let runError: string | undefined;
  let detail: Run | undefined;
  let jobs: Job[] | undefined;
  let artifacts: Artifact[] | undefined;
  let detailError: string | undefined;
  let jobsError: string | undefined;
  let artifactsError: string | undefined;

  if (ctx.state === "ready" && ctx.repository) {
    const [wfResult, runsResult] = await Promise.allSettled([
      ctx.service.listWorkflows(ctx.repository.id),
      ctx.service.listRuns(ctx.repository.id, workflowFilterId),
    ]);
    if (wfResult.status === "fulfilled") workflows = wfResult.value;
    if (runsResult.status === "fulfilled") allRuns = runsResult.value;
    else runError = errorMessage(runsResult.reason);

    const filteredRuns = allRuns?.filter((run) => matchesStatusFilter(run, statusFilter)) ?? [];
    const activeRunId = requestedRunId ?? filteredRuns[0]?.id;

    if (activeRunId) {
      const [detailResult, jobsResult, artifactsResult] = await Promise.allSettled([
        ctx.service.getRun(ctx.repository.id, activeRunId),
        ctx.service.listJobs(ctx.repository.id, activeRunId),
        ctx.service.listArtifacts(ctx.repository.id, activeRunId),
      ]);
      if (detailResult.status === "fulfilled") detail = detailResult.value;
      else detailError = errorMessage(detailResult.reason);
      if (jobsResult.status === "fulfilled") jobs = jobsResult.value;
      else jobsError = errorMessage(jobsResult.reason);
      if (artifactsResult.status === "fulfilled") artifacts = artifactsResult.value;
      else artifactsError = errorMessage(artifactsResult.reason);
    }
  }

  const filteredRuns = allRuns?.filter((run) => matchesStatusFilter(run, statusFilter)) ?? [];
  const totalPages = Math.max(1, Math.ceil(filteredRuns.length / PAGE_SIZE));
  const currentPage = Math.min(requestedPage, totalPages);
  const pageRuns = filteredRuns.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const selectedRunId = requestedRunId ?? filteredRuns[0]?.id;
  const activeRepoUrl = ctx.state === "ready" && ctx.repository ? repoUrl(ctx.repository) : "";

  return (
    <AppShell pageTitle="Exécutions" connected={connected} userLogin={userLogin}>
      <div className="content">
        <div className="page-header">
          <div>
            <span className="section-kicker">HISTORIQUE &amp; ARTEFACTS</span>
            <h1>
              Exécutions<span className="accent">.</span>
            </h1>
            <p className="page-lead">
              Consultez les exécutions passées, inspectez le détail des jobs et téléchargez
              directement les artefacts générés.
            </p>
          </div>
          {ctx.state === "ready" && ctx.repository && (
            <div className="page-header-actions">
              <Link
                className="availability"
                href={buildExecutionsHref({
                  repository: ctx.repository.id,
                  workflow: params.workflow,
                  status: statusFilter,
                  run: selectedRunId,
                  page: currentPage,
                })}
              >
                <Icon name="refresh" size={14} /> Actualiser
              </Link>
              <Link className="availability" href={`/workflows?repository=${ctx.repository.id}`}>
                <Icon name="workflow" size={14} /> Voir les workflows
              </Link>
            </div>
          )}
        </div>

        {ctx.state === "unconfigured" && <ConnectionPrompt configured={false} />}
        {ctx.state === "unauthenticated" && <ConnectionPrompt configured={true} />}
        {ctx.state === "error" && <GitHubErrorState message={ctx.error} />}

        {ctx.state === "ready" && (
          <>
            <RepositoryBar
              action="/executions"
              userLogin={ctx.user.login}
              repositories={ctx.repositories}
              repository={ctx.repository}
              invalidRepository={ctx.invalidRepository}
            />

            {!ctx.repository ? (
              <StateBox>
                <div>
                  <h3>Sélectionnez un dépôt</h3>
                  <p>
                    Choisissez un dépôt GitHub ci-dessus pour parcourir l’historique de ses
                    exécutions et récupérer ses artefacts.
                  </p>
                </div>
              </StateBox>
            ) : (
              <>
                <form className="filter-bar" action="/executions" method="get">
                  <input type="hidden" name="repository" value={ctx.repository.id} />
                  {workflows && workflows.length > 0 && (
                    <div className="filter-field">
                      <label htmlFor="filter-workflow">Workflow</label>
                      <select
                        id="filter-workflow"
                        name="workflow"
                        defaultValue={workflowFilterId?.toString() ?? ""}
                      >
                        <option value="">Tous les workflows</option>
                        {workflows.map((wf) => (
                          <option key={wf.id} value={wf.id}>
                            {wf.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="filter-field">
                    <label htmlFor="filter-status">Statut</label>
                    <select id="filter-status" name="status" defaultValue={statusFilter}>
                      <option value="all">Tous les statuts</option>
                      <option value="success">Succès</option>
                      <option value="failure">Échec</option>
                      <option value="in_progress">En cours / file d’attente</option>
                      <option value="cancelled">Annulée / ignorée</option>
                    </select>
                  </div>
                  <button className="button button-primary button-sm" type="submit">
                    Filtrer
                  </button>
                  {(workflowFilterId || statusFilter !== "all") && (
                    <Link
                      className="text-link"
                      href={`/executions?repository=${ctx.repository.id}`}
                    >
                      Réinitialiser
                    </Link>
                  )}
                </form>

                {runError ? (
                  <StateBox>
                    <p>{runError}</p>
                  </StateBox>
                ) : filteredRuns.length === 0 ? (
                  <StateBox>
                    <div>
                      <h3>Aucune exécution correspondante</h3>
                      <p>
                        {allRuns?.length
                          ? "Aucune exécution ne correspond aux filtres sélectionnés."
                          : "Aucune exécution trouvée pour ce dépôt."}
                      </p>
                    </div>
                  </StateBox>
                ) : (
                  <div className="master-detail">
                    <aside className="master-panel" aria-label="Historique des exécutions">
                      <div className="panel-header">
                        <h2>Exécutions ({filteredRuns.length})</h2>
                        <span className="muted-meta">
                          Page {currentPage}/{totalPages}
                        </span>
                      </div>
                      <ul className="selectable-list">
                        {pageRuns.map((run) => {
                          const isSelected = selectedRunId === run.id;
                          return (
                            <li key={run.id}>
                              <Link
                                className={`selectable-item ${isSelected ? "selectable-item-active" : ""}`}
                                href={buildExecutionsHref({
                                  repository: ctx.repository?.id ?? 0,
                                  workflow: params.workflow,
                                  status: statusFilter,
                                  run: run.id,
                                  page: currentPage,
                                })}
                                aria-current={isSelected ? "true" : undefined}
                              >
                                <div className="selectable-item-top">
                                  <strong>{run.displayTitle ?? run.name}</strong>
                                  <span
                                    className={`badge badge-${statusTone(run.status, run.conclusion)}`}
                                  >
                                    {statusLabel(run.status, run.conclusion)}
                                  </span>
                                </div>
                                <div className="selectable-item-meta">
                                  <span>
                                    {run.name}
                                    {run.runNumber ? ` #${run.runNumber}` : ""}
                                  </span>
                                  <span className="pill">{eventLabel(run.event)}</span>
                                </div>
                                <div className="selectable-item-sub">
                                  {run.headBranch && <span className="mono">{run.headBranch}</span>}
                                  <span>{formatDate(run.createdAt)}</span>
                                </div>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>

                      {totalPages > 1 && (
                        <div className="pagination">
                          {currentPage > 1 ? (
                            <Link
                              className="availability"
                              href={buildExecutionsHref({
                                repository: ctx.repository.id,
                                workflow: params.workflow,
                                status: statusFilter,
                                page: currentPage - 1,
                              })}
                            >
                              ← Précédent
                            </Link>
                          ) : (
                            <span />
                          )}
                          <span className="muted-meta">
                            {currentPage} / {totalPages}
                          </span>
                          {currentPage < totalPages ? (
                            <Link
                              className="availability"
                              href={buildExecutionsHref({
                                repository: ctx.repository.id,
                                workflow: params.workflow,
                                status: statusFilter,
                                page: currentPage + 1,
                              })}
                            >
                              Suivant →
                            </Link>
                          ) : (
                            <span />
                          )}
                        </div>
                      )}
                    </aside>

                    <div className="detail-panel" id="run-detail">
                      {detailError ? (
                        <StateBox>
                          <p>{detailError}</p>
                        </StateBox>
                      ) : (
                        detail && (
                          <>
                            <section className="detail-card">
                              <div className="detail-header">
                                <div>
                                  <div className="pill-row">
                                    <span
                                      className={`badge badge-${statusTone(detail.status, detail.conclusion)}`}
                                    >
                                      {statusLabel(detail.status, detail.conclusion)}
                                    </span>
                                    <span className="pill">{eventLabel(detail.event)}</span>
                                    {detail.headBranch && (
                                      <span className="pill mono">{detail.headBranch}</span>
                                    )}
                                    {detail.runNumber && (
                                      <span className="pill mono">#{detail.runNumber}</span>
                                    )}
                                  </div>
                                  <h2>{detail.displayTitle ?? detail.name}</h2>
                                  <p className="muted-meta">
                                    Workflow : <strong>{detail.name}</strong>
                                    {detail.actor ? ` · Déclenchée par ${detail.actor}` : ""} · Créée
                                    le {formatDate(detail.createdAt)}
                                  </p>
                                </div>
                                <div className="detail-actions">
                                  {detail.workflowId && (
                                    <Link
                                      className="availability"
                                      href={`/workflows?repository=${ctx.repository.id}&workflow=${detail.workflowId}`}
                                    >
                                      <Icon name="workflow" size={14} /> Voir le graphe Mermaid
                                    </Link>
                                  )}
                                  <a
                                    className="availability"
                                    href={`${repoUrl(ctx.repository)}/actions/runs/${detail.id}`}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    Journaux sur GitHub <Icon name="external" size={13} />
                                  </a>
                                </div>
                              </div>
                            </section>

                            <section className="detail-card" id="artifacts" aria-labelledby="artifacts-heading">
                              <div className="card-heading-row">
                                <div className="card-heading">
                                  <span className="section-kicker">RÉCUPÉRATION DES FICHIERS</span>
                                  <h3 id="artifacts-heading">
                                    Artefacts{artifacts ? ` (${artifacts.length})` : ""}
                                    <span className="accent">.</span>
                                  </h3>
                                </div>
                                <a
                                  className="text-link"
                                  href={`${repoUrl(ctx.repository)}/actions/runs/${detail.id}#artifacts`}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  Voir sur GitHub <Icon name="external" size={13} />
                                </a>
                              </div>

                              {artifactsError ? (
                                <StateBox>
                                  <p>{artifactsError}</p>
                                </StateBox>
                              ) : artifacts && artifacts.length > 0 ? (
                                <ul className="artifact-list">
                                  {artifacts.map((artifact) => (
                                    <li key={artifact.id} className="artifact-item">
                                      <div className="artifact-info">
                                        <span className="artifact-icon">
                                          <Icon name="box" size={18} />
                                        </span>
                                        <div>
                                          <strong>{artifact.name}</strong>
                                          <p className="muted-meta">
                                            {formatBytes(artifact.size_in_bytes)}
                                            {artifact.expires_at && !artifact.expired
                                              ? ` · Expire le ${formatDate(artifact.expires_at)}`
                                              : ""}
                                            {artifact.expired ? " · Expiré" : ""}
                                          </p>
                                        </div>
                                      </div>
                                      {artifact.expired ? (
                                        <span className="badge badge-muted">Expiré</span>
                                      ) : (
                                        <a
                                          className="button button-primary button-sm"
                                          href={`/api/artifacts/${artifact.id}?repository=${ctx.repository?.id}`}
                                          download
                                        >
                                          <Icon name="download" size={14} /> Télécharger (.zip)
                                        </a>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <StateBox>
                                  <p>Aucun artefact n’a été produit par cette exécution.</p>
                                </StateBox>
                              )}
                            </section>

                            <section className="detail-card" aria-labelledby="jobs-heading">
                              <div className="card-heading">
                                <span className="section-kicker">DÉROULEMENT</span>
                                <h3 id="jobs-heading">
                                  Jobs et étapes{jobs ? ` (${jobs.length})` : ""}
                                  <span className="accent">.</span>
                                </h3>
                              </div>

                              {jobsError ? (
                                <StateBox>
                                  <p>{jobsError}</p>
                                </StateBox>
                              ) : jobs && jobs.length > 0 ? (
                                <ul className="job-list">
                                  {jobs.map((job) => (
                                    <li key={job.id} className="job-item">
                                      <div className="job-item-head">
                                        <div>
                                          <a
                                            className="job-link"
                                            href={`${activeRepoUrl}/actions/runs/${detail.id}/job/${job.id}`}
                                            target="_blank"
                                            rel="noreferrer"
                                          >
                                            {job.name} <Icon name="external" size={12} />
                                          </a>
                                        </div>
                                        <span
                                          className={`badge badge-${statusTone(job.status, job.conclusion)}`}
                                        >
                                          {statusLabel(job.status, job.conclusion)}
                                        </span>
                                      </div>
                                      {job.steps && job.steps.length > 0 ? (
                                        <ol className="step-list">
                                          {job.steps.map((step) => (
                                            <li key={step.number}>
                                              <span className="step-name">{step.name}</span>
                                              <span
                                                className={`badge badge-${statusTone(step.status, step.conclusion)}`}
                                              >
                                                {statusLabel(step.status, step.conclusion)}
                                              </span>
                                            </li>
                                          ))}
                                        </ol>
                                      ) : (
                                        <p className="muted-meta">Aucune étape disponible.</p>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <StateBox>
                                  <p>Aucun job disponible pour cette exécution.</p>
                                </StateBox>
                              )}
                            </section>
                          </>
                        )
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
