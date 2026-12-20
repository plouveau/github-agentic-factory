"use client";

import type { Repository } from "../lib/github";

type Props = { repositories: Pick<Repository, "id" | "fullName">[]; selectedId?: string };

export function RepositorySelect({ repositories, selectedId = "" }: Props) {
  return <select id="repository" name="repository" defaultValue={selectedId} onChange={(event) => { if (event.currentTarget.value) event.currentTarget.form?.requestSubmit(); }}>
    <option value="">Choisir un dépôt</option>
    {repositories.map((repo) => <option key={repo.id} value={repo.id}>{repo.fullName}</option>)}
  </select>;
}
