import { createGitHubService, GitHubError, type Repository, type Run, type Workflow } from "../lib/github";

function message(error: unknown) {
  return error instanceof GitHubError ? error.message : "Une erreur inattendue s’est produite. Réessayez.";
}

function State({ children }: { children: React.ReactNode }) {
  return <div className="empty-state" role="status">{children}</div>;
}

function repoUrl(repository: Repository) {
  return `https://github.com/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.name)}`;
}

export async function Dashboard({ token, selected }: { token: string; selected?: string }) {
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
  if (repository) {
    const [workflowResult, runResult] = await Promise.allSettled([service.listWorkflows(repository.id), service.listRuns(repository.id)]);
    if (workflowResult.status === "fulfilled") workflows = workflowResult.value;
    else workflowError = message(workflowResult.reason);
    if (runResult.status === "fulfilled") runs = runResult.value;
    else runError = message(runResult.reason);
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
      <section id="activity" className="activity-section" aria-labelledby="activity-title">
        <div className="activity-heading"><div><span className="section-kicker">HISTORIQUE GITHUB</span><h2 id="activity-title">Exécutions<span className="accent">.</span></h2></div></div>
        {runError ? <State><p>{runError}</p></State> : runs?.length ? <ul className="data-list">{runs.map((run) =>
          <li key={run.id}><div><a href={`${repoUrl(repository)}/actions/runs/${run.id}`} target="_blank" rel="noreferrer">{run.name}</a><p>{run.createdAt}</p></div><span>{run.conclusion ?? run.status}</span></li>)}</ul> : <State><p>Aucune exécution trouvée pour ce dépôt.</p></State>}
      </section>
    </>}
  </>;
}
