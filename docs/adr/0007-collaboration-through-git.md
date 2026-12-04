# ADR-0007: Collaborate through standard Git, with no real-time editing

- Status: Accepted
- Date: 2026-11-29
- Deciders: @ThFoxY
- Source: decision D07 of the [project brief](https://github.com/ThFoxY/fennec-wge/blob/main/docs/archive/2026-11-29-project-brief.md)

## Context

Teams already know Git workflows. Real-time collaboration is complex to build and run.

## Decision

Team work happens through standard Git: branch, commit, pull request, review, merge, on any Git host. Fennec does not offer real-time collaboration.

## Consequences

- History is free and unlimited.
- The project format must make merges easy (ADR-0008).
- A Git panel and a merge driver come in v0.2.
