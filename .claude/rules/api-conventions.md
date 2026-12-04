---
paths:
  - "packages/**"
---

# API conventions

## Package exports

- Each package exports its public API from `src/index.ts`. Its `package.json` `exports`
  map has the `@fennec-wge/source` condition (sources, for the workspace), then `types` and
  `default` (built files) ([ADR-0032](../../docs/adr/0032-workspace-package-conventions.md)).
- Adding a subpath export (`@fennec-wge/runtime/host`) needs a reason in the pull request.
- Anything not exported from `index.ts` is internal and may change at any time.

## Design

- Small, explicit, typed functions. Options objects for more than two optional parameters.
- Accept the narrowest type you need; return precise types.
- Pure functions where possible. Side effects (files, network, clock, DOM) stay at the
  edges: the CLI, the editor, the runtime host.
- Validate data at boundaries (files, network, user input) with Valibot, then trust typed
  data inside.
- IDs are opaque strings. Never derive meaning from them; never reference by array index.

## Plugin API

- Built-in objects and behaviors use the same public plugin API as community plugins
  ([ADR-0018](../../docs/adr/0018-built-in-objects-are-plugins.md)). If a built-in needs
  something the API does not offer, extend the API; never use a private shortcut.
- Plugins declare their conditions, actions, expressions and properties as data, so the
  editor, the compiler and the docs can list them.
- Plugin logic follows the determinism rules.

## Versioning and changes

- Versions stay 0.x until the format and APIs are stable. Breaking changes bump the minor
  version and are marked `!` in the commit type.
- Every user-facing change has a changeset describing it for users.
- Changing the public API of a package, or the plugin API, needs approval first, and an ADR
  when it changes the architecture.
