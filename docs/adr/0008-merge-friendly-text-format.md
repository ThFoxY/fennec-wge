# ADR-0008: Use a merge-friendly text project format

- Status: Accepted
- Date: 2026-11-29
- Deciders: @ThFoxY
- Source: decision D08 of the [project brief](https://github.com/ThFoxY/fennec-wge/blob/main/docs/archive/2026-11-29-project-brief.md)

## Context

Binary or single-file project formats make merges painful or impossible.

## Decision

A game project is a folder of text files following the merge-safety rules: stable random IDs, one file per entity, one line per instance, no central index, deterministic output (sorted keys, fixed indentation, LF, final newline, canonical numbers), no editor noise in tracked files, a versioned format with tested migrations, validation everywhere with `fennec check`, binary assets kept as files. Each rule is confirmed in detail by an ADR during M1.

## Consequences

- Saving twice gives byte-identical files.
- Editor state lives in `.fennec/`, which is never committed.
