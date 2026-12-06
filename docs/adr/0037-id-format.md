# ADR-0037: Use random 12-character base-36 IDs

- Status: Accepted
- Date: 2026-12-05
- Deciders: @ThFoxY

## Context

Every entity (object, scene, layer, instance) needs a stable ID that never changes and is
unique without coordination between branches ([ADR-0008](0008-merge-friendly-text-format.md)).
IDs appear on every line of `instances.jsonl` and in every reference, so length matters.
Instances are sorted by ID: random IDs spread new lines across the file, where
time-ordered IDs would make every branch append at the same place and conflict.

## Decision

An ID is 12 characters from `0-9a-z`, drawn uniformly at random from
`crypto.getRandomValues` (about 62 bits). Example: `k3f9x0q2m7ab`. IDs are opaque: code
never reads meaning from them. `fennec check` reports a duplicated ID.

Rejected: UUID v4 (36 characters, long lines); UUID v7 or other time-ordered IDs (leak
creation time and make concurrent additions collide at the end of the file); prefixed IDs
such as `obj_…` (give IDs a meaning); upper-case letters (unsafe on case-insensitive file
systems if an ID ever ends up in a path).

## Consequences

- The chance of a collision inside one project is negligible (about one in a billion with
  100,000 IDs), and a collision is detected, not silent.
- ID generation takes an injectable random source, so tests are deterministic.
