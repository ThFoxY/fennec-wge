# ADR-0023: Export desktop games with a prebuilt Fennec player

- Status: Accepted
- Date: 2026-11-29
- Deciders: @ThFoxY
- Source: decision D23 of the [project brief](https://github.com/ThFoxY/fennec-wge/blob/main/docs/archive/2026-11-29-project-brief.md)

## Context

Building a Tauri app per game would require the Rust toolchain on every user's machine.

## Decision

Desktop export packages the game bundle with a prebuilt Fennec player (`apps/player`) for each OS.

## Consequences

- Users need no toolchain to export or play.
- The player is built and released by Fennec's own CI.
