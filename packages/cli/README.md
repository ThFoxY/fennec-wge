# @fennec-wge/cli

The `fennec` command. `fennec check` reports problems in a game project; `fennec format`
rewrites it in canonical form; `fennec test` runs its replays and checks their state
hashes. Used by developers, pre-commit hooks and CI. `fennec build` comes later.

|                       |                                                                                                                              |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Layer                 | Authoring (see [ARCHITECTURE.md](../../ARCHITECTURE.md))                                                                     |
| Status                | `check` and `format` (M1), `test` (M7)                                                                                       |
| Internal dependencies | `@fennec-wge/format`, `@fennec-wge/compiler`, `@fennec-wge/runtime`, `@fennec-wge/plugins-core` (to check object properties) |
| Reference             | [Command line](../../docs/reference/cli.md), ADR-0040, ADR-0065                                                              |

## Usage

From the repository root, run the CLI from source:

```sh
pnpm fennec check path/to/game     # exit code 0, 1 (errors), 2 (usage or disk) or 3 (bug)
pnpm fennec format path/to/game
pnpm fennec test path/to/game      # add --update to write the hashes the replays reach now
```

After `pnpm build`, the `fennec` binary is `dist/bin.js`.

## Source files

| File                     | Role                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| `cli.ts`                 | Arguments, commands, output and exit codes                                                 |
| `read-project-folder.ts` | Reads a project into a file map: limited depth and size, no links; only image headers |
| `project-rules.ts`       | What is read in a project, how it is checked and how its events are compiled; also `@fennec-wge/cli/project-rules`, for the editor |
| `run-replays.ts`         | Compiles each scene's event sheet and runs the project's replays headless               |
| `apply-changes.ts`       | Applies `fennec format`'s changes all or nothing, through `.fennec/`                       |
| `file-system.ts`         | Path checks and disk errors turned into short messages (exit code 2)                       |
| `bin.ts`                 | The executable: runs `runCli` with the process's arguments and streams                     |
