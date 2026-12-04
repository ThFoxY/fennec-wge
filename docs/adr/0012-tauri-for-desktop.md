# ADR-0012: Use Tauri 2 for the desktop app

- Status: Accepted
- Date: 2026-11-29
- Deciders: @ThFoxY
- Source: decision D12 of the [project brief](https://github.com/ThFoxY/fennec-wge/blob/main/docs/archive/2026-11-29-project-brief.md)

## Context

The editor must also run as a small desktop app with direct file access on every desktop OS.

## Decision

The desktop editor is a Tauri 2 shell around the web editor.

## Consequences

- Only desktop builds need the Rust toolchain; web contributors do not.
- Desktop work starts in M8.
