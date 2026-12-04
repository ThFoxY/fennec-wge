---
name: deploy
description: Deploy or check the deployment of Fennec's documentation site on GitHub Pages, and troubleshoot it. Use when the user asks to deploy, publish or fix the docs site.
---

# Deploy the docs site

The docs site is built by VitePress (`apps/docs`, content in `docs/`) and deployed to
GitHub Pages by `.github/workflows/docs.yml`, at https://thfoxy.github.io/fennec-wge/.

## Normal deployment

Every push to `main` that changes `docs/`, `apps/docs/` or the workflow deploys the site.
Nothing to do by hand.

## Manual deployment

1. Build locally first: `pnpm docs:build`. Fix any error (dead links fail the build).
2. Ask the maintainer to run the "Docs" workflow from the Actions tab
   (`workflow_dispatch`), or run `gh workflow run docs.yml` if they allow it.
3. Watch it: `gh run list --workflow docs.yml --limit 1`, then `gh run watch <id>`.

## Check

1. Open the site URL and the pages you changed.
2. Check that links work and the search finds the new content.

## Troubleshooting

| Symptom                                             | Fix                                                                        |
| --------------------------------------------------- | -------------------------------------------------------------------------- |
| Workflow fails at "deploy" with a permissions error | Repository Settings → Pages → Source must be "GitHub Actions" (maintainer) |
| Build fails on a dead link                          | Fix the link. Links to files outside `docs/` must be full GitHub URLs      |
| Pages show without styles                           | `base` in `apps/docs/.vitepress/config.ts` must match the repository name  |
| Vue cannot be resolved                              | Check `publicHoistPattern` in `pnpm-workspace.yaml` still lists `vue`      |

From M12, exported web games are deployed separately; this skill will cover them then.
