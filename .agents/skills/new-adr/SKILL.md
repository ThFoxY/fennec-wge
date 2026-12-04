---
name: new-adr
description: Write a new architecture decision record (ADR) for Fennec in docs/adr/. Use when a design choice is made or must be made, when a milestone spec lists an ADR to write, or when an existing decision must be superseded.
---

# Write an ADR

1. **Number.** List `docs/adr/` and take the next free number, four digits (`0035`).
2. **Slug.** Short kebab-case summary of the decision: `0035-replay-file-format.md`.
3. **Copy** `docs/adr/template.md` to the new file and fill it in:
   - **Title:** the decision as an imperative sentence ("Store replays as JSON Lines").
   - **Status:** `Proposed`. Only the maintainer changes it to `Accepted`.
   - **Date:** today, `YYYY-MM-DD`.
   - **Deciders:** `@ThFoxY` (maintainer), plus the contributor proposing it, if any.
   - **Context:** the problem, forces and constraints, with links to issues, milestones,
     other ADRs. Facts, not opinions.
   - **Decision:** what we will do, plainly. Name the main alternatives and why they were
     rejected.
   - **Consequences:** what becomes easier or harder, and the follow-up work.
4. **Supersede, never rewrite.** If it replaces an accepted ADR, add
   `- Supersedes: ADR-NNNN` to the new one, and change only the status line of the old one
   to `Superseded by [ADR-0035](0035-….md)`.
5. **Index.** Add a row to the table in `docs/adr/README.md`.
6. **Links.** Link the ADR from the docs it affects (ARCHITECTURE.md, a rule file, the
   milestone in ROADMAP.md).
7. Run `pnpm docs:build` to check links.

Keep it short: one decision per ADR, one page at most. Plain English, short sentences.

Commit title: `docs(adr): add <decision in a few words>`.
