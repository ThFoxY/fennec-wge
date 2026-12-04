# Changesets

This folder holds [Changesets](https://github.com/changesets/changesets): one small Markdown
file per user-facing change. They are turned into version bumps and changelog entries at
release time.

Add one with `pnpm changeset` when a pull request changes the behavior of a package.
Pure refactors, tests, CI and docs changes do not need one. See CONTRIBUTING.md.
