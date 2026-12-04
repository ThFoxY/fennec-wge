# ADR-0018: Implement built-in objects as plugins

- Status: Accepted
- Date: 2026-11-29
- Deciders: @ThFoxY
- Source: decision D18 of the [project brief](https://github.com/ThFoxY/fennec-wge/blob/main/docs/archive/2026-11-29-project-brief.md)

## Context

If built-ins use private APIs, community plugins are second-class and the plugin API is never tested.

## Decision

Built-in objects and behaviors live in `@fennec-wge/plugins-core` and use the same public plugin API as community plugins.

## Consequences

- The plugin API is exercised from day one.
- Third-party plugins are out of scope for v0.1 even though the API exists.
