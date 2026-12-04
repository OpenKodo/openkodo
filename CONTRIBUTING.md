# Contributing to OpenKodo Code

OpenKodo Code is an agent IDE for the OpenKodo subscription, forked from Orca
(MIT). This repository is public: keep pull requests focused and reviewable.

## Before you start

- Open an issue for anything larger than a small fix, so the approach can be
  agreed before you spend time on it.
- One change per pull request. Do not mix refactors with behaviour changes.

## Build and test

```bash
pnpm install
pnpm build
pnpm test
pnpm lint
pnpm typecheck
```

Run the ones that touch your change. A pull request that does not pass the
checks CI reports is not ready to merge.

## Pull requests

- Describe the user-visible problem, the fix, and how you verified it.
- Add or update tests for behaviour changes.
- Keep credentials, customer data, private endpoints and internal hostnames
  out of the repository. Use placeholders in tests and docs.
- Update documentation when behaviour or configuration changes.

## Upstream

This repository tracks Orca upstream. When syncing upstream changes, keep the
sync in its own pull request and describe any conflicts you resolved.

## Releases

Maintainers cut releases. Do not tag or publish from a pull request.
