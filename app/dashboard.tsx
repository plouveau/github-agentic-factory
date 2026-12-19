import { createGitHubService, GitHubError, type Artifact, type Job, type Repository, type Run, type Workflow } from "../lib/github";
import type { WorkflowInput } from "../lib/workflow-inputs";

function message(error: unknown) {
  return error instanceof GitHubError ? error.message : "Une erreur inattendue s’est produite. Réessayez.";
}

function State({ children }: { children: React.ReactNode }) {
  return <div className="empty-state" role="status">{children}</div>;
}

function repoUrl(repository: Repository) {
  return `https://github.com/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.name)}`;
}

export async function Dashboard({ token, selected, selectedRun, selectedWorkflow, selectedRef, dispatchResult }: { token: string; selected?: string; selectedRun?: string; selectedWorkflow?: string; selectedRef?: string; dispatchResult?: string }) {
  const service = createGitHubService(token);
  let user: { login: string };
  let repositories: Repository[];
  try {
    [user, repositories] = await Promise.all([service.getUser(), service.listRepositories()]);
  } catch (error) {
    return <section className="activity-section" id="workflows"><State><div><h3>Impossible de consulter GitHub</h3><p>{message(error)}</p><a className="text-link" href="/api/auth/login">Se reconnecter à GitHub →</a><form method="post" action="/api/auth/logout"><button className="availability" type="submit">Se déconnecter</button></form></div></State></section>;
  }
  const selectedId = selected && /^\d+$/.test(selected) ? Number(selected) : undefined;
  const repository = repositories.find((item) => item.id === selectedId);
  let workflows: Workflow[] | undefined;
  let runs: Run[] | undefined;
  let workflowError: string | undefined;
  let runError: string | undefined;
  let detail: Run | undefined;
  let jobs: Job[] | undefined;
  let artifacts: Artifact[] | undefined;
  let detailError: string | undefined;
  let jobsError: string | undefined;
  let artifactsError: string | undefined;
  let branches: string[] | undefined;
  let branchesError: string | undefined;
  let inputs: WorkflowInput[] | null | undefined;
  let inputsError: string | undefined;
  if (repository) {
    const [workflowResult, runResult] = await Promise.allSettled([service.listWorkflows(repository.id), service.listRuns(repository.id)]);
    if (workflowResult.status === "fulfilled") workflows = workflowResult.value;
    else workflowError = message(workflowResult.reason);
    if (runResult.status === "fulfilled") runs = runResult.value;
    else runError = message(runResult.reason);
    try {
      branches = await service.listBranches(repository.id);
      if (selectedWorkflow && selectedRef) inputs = await service.getDispatchInputs(repository.id, Number(selectedWorkflow), selectedRef);
    } catch (error) {
      if (!branches) branchesError = message(error);
      else inputsError = message(error);
    }
    if (selectedRun) {
      const runId = /^\d+$/.test(selectedRun) ? Number(selectedRun) : NaN;
      const [detailResult, jobsResult, artifactsResult] = await Promise.allSettled([
        service.getRun(repository.id, runId), service.listJobs(repository.id, runId), service.listArtifacts(repository.id, runId),
      ]);
      if (detailResult.status === "fulfilled") detail = detailResult.value;
      else detailError = message(detailResult.reason);
      if (jobsResult.status === "fulfilled") jobs = jobsResult.value;
      else jobsError = message(jobsResult.reason);
      if (artifactsResult.status === "fulfilled") artifacts = artifactsResult.value;
      else artifactsError = message(artifactsResult.reason);
    }
  }

  return <>
    <section id="connection" className="connection-banner">
      <div className="banner-copy"><span className="section-kicker">GITHUB CONNECTÉ</span><h2>Connecté en tant que {user.login}</h2><p>Les données affichées proviennent de GitHub et dépendent de vos droits et de l’installation de l’application.</p></div>
      <form method="post" action="/api/auth/logout"><button className="availability" type="submit">Se déconnecter</button></form>
    </section>
    <section id="workflows" className="activity-section">
      <div className="section-heading"><div><span className="section-kicker">VOTRE ESPACE DE TRAVAIL</span><h2>Dépôt GitHub<span className="accent">.</span></h2></div></div>
      {repositories.length === 0 ? <State><div><h3>Aucun dépôt accessible</h3><p>Installez l’application GitHub sur un dépôt auquel vous avez accès, avec la permission Actions en lecture. Vérifiez également les autorisations de votre organisation.</p></div></State> :
        <form className="repository-form" action="/" method="get">
          <label htmlFor="repository">Sélectionner un dépôt</label>
          <select id="repository" name="repository" defaultValue={repository?.id.toString() ?? ""}>
            <option value="">Choisir un dépôt</option>
            {repositories.map((repo) => <option key={repo.id} value={repo.id}>{repo.fullName}</option>)}
          </select>
          <button className="button button-primary" type="submit">Afficher</button>
        </form>}
      {selected && !repository && <State><p>Ce dépôt est invalide ou n’est plus accessible. Sélectionnez un dépôt disponible.</p></State>}
    </section>
    {repository && <>
      <section className="activity-section" aria-labelledby="workflow-title">
        <div className="activity-heading"><div><span className="section-kicker">{repository.fullName}</span><h2 id="workflow-title">Workflows<span className="accent">.</span></h2></div></div>
        {workflowError ? <State><p>{workflowError}</p></State> : workflows?.length ? <ul className="data-list">{workflows.map((workflow) =>
          <li key={workflow.id}><div><a href={`${repoUrl(repository)}/actions/workflows/${encodeURIComponent(workflow.path.split("/").pop() ?? "")}`} target="_blank" rel="noreferrer">{workflow.name}</a><p>{workflow.path}</p></div><span>{workflow.state}</span></li>)}</ul> : <State><p>Aucun workflow trouvé pour ce dépôt.</p></State>}
      </section>
      <section id="launch" className="activity-section" aria-labelledby="launch-title">
        <div className="activity-heading"><div><span className="section-kicker">DÉCLENCHEMENT MANUEL</span><h2 id="launch-title">Lancer un workflow<span className="accent">.</span></h2></div></div>
        <p>La GitHub App doit disposer de la permission Actions en écriture et votre compte doit pouvoir écrire dans le dépôt. Ne saisissez pas de secrets dans les paramètres.</p>
        {dispatchResult && <State><p>{(new Map<string, string>([
          ["accepted", "GitHub a accepté la demande, mais n’a pas identifié l’exécution : son association n’est pas confirmée. Consultez l’historique avant de relancer."],
          ["uncertain", "La réponse de GitHub est incertaine : le lancement n’est pas confirmé. Consultez l’historique avant toute nouvelle tentative."],
          ["authorization", "Lancement refusé : vérifiez vos droits, la permission Actions et la disponibilité du workflow."],
          ["authentication", "Session GitHub expirée ou révoquée. Reconnectez-vous."],
          ["unavailable", "Lancement impossible : GitHub ou le workflow est indisponible. Consultez GitHub."],
          ["invalid", "Paramètres invalides ou workflow non pris en charge. Vérifiez le formulaire ou utilisez GitHub."],
        ])).get(dispatchResult) ?? "Résultat inconnu. Consultez l’historique GitHub."}</p></State>}
        {branchesError ? <State><p>{branchesError}</p></State> : branches?.length === 0 ? <State><p>Aucune branche accessible dans ce dépôt.</p></State> : branches && workflows && <form className="repository-form" action="/" method="get">
          <input type="hidden" name="repository" value={repository.id} />
          <label htmlFor="launch-workflow">Workflow</label>
          <select id="launch-workflow" name="workflow" defaultValue={selectedWorkflow ?? ""} required><option value="">Choisir un workflow</option>{workflows.filter((workflow) => workflow.state === "active").map((workflow) => <option key={workflow.id} value={workflow.id}>{workflow.name}</option>)}</select>
          <label htmlFor="launch-ref">Branche</label>
          <select id="launch-ref" name="ref" defaultValue={selectedRef ?? ""} required><option value="">Choisir une branche</option>{branches.map((branch) => <option key={branch} value={branch}>{branch}</option>)}</select>
          <button className="button button-primary" type="submit">Vérifier les paramètres</button>
        </form>}
        {inputsError && <State><p>{inputsError}</p></State>}
        {inputs === null && <State><p>Ce workflow ne déclare pas workflow_dispatch sur cette branche. GitHub exige également cette déclaration sur la branche par défaut.</p></State>}
        {inputs && selectedWorkflow && selectedRef && <form action="/api/dispatch" method="post" className="repository-form">
          <input type="hidden" name="repository" value={repository.id} /><input type="hidden" name="workflow" value={selectedWorkflow} /><input type="hidden" name="ref" value={selectedRef} />
          <p>Branche : {selectedRef} · Les paramètres sont relus et vérifiés au moment du lancement.</p>
          {inputs.length === 0 && <p>Ce workflow ne définit aucun paramètre.</p>}
          {inputs.map((input) => <div key={input.name}>
            <label htmlFor={`input-${input.name}`}>{input.name}{input.required ? " *" : ""} {input.description}</label>
            {input.type === "choice" || input.type === "boolean" ? <select id={`input-${input.name}`} name={`input:${input.name}`} defaultValue={input.defaultValue ?? ""} required={input.required && input.defaultValue === undefined}>
              <option value="">Utiliser la valeur par défaut</option>{(input.type === "boolean" ? ["true", "false"] : input.options).map((option) => <option key={option} value={option}>{option}</option>)}
            </select> : <input id={`input-${input.name}`} name={`input:${input.name}`} type={input.type === "number" ? "number" : "text"} step={input.type === "number" ? "any" : undefined} defaultValue={input.defaultValue ?? ""} required={input.required && input.defaultValue === undefined} />}
          </div>)}
          <button className="button button-primary" type="submit">Lancer sur GitHub</button>
        </form>}
        <p><a className="text-link" href={`${repoUrl(repository)}/actions`} target="_blank" rel="noreferrer">Ouvrir les workflows sur GitHub →</a></p>
      </section>
      <section id="activity" className="activity-section" aria-labelledby="activity-title">
        <div className="activity-heading"><div><span className="section-kicker">HISTORIQUE GITHUB</span><h2 id="activity-title">Exécutions<span className="accent">.</span></h2></div><a className="text-link" href={`/?repository=${repository.id}#activity`}>Actualiser →</a></div>
        {runError ? <State><p>{runError}</p></State> : runs?.length ? <ul className="data-list">{runs.map((run) =>
          <li key={run.id}><div><a href={`/?repository=${repository.id}&run=${run.id}#run-detail`}>{run.name}</a><p>{run.createdAt}</p></div><span>{run.conclusion ?? run.status}</span></li>)}</ul> : <State><p>Aucune exécution trouvée pour ce dépôt.</p></State>}
      </section>
      {selectedRun && <section id="run-detail" className="activity-section" aria-labelledby="run-title">
        <div className="activity-heading"><div><span className="section-kicker">DÉTAIL DE L’EXÉCUTION</span><h2 id="run-title">{detail?.name ?? "Exécution"}<span className="accent">.</span></h2></div>
          <a className="text-link" href={`/?repository=${repository.id}&run=${encodeURIComponent(selectedRun)}#run-detail`}>Actualiser →</a></div>
        {detailError ? <State><p>{detailError}</p></State> : detail && <>
          <p>Statut : {detail.status}{detail.conclusion ? ` · Résultat : ${detail.conclusion}` : ""} · Créée le {detail.createdAt}</p>
          <p><a className="text-link" href={`${repoUrl(repository)}/actions/runs/${detail.id}`} target="_blank" rel="noreferrer">Ouvrir l’exécution et ses journaux sur GitHub →</a></p>
          <h3>Jobs et étapes</h3>
          {jobsError ? <State><p>{jobsError}</p></State> : jobs?.length ? <ul className="data-list">{jobs.map((job) =>
            <li key={job.id}><div><a href={`${repoUrl(repository)}/actions/runs/${detail.id}/job/${job.id}`} target="_blank" rel="noreferrer">{job.name} · Journaux sur GitHub</a>
              {job.steps?.length ? <ol>{job.steps.map((step) => <li key={step.number}>{step.name} — {step.conclusion ?? step.status}</li>)}</ol> : <p>Aucune étape disponible.</p>}</div><span>{job.conclusion ?? job.status}</span></li>)}</ul> : <State><p>Aucun job disponible pour cette exécution.</p></State>}
          <div id="artifacts"><h3>Artefacts</h3>
            {artifactsError ? <State><p>{artifactsError}</p></State> : artifacts?.length ? <ul className="data-list">{artifacts.map((artifact) =>
              <li key={artifact.id}><div>{artifact.name}<p>{artifact.size_in_bytes} octets{artifact.expired ? " · Expiré" : ""}</p></div></li>)}</ul> : <State><p>Aucun artefact disponible pour cette exécution.</p></State>}
            <p><a className="text-link" href={`${repoUrl(repository)}/actions/runs/${detail.id}#artifacts`} target="_blank" rel="noreferrer">Consulter ou télécharger les artefacts sur GitHub →</a></p>
          </div>
        </>}
      </section>}
      {!selectedRun && <section id="artifacts" className="activity-section"><State><p>Sélectionnez une exécution pour consulter ses artefacts.</p></State></section>}
    </>}
  </>;
}
