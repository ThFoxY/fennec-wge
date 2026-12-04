---
name: add-builtin-object
description: Add a built-in object (Active, Backdrop, Counter, Text, …) or behavior (8-direction, platform, …) to Fennec's plugins-core package, using the public plugin API. Use when a milestone adds a built-in or the user asks for a new one.
---

# Add a built-in object or behavior

Built-ins are plugins: they use the same public plugin API as community plugins
([ADR-0018](../../../docs/adr/0018-built-in-objects-are-plugins.md)). The plugin API is
defined in M3; read its ADR and `packages/plugins-core/src/index.ts` before starting. If the
API is missing something you need, stop and propose an API change. Never use a private
shortcut.

## Steps

1. **Check scope.** The object or behavior must be in the current milestone's scope in
   ROADMAP.md, or approved by the user.
2. **Design as data.** Write down its properties (named and typed, with defaults), its
   conditions, actions and expressions, and how it appears in the event text syntax. Zero
   configuration must give a useful result.
3. **Create the module** in `packages/plugins-core/src/objects/<name>/` or
   `packages/plugins-core/src/behaviors/<name>/`, kebab-case, with:
   - the plugin definition (declared conditions, actions, expressions, properties);
   - its components (plain, serializable data) and systems (logic run each tick);
   - `<name>.test.ts`.
4. **Register** it in the plugins-core entry point.
5. **Determinism.** Follow `.claude/rules/determinism.md`: tick-based time, seeded random,
   stable order, no I/O. `pnpm check:determinism` must pass.
6. **Tests.** Cover default behavior, every condition and action, edge cases, and a
   headless simulation that gives the same state hash twice.
7. **Docs.** Add a reference page in `docs/` (properties, conditions, actions, expressions,
   an example event), and update the list of built-ins.
8. **Changeset.** `pnpm changeset`, minor bump for `@fennec-wge/plugins-core`.
9. Run `pnpm verify`; run the `perf-auditor` subagent if the behavior runs per instance
   per tick (movement, collisions).

Commit title: `feat(plugins-core): add <name> object` or `… <name> behavior`.
