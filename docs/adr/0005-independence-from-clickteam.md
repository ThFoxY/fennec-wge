# ADR-0005: Stay fully independent of Clickteam

- Status: Accepted
- Date: 2026-11-29
- Deciders: @ThFoxY
- Source: decision D05 of the [project brief](https://github.com/ThFoxY/fennec-wge/blob/main/docs/archive/2026-11-29-project-brief.md)

## Context

Fennec keeps the teaching value of event-based tools such as Clickteam Fusion 2.5, but must have its own identity and stay legally safe.

## Decision

Fennec takes no code, assets, file format or branding from Clickteam products. There is no `.mfa` import. Only general, widely shared ideas are kept: events made of conditions and actions, implicit picking, ready-made behaviors.

## Consequences

- Users of other engines rebuild their games in Fennec rather than importing them.
- Docs may mention Fusion for comparison, never as an affiliation.
