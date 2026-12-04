---
name: new-milestone
description: Start or continue a Fennec milestone (M0 to M12 and later). Checks the spec and dependencies in ROADMAP.md, creates the branch, lists the ADRs to write, plans the sessions, and ends with the acceptance test hand-off. Use when the user says "start M3", "next milestone" or "continue M5".
---

# Start a milestone

## 1. Read the spec

1. Open ROADMAP.md and find the milestone section (`### M<N> …`). Read its goal, scope, out
   of scope, ADRs, acceptance test and dependencies.
2. Check that every milestone it depends on is **Done** in the v0.1 table. If one is not,
   stop and tell the user.
3. Read the ADRs the milestone relies on and the rule files for the packages it touches
   (`.claude/rules/`).
4. If the spec is ambiguous or incomplete, ask the user before writing code. Add each open
   question to "Open questions" in ROADMAP.md.

## 2. Set up

1. Create the branch from an up-to-date `main`: `feat/m<N>-<short-topic>`.
2. In ROADMAP.md, set the milestone status to **In progress**.

## 3. Plan

Write a short plan for the user, then wait for approval:

- the ADRs to write first (use the `new-adr` skill), each with the question it answers;
- the tasks, in order, each small enough for one commit, with the test that proves it;
- what is explicitly left out (from "Out of scope").

## 4. Build

For each task: write the test, write the code, run `pnpm verify`, then propose a commit
title (Conventional Commits, lowercase). Keep each commit to one feature.

## 5. Hand off

When the scope is complete:

1. Run `pnpm verify` and report the real result.
2. Run the `code-reviewer` subagent (Claude Code) or review against its checklist, and fix
   the blocking findings.
3. Update the docs (`docs-keeper`), including ROADMAP.md status **In review**.
4. Give the user the **acceptance test** as exact steps to run, and the expected result.
5. Give the list of commit titles, in order, with the files each covers.

Only the maintainer marks a milestone **Done**, after running the acceptance test.
