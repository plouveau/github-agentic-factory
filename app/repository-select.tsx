"use client";

export function RepositorySelect({ repositories, selectedId }: { repositories: { id: number; fullName: string }[]; selectedId: string }) {
  return <select id="repository" name="repository" defaultValue={selectedId} onChange={(event) => event.currentTarget.form?.requestSubmit()}>
    <option value="">Choisir un dépôt</option>
    {repositories.map((repo) => <option key={repo.id} value={repo.id}>{repo.fullName}</option>)}
  </select>;
}
