# ADR-0033: Enforce layer boundaries with a repository script

- Status: Proposed
- Date: 2026-12-04
- Deciders: @ThFoxY

## Context

The architecture has four layers, and each may only import from the layers below it. Tools such as dependency-cruiser would add many dependencies.

## Decision

`scripts/check-layers.ts` assigns every workspace package to a layer and fails CI when a manifest depends on a higher layer, when a source file imports an internal package it does not declare, or when a relative import leaves its package. Packages in the same layer may depend on each other; pnpm rejects cycles. `@fennec-wge/test-utils` may only be a dev dependency.

## Consequences

- A new package must be added to `PACKAGE_LAYERS` before CI passes.
