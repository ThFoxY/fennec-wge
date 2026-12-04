---
name: release
description: Prepare a Fennec release (v0.1.0 and later) with Changesets. Checks the release gate in ROADMAP.md, versions packages, writes the changelog, and prepares the tag and GitHub release for the maintainer. Use when the user asks to release or cut a version.
---

# Prepare a release

Only the maintainer pushes tags and publishes releases. This skill prepares everything and
stops before anything public happens.

## 1. Check the gate

1. Open ROADMAP.md and find the release (for example "Release gate for v0.1.0").
2. Check every box with evidence: milestones Done, example covered by golden replays,
   getting-started guide complete. If a box is not met, stop and report what is missing.
3. Check that `main` is green in CI on all three OSes.

## 2. Version

1. Create the branch `chore/release-v<version>` from an up-to-date `main`.
2. Run `pnpm changeset status` and review the pending changesets. Make sure each
   user-facing change since the last release has one.
3. Run `pnpm changeset version`. Review every bumped `package.json` and generated
   `CHANGELOG.md`. Versions stay 0.x.
4. Add the release to the root `CHANGELOG.md` with a short summary and a link to the
   GitHub release.
5. Run `pnpm install` (lockfile) and `pnpm verify`.

## 3. Hand off

Give the maintainer:

- the commit title: `chore(release): v<version>`;
- the pull request description: highlights, breaking changes, upgrade notes;
- after merge, the exact commands to tag: `git tag v<version>` and
  `git push origin v<version>`;
- the GitHub release notes, ready to paste.

From M12, the release workflow builds and attaches the web build and desktop players to the
GitHub release. Packages are never published to npm ([ADR-0035](../../../docs/adr/0035-no-npm-publishing.md)).
