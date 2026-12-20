import Link from "next/link";
import { AppShell } from "../components/app-shell";
import {
  ConnectionPrompt,
  errorMessage,
  GitHubErrorState,
  loadGitHubContext,
  RepositoryBar,
  repoUrl,
  StateBox,
} from "../components/github-context";
import { Icon } from "../components/icons";
import { MermaidDiagram } from "../components/mermaid-diagram";
import type { Workflow, WorkflowSource } from "../../lib/github";
import { workflowInputs, type WorkflowInput } from "../../lib/workflow-inputs";
import {
  buildWorkflowMermaid,
  parseWorkflowDefinition,
  shouldShowStepsByDefault,
  type ParsedWorkflow,
} from "../../lib/workflow-parser";

export const dynamic = "force-dynamic";

const DISPATCH_MESSAGES = new Map<string, string>([
  [
    "accepted",
    "GitHub a accepté la demande, mais n’a pas identifié l’exécution : son association n’est pas confirmée. Consultez la page Exécutions avant de relancer.",
  ],
  [
    "uncertain",
    "La réponse de GitHub est incertaine : le lancement n’est pas confirmé. Consultez la page Exécutions avant toute nouvelle tentative.",
  ],
  [
    "authorization",
    "Lancement refusé : vérifiez vos droits, la permission Actions en écriture et la disponibilité du workflow.",
  ],
  ["authentication", "Session GitHub expirée ou révoquée. Reconnectez-vous."],
  ["unavailable", "Lancement impossible : GitHub ou le workflow est indisponible. Consultez GitHub."],
  ["invalid", "Paramètres invalides ou workflow non pris en charge. Vérifiez le formulaire ou utilisez GitHub."],
]);

function workflowStateLabel(state: string): string {
  const labels: Record<string, string> = {
    active: "Actif",
    disabled_manually: "Désactivé",
    disabled_inactivity: "Inactif",
    disabled_fork: "Désactivé (fork)",
    deleted: "Supprimé",
  };
  return labels[state] ?? state;
}

export default async function WorkflowsPage({
  searchParams,
}: {
  searchParams: Promise<{
    repository?: string;
    workflow?: string;
    ref?: string;
    dispatch?: string;
  }>;
}) {
  const params = await searchParams;
  const ctx = await loadGitHubContext(params.repository);
  const connected = ctx.state === "ready" || ctx.state === "error";
  const userLogin = ctx.state === "ready" ? ctx.user.login : undefined;

  let workflows: Workflow[] | undefined;
  let workflowError: string | undefined;
  let branches: string[] | undefined;
  let branchesError: string | undefined;
  let selectedWorkflow: Workflow | undefined;
  let selectedRef: string | undefined;
  let sourceResult: WorkflowSource | undefined;
  let sourceError: string | undefined;
  let parsed: ParsedWorkflow | undefined;
  let parseError: string | undefined;
  let dispatchSchema: WorkflowInput[] | null | undefined;
  let dispatchSchemaError: string | undefined;

  if (ctx.state === "ready" && ctx.repository) {
    const [wfResult, branchResult] = await Promise.allSettled([
      ctx.service.listWorkflows(ctx.repository.id),
      ctx.service.listBranches(ctx.repository.id),
    ]);
    if (wfResult.status === "fulfilled") workflows = wfResult.value;
    else workflowError = errorMessage(wfResult.reason);
    if (branchResult.status === "fulfilled") branches = branchResult.value;
    else branchesError = errorMessage(branchResult.reason);

    if (workflows && workflows.length > 0) {
      const requestedId = params.workflow && /^\d+$/.test(params.workflow) ? Number(params.workflow) : undefined;
      selectedWorkflow =
        (requestedId ? workflows.find((wf) => wf.id === requestedId) : undefined) ??
        workflows.find((wf) => wf.state === "active") ??
        workflows[0];

      const requestedRef = params.ref && branches?.includes(params.ref) ? params.ref : undefined;
      const defaultBranch =
        ctx.repository.defaultBranch && branches?.includes(ctx.repository.defaultBranch)
          ? ctx.repository.defaultBranch
          : branches?.[0];
      selectedRef = requestedRef ?? defaultBranch;

      if (selectedWorkflow) {
        try {
          sourceResult = await ctx.service.getWorkflowSource(
            ctx.repository.id,
            selectedWorkflow.id,
            requestedRef,
          );
          if (sourceResult.source) {
            try {
              parsed = parseWorkflowDefinition(sourceResult.source, selectedWorkflow.name);
            } catch (error) {
              parseError = error instanceof Error ? error.message : "Impossible d’analyser la définition YAML.";
            }
            if (selectedWorkflow.state === "active") {
              try {
                dispatchSchema = workflowInputs(sourceResult.source);
              } catch {
                dispatchSchemaError =
                  "Définition ou paramètres workflow_dispatch non pris en charge par le formulaire. Lancez-le depuis GitHub.";
              }
            }
          }
        } catch (error) {
          sourceError = errorMessage(error);
        }
      }
    }
  }

  const jobsChart = parsed ? buildWorkflowMermaid(parsed, { direction: "LR", includeSteps: false }) : null;
  const detailedChart = parsed ? buildWorkflowMermaid(parsed, { direction: "LR", includeSteps: true }) : null;
  const hasSteps = Boolean(parsed?.jobs.some((job) => job.steps.length > 0));

  return (
    <AppShell pageTitle="Workflows" connected={connected} userLogin={userLogin}>
      <div className="content">
        <div className="page-header">
          <div>
            <span className="section-kicker">ARCHITECTURE &amp; DÉCLENCHEURS</span>
            <h1>
              Workflows<span className="accent">.</span>
            </h1>
            <p className="page-lead">
              Explorez les workflows du dépôt, visualisez leur graphe Mermaid et vérifiez leurs
              conditions d’activation (issue ouverte, PR ouverte, planification, manuel).
            </p>
          </div>
          {ctx.state === "ready" && ctx.repository && (
            <div className="page-header-actions">
              <Link className="availability" href={`/executions?repository=${ctx.repository.id}`}>
                <Icon name="activity" size={14} /> Voir les exécutions
              </Link>
              <a
                className="availability"
                href={`${repoUrl(ctx.repository)}/actions`}
                target="_blank"
                rel="noreferrer"
              >
                Ouvrir sur GitHub <Icon name="external" size={13} />
              </a>
            </div>
          )}
        </div>

        {ctx.state === "unconfigured" && <ConnectionPrompt configured={false} />}
        {ctx.state === "unauthenticated" && <ConnectionPrompt configured={true} />}
        {ctx.state === "error" && <GitHubErrorState message={ctx.error} />}

        {ctx.state === "ready" && (
          <>
            <RepositoryBar
              action="/workflows"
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
                    Choisissez un dépôt GitHub ci-dessus pour lister ses workflows, afficher leur
                    diagramme Mermaid et consulter leurs conditions d’activation.
                  </p>
                </div>
              </StateBox>
            ) : workflowError ? (
              <StateBox>
                <p>{workflowError}</p>
              </StateBox>
            ) : !workflows?.length ? (
              <StateBox>
                <div>
                  <h3>Aucun workflow trouvé</h3>
                  <p>Ce dépôt ne déclare aucun workflow GitHub Actions dans `.github/workflows`.</p>
                </div>
              </StateBox>
            ) : (
              <div className="master-detail">
                <aside className="master-panel" aria-label="Liste des workflows">
                  <div className="panel-header">
                    <h2>Workflows ({workflows.length})</h2>
                    <span className="muted-meta">{ctx.repository.fullName}</span>
                  </div>
                  <ul className="selectable-list">
                    {workflows.map((wf) => {
                      const isSelected = selectedWorkflow?.id === wf.id;
                      const isAgentic = wf.path.endsWith(".lock.yml");
                      const fileName = wf.path.split("/").pop() ?? wf.path;
                      return (
                        <li key={wf.id}>
                          <Link
                            className={`selectable-item ${isSelected ? "selectable-item-active" : ""}`}
                            href={`/workflows?repository=${ctx.repository?.id}&workflow=${wf.id}${params.ref ? `&ref=${encodeURIComponent(params.ref)}` : ""}`}
                            aria-current={isSelected ? "true" : undefined}
                          >
                            <div className="selectable-item-top">
                              <strong>{wf.name}</strong>
                              <span
                                className={`badge badge-${wf.state === "active" ? "success" : "muted"}`}
                              >
                                {workflowStateLabel(wf.state)}
                              </span>
                            </div>
                            <div className="selectable-item-meta">
                              <span className="mono">{fileName}</span>
                              {isAgentic && <span className="pill pill-accent">Agentique</span>}
                            </div>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </aside>

                <div className="detail-panel">
                  {selectedWorkflow && (
                    <>
                      <section className="detail-card">
                        <div className="detail-header">
                          <div>
                            <div className="pill-row">
                              <span
                                className={`badge badge-${selectedWorkflow.state === "active" ? "success" : "muted"}`}
                              >
                                {workflowStateLabel(selectedWorkflow.state)}
                              </span>
                              {parsed?.agentic && (
                                <span className="pill pill-accent">
                                  Workflow Agentique
                                  {parsed.agentic.agentId ? ` · ${parsed.agentic.agentId}` : ""}
                                </span>
                              )}
                              {parsed?.hasManualDispatch && (
                                <span className="pill">Déclenchement manuel</span>
                              )}
                            </div>
                            <h2>{selectedWorkflow.name}</h2>
                            <p className="mono muted-meta">{selectedWorkflow.path}</p>
                            {parsed?.agentic?.description && (
                              <p className="detail-description">{parsed.agentic.description}</p>
                            )}
                            {parsed?.agentic?.intent && (
                              <p className="detail-intent">
                                <strong>Intention :</strong> {parsed.agentic.intent}
                              </p>
                            )}
                          </div>
                          <div className="detail-actions">
                            <Link
                              className="availability"
                              href={`/executions?repository=${ctx.repository.id}&workflow=${selectedWorkflow.id}`}
                            >
                              <Icon name="activity" size={14} /> Exécutions de ce workflow
                            </Link>
                            <a
                              className="availability"
                              href={`${repoUrl(ctx.repository)}/actions/workflows/${encodeURIComponent(selectedWorkflow.path.split("/").pop() ?? "")}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Sur GitHub <Icon name="external" size={13} />
                            </a>
                          </div>
                        </div>

                        {branches && branches.length > 0 && (
                          <form className="branch-form" action="/workflows" method="get">
                            <input type="hidden" name="repository" value={ctx.repository.id} />
                            <input type="hidden" name="workflow" value={selectedWorkflow.id} />
                            <label htmlFor="workflow-branch">
                              <Icon name="branch" size={14} /> Branche inspectée
                            </label>
                            <select
                              id="workflow-branch"
                              name="ref"
                              defaultValue={selectedRef ?? ""}
                            >
                              {branches.map((branch) => (
                                <option key={branch} value={branch}>
                                  {branch}
                                  {branch === ctx.repository?.defaultBranch ? " (défaut)" : ""}
                                </option>
                              ))}
                            </select>
                            <button className="availability" type="submit">
                              Charger la branche
                            </button>
                          </form>
                        )}
                        {branchesError && <p className="inline-warning">{branchesError}</p>}
                      </section>

                      {sourceError ? (
                        <StateBox>
                          <div>
                            <h3>Impossible de lire le fichier du workflow</h3>
                            <p>{sourceError}</p>
                          </div>
                        </StateBox>
                      ) : sourceResult?.source === null ? (
                        <StateBox>
                          <p>{sourceResult.reason}</p>
                        </StateBox>
                      ) : parseError ? (
                        <StateBox>
                          <p>{parseError}</p>
                        </StateBox>
                      ) : (
                        parsed && (
                          <>
                            <section className="detail-card" aria-labelledby="triggers-heading">
                              <div className="card-heading">
                                <span className="section-kicker">CONDITIONS D’ACTIVATION</span>
                                <h3 id="triggers-heading">
                                  Déclencheurs (`on`)<span className="accent">.</span>
                                </h3>
                              </div>

                              {parsed.triggers.length === 0 ? (
                                <p className="muted-meta">Aucun déclencheur détecté dans ce workflow.</p>
                              ) : (
                                <ul className="trigger-grid">
                                  {parsed.triggers.map((trigger) => (
                                    <li key={trigger.event} className="trigger-card">
                                      <div className="trigger-card-head">
                                        <span className="pill pill-accent mono">{trigger.event}</span>
                                        <span className="trigger-label">{trigger.label}</span>
                                      </div>
                                      <p className="trigger-summary">{trigger.summary}</p>
                                      <div className="trigger-details">
                                        {trigger.types.map((type) => (
                                          <span key={type} className="pill">
                                            type : {type}
                                          </span>
                                        ))}
                                        {trigger.branches.map((b) => (
                                          <span key={b} className="pill">
                                            branche : {b}
                                          </span>
                                        ))}
                                        {trigger.branchesIgnore.map((b) => (
                                          <span key={b} className="pill">
                                            sauf : {b}
                                          </span>
                                        ))}
                                        {trigger.tags.map((tag) => (
                                          <span key={tag} className="pill">
                                            tag : {tag}
                                          </span>
                                        ))}
                                        {trigger.paths.map((p) => (
                                          <span key={p} className="pill mono">
                                            chemin : {p}
                                          </span>
                                        ))}
                                        {trigger.schedules.map((cron) => (
                                          <span key={cron} className="pill mono">
                                            cron : {cron}
                                          </span>
                                        ))}
                                        {trigger.workflows.map((name) => (
                                          <span key={name} className="pill">
                                            workflow : {name}
                                          </span>
                                        ))}
                                      </div>
                                    </li>
                                  ))}
                                </ul>
                              )}

                              {(parsed.concurrency || parsed.permissions.length > 0 || parsed.agentic?.mcpTools.length) && (
                                <div className="meta-grid">
                                  {parsed.concurrency && (
                                    <div className="meta-block">
                                      <span className="meta-title">Concurrence</span>
                                      <p className="mono">{parsed.concurrency.group}</p>
                                      {parsed.concurrency.cancelInProgress !== undefined && (
                                        <p className="muted-meta">
                                          Annulation en cours :{" "}
                                          {parsed.concurrency.cancelInProgress ? "oui" : "non"}
                                        </p>
                                      )}
                                    </div>
                                  )}
                                  {parsed.permissions.length > 0 && (
                                    <div className="meta-block">
                                      <span className="meta-title">Permissions globales</span>
                                      <div className="pill-row">
                                        {parsed.permissions.map((perm) => (
                                          <span key={perm} className="pill mono">
                                            {perm}
                                          </span>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                  {parsed.agentic && parsed.agentic.mcpTools.length > 0 && (
                                    <div className="meta-block">
                                      <span className="meta-title">Safe outputs / Outils MCP</span>
                                      <div className="pill-row">
                                        {parsed.agentic.mcpTools.map((tool) => (
                                          <span key={tool} className="pill pill-accent mono">
                                            {tool}
                                          </span>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}
                            </section>

                            {jobsChart && detailedChart && (
                              <section className="detail-card" aria-labelledby="mermaid-heading">
                                <div className="card-heading">
                                  <span className="section-kicker">VISUALISATION MERMAID</span>
                                  <h3 id="mermaid-heading">
                                    Graphe du workflow<span className="accent">.</span>
                                  </h3>
                                </div>
                                <MermaidDiagram
                                  key={`${selectedWorkflow.id}-${selectedRef ?? "default"}`}
                                  jobsChart={jobsChart}
                                  detailedChart={detailedChart}
                                  defaultDetailed={shouldShowStepsByDefault(parsed)}
                                  hasSteps={hasSteps}
                                  workflowName={selectedWorkflow.name}
                                />
                              </section>
                            )}

                            <section className="detail-card" aria-labelledby="jobs-heading">
                              <div className="card-heading">
                                <span className="section-kicker">STRUCTURE DES JOBS</span>
                                <h3 id="jobs-heading">
                                  Jobs ({parsed.jobs.length})<span className="accent">.</span>
                                </h3>
                              </div>
                              {parsed.jobs.length === 0 ? (
                                <p className="muted-meta">Aucun job déclaré dans ce fichier.</p>
                              ) : (
                                <ul className="job-list">
                                  {parsed.jobs.map((job) => (
                                    <li key={job.id} className="job-item">
                                      <div className="job-item-head">
                                        <div>
                                          <strong>{job.name}</strong>
                                          {job.name !== job.id && (
                                            <span className="mono muted-meta"> ({job.id})</span>
                                          )}
                                        </div>
                                        <div className="pill-row">
                                          {job.runsOn && <span className="pill mono">{job.runsOn}</span>}
                                          {job.uses && <span className="pill mono">{job.uses}</span>}
                                          {job.environment && (
                                            <span className="pill pill-accent">
                                              env : {job.environment}
                                            </span>
                                          )}
                                          {job.needs.length > 0 && (
                                            <span className="pill">
                                              dépend de : {job.needs.join(", ")}
                                            </span>
                                          )}
                                        </div>
                                      </div>

                                      {job.condition && (
                                        <p className="job-condition">
                                          <span className="pill pill-warning">Condition (if)</span>
                                          <code className="mono">{job.condition}</code>
                                        </p>
                                      )}

                                      {job.steps.length > 0 && (
                                        <details className="job-steps-disclosure">
                                          <summary>
                                            Voir les {job.steps.length} étape
                                            {job.steps.length > 1 ? "s" : ""}
                                          </summary>
                                          <ol className="step-list">
                                            {job.steps.map((step) => (
                                              <li key={`${job.id}-${step.number}`}>
                                                <span className="step-name">{step.name}</span>
                                                <span className="mono muted-meta">
                                                  {step.kind === "action" ? step.detail : `run: ${step.detail}`}
                                                </span>
                                              </li>
                                            ))}
                                          </ol>
                                        </details>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </section>

                            <section id="launch" className="detail-card" aria-labelledby="launch-heading">
                              <div className="card-heading">
                                <span className="section-kicker">DÉCLENCHEMENT MANUEL</span>
                                <h3 id="launch-heading">
                                  Lancer ce workflow<span className="accent">.</span>
                                </h3>
                              </div>

                              {params.dispatch && (
                                <StateBox>
                                  <p>
                                    {DISPATCH_MESSAGES.get(params.dispatch) ??
                                      "Résultat inconnu. Consultez la page Exécutions."}
                                  </p>
                                </StateBox>
                              )}

                              {selectedWorkflow.state !== "active" ? (
                                <p className="muted-meta">
                                  Ce workflow n’est pas actif et ne peut pas être déclenché manuellement.
                                </p>
                              ) : dispatchSchemaError ? (
                                <StateBox>
                                  <p>{dispatchSchemaError}</p>
                                </StateBox>
                              ) : dispatchSchema === null ? (
                                <p className="muted-meta">
                                  Ce workflow ne déclare pas <code>workflow_dispatch</code> sur la
                                  branche <strong>{selectedRef ?? "par défaut"}</strong> (déclenchement
                                  automatique uniquement).
                                </p>
                              ) : dispatchSchema && selectedRef ? (
                                <form action="/api/dispatch" method="post" className="dispatch-form">
                                  <input type="hidden" name="repository" value={ctx.repository.id} />
                                  <input type="hidden" name="workflow" value={selectedWorkflow.id} />
                                  <input type="hidden" name="ref" value={selectedRef} />
                                  <p className="muted-meta">
                                    Branche : <strong>{selectedRef}</strong> · Nécessite la permission
                                    Actions en écriture. Ne saisissez pas de secrets dans les paramètres.
                                  </p>
                                  {dispatchSchema.length === 0 && (
                                    <p className="muted-meta">
                                      Ce workflow ne définit aucun paramètre supplémentaire.
                                    </p>
                                  )}
                                  {dispatchSchema.map((input) => (
                                    <div key={input.name} className="dispatch-field">
                                      <label htmlFor={`input-${input.name}`}>
                                        {input.name}
                                        {input.required ? " *" : ""}
                                        {input.description ? (
                                          <span className="muted-meta"> — {input.description}</span>
                                        ) : null}
                                      </label>
                                      {input.type === "choice" || input.type === "boolean" ? (
                                        <select
                                          id={`input-${input.name}`}
                                          name={`input:${input.name}`}
                                          defaultValue={input.defaultValue ?? ""}
                                          required={input.required && input.defaultValue === undefined}
                                        >
                                          <option value="">Utiliser la valeur par défaut</option>
                                          {(input.type === "boolean"
                                            ? ["true", "false"]
                                            : input.options
                                          ).map((option) => (
                                            <option key={option} value={option}>
                                              {option}
                                            </option>
                                          ))}
                                        </select>
                                      ) : (
                                        <input
                                          id={`input-${input.name}`}
                                          name={`input:${input.name}`}
                                          type={input.type === "number" ? "number" : "text"}
                                          step={input.type === "number" ? "any" : undefined}
                                          defaultValue={input.defaultValue ?? ""}
                                          required={input.required && input.defaultValue === undefined}
                                        />
                                      )}
                                    </div>
                                  ))}
                                  <div>
                                    <button className="button button-primary button-sm" type="submit">
                                      <Icon name="play" size={14} /> Lancer sur GitHub
                                    </button>
                                  </div>
                                </form>
                              ) : null}
                            </section>
                          </>
                        )
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
