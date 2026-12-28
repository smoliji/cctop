---
name: upgrade
description: Use when updating dependencies, fixing a vulnerability, or changing the Node versions or tooling of the cctop repo.
---

Do every upgrade on its own `upgrade/<yyyy-mm-dd>` branch in a separate worktree (`git worktree add ../cctop-upgrade -b upgrade/<date>`), never on `main`.

Fix a vulnerability in a transitive dependency through the lockfile (`pnpm update <pkg>`) first; reach for `pnpm.overrides` only when the parent's range does not allow the patched version.

Keep everything else on the latest stable release: runtime and dev dependencies (`pnpm outdated`), pnpm itself (`packageManager`), and the GitHub Actions in `.github/workflows`. Read the release notes of every major bump before taking it.

Stay compatible with every Node line that is currently LTS (active or maintenance, per https://github.com/nodejs/Release/blob/main/schedule.json): the CI matrix lists exactly those lines and `engines.node` starts at the oldest of them. Drop a line from both when it reaches end of life.

Before committing, `pnpm typecheck`, `pnpm test`, `pnpm build` and `pnpm audit` must pass.
