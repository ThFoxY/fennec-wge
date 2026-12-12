# @fennec-wge/cli

The `fennec` command. `fennec check` reports problems in a game project; `fennec format`
rewrites it in canonical form. Used by developers, pre-commit hooks and CI. `fennec build`
and `fennec test` come in later milestones.

|                       |                                                                                                                              |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Layer                 | Authoring (see [ARCHITECTURE.md](../../ARCHITECTURE.md))                                                                     |
| Status                | `check` and `format` (M1)                                                                                                    |
| Internal dependencies | `@fennec-wge/format`, `@fennec-wge/compiler`, `@fennec-wge/runtime`, `@fennec-wge/plugins-core` (to check object properties) |
| Reference             | [Command line](../../docs/reference/cli.md), ADR-0040                                                                        |

## Usage

From the repository root, run the CLI from source:

```sh
pnpm fennec check path/to/game     # exit code 0, 1 (errors), 2 (usage or disk) or 3 (bug)
pnpm fennec format path/to/game
```

After `pnpm build`, the `fennec` binary is `dist/bin.js`.

## Source files

| File                     | Role                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| `cli.ts`                 | Arguments, commands, output and exit codes                                                 |
| `read-project-folder.ts` | Reads a project into a file map: limited depth and size, no links; images listed, not read |
| `apply-changes.ts`       | Applies `fennec format`'s changes all or nothing, through `.fennec/`                       |
| `file-system.ts`         | Path checks and disk errors turned into short messages (exit code 2)                       |
| `bin.ts`                 | The executable: runs `runCli` with the process's arguments and streams                     |
