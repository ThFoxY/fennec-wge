# ADR-0016: Define Fennec's own readable event text syntax

- Status: Accepted
- Date: 2026-11-29
- Deciders: @ThFoxY
- Source: decision D16 of the [project brief](https://github.com/ThFoxY/fennec-wge/blob/main/docs/archive/2026-11-29-project-brief.md)

## Context

Events must diff and merge well, and advanced users want to read and write them as text.

## Decision

Event sheets are stored in a Fennec text syntax that the visual editor and humans both read and write. It is the seed of a future scripting language. Its grammar is defined by an ADR in M4.

## Consequences

- The visual editor and the text form share one model; neither is a second-class view.
