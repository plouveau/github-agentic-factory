"use client";

import type { Repository } from "../lib/github";

export function RepositorySelect({ repositories, defaultValue }: { repositories: Repository[]; defaultValue: string }) {
  return (
    <select id="repository" name="repository" defaultValue={defaultValue} onChange={(event) => event.currentTarget.form?.requestSubmit()}>
      <option value="">Choisir un dépôt</option>
      {repositories.map((repo) => <option key={repo.id} value={repo.id}>{repo.fullName}</option>)}
    </select>
  );
}
