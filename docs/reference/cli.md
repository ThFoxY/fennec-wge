# Command line

The `fennec` command checks, formats and tests a game project. Inside the Fennec repository,
run it with `pnpm fennec <command>`.

```
fennec check [folder]    report problems; changes nothing
fennec format [folder]   rewrite the project in canonical form
fennec test [folder]     run the project's replays and check their state hashes
fennec test --update     write the hashes the replays reach now
fennec --help            show help
fennec --version         show the version
```

The folder defaults to the current folder. See
[ADR-0040](../adr/0040-cli-check-and-format.md).

::: tip In the Fennec repository
`pnpm fennec` runs from the repository root, so a relative folder is relative to the root:
`pnpm fennec check packages/test-utils/fixtures/projects/sample`.
:::

## `fennec check`

Reads `fennec.json`, `.gitignore`, `.gitattributes`, every file in `objects/` and
`scenes/`, and the image settings files in `assets/`, then reports each problem on one
line. Of each image, it reads only the first 64 KiB, for its size, which collisions need;
images are matched with their settings files up to 16 folder levels under `assets/`. The
properties of built-in objects and behaviors, such as the frames of an Active or the
gravity of a platform, are checked too, and their errors point to the line in the object's
file. Names are case-sensitive on every OS:
a folder named `Objects/` is reported and ignored. Symbolic links and junctions are
reported, never followed. Folders deeper than the format allows (such as
`scenes/level-1/backup/`) are reported and skipped, and files the format does not use
are listed but never read.

To stay safe on any folder, it stops with exit code 2 past 100,000 files and folders, a
project file larger than 32 MiB, or 256 MiB of project files in all. An `instances.jsonl`
with more than 1,000,000 instances is a `json-syntax` error. It prints at most 100
problems per file and 1,000 in all, then one line per file saying how many more there
are, with the code of the most serious one. Control characters in file names and messages
are printed escaped, as `\u001b` for example, and a backslash is doubled.

```
objects/coin.object.json:7:3  error  json-syntax  Expected a key in double quotes, found character "}"
1 error, 0 warnings.
```

The format is `path:line:column  severity  code  message`. Paths are relative to the
project and use `/`. Line and column are left out when they do not apply.

Run it in CI and in a pre-commit hook. It never changes a file.

## `fennec format`

Loads the project and saves it in canonical form. It:

- rewrites files that are not in canonical form;
- renames files and scene folders whose entity was renamed, and removes the old ones;
- creates a missing `instances.jsonl`;
- writes a default settings file, a plain image with the project's filtering, for each
  image that has none;
- upgrades a project that uses an older format version;
- adds or updates the Fennec block in `.gitignore` and `.gitattributes`, keeping your lines.

It prints each file it writes or removes. If the project has a problem it cannot fix, it
prints the problems and changes nothing. Of the assets, it writes only image settings
files; it never changes images, other assets or unknown files, and never writes through a
symbolic link.

Changes are all or nothing. New files are first written into `.fennec/format-XXXX/`, the
files they replace or remove are moved there too, then the new files are moved into place.
If the disk refuses a step, the steps already done are undone, the message ends with
"Nothing was changed", and the exit code is 2. If even undoing fails, the message says so,
and the previous files stay in `.fennec/format-XXXX/old/`, under their project paths. If
only deleting `.fennec/format-XXXX/` fails at the end, every change was made: it prints a
warning and exits with code 0.

## `fennec test`

Checks the project like `fennec check`, then runs each replay of
[`replays/`](project-format.md#replays-name-replay-json) without a screen, with the built-in
objects and behaviors, and compares the state hashes it reaches with the replay's
([ADR-0065](../adr/0065-golden-replay-workflow.md)). It prints one line per replay:

```
ok       replays/collect-gem.replay.json
FAIL     replays/jump-wall.replay.json: the state differs after 120 ticks (2 s)
2 replays: 1 passed, 1 not.
```

A replay fails when its game no longer reaches its hashes: the line names the first
checkpoint that differs, a second of play, or says that only the last tick differs. A
replay without hashes yet (`"hash": null`) and a game that stops with an error fail too.
A project with errors runs no replay; a project without replays passes.

When a change of gameplay is on purpose, run `fennec test --update` (or `-u`): it writes the
hashes each replay reaches now, and changes nothing else. Say why in the pull request. A new
name for a variable or an animation needs it too: the hashes cover their names.

To record a replay, play the [render demo](renderer.md#the-render-demo) with its record
button, then put the downloaded file in `replays/`. The editor will record them later.

## Exit codes

| Code | Meaning                                                                    |
| ---- | -------------------------------------------------------------------------- |
| 0    | No errors (warnings may have been printed)                                 |
| 1    | The project has at least one error, or a replay failed                     |
| 2    | Usage error, or the folder cannot be read or written, or is not a project  |
| 3    | Internal error: a bug in Fennec. Please report it with the printed details |

## Problem codes

Codes are stable: new ones may be added, but a code never changes its meaning. "Fixable"
problems are fixed by `fennec format`.

| Code                  | Severity | Fixable | Meaning                                                                                                           |
| --------------------- | -------- | ------- | ----------------------------------------------------------------------------------------------------------------- |
| `unreadable-file`     | error    | no      | A file is not valid UTF-8 text, or is a symbolic link, or an image whose size Fennec cannot read                  |
| `json-syntax`         | error    | no      | A file is not valid JSON or JSON Lines                                                                            |
| `duplicate-key`       | error    | no      | The same key appears twice in one object, often after a Git merge                                                 |
| `missing-file`        | error    | no      | A required file is missing, such as `fennec.json`, a scene's `scene.json`, or the image of an image settings file |
| `unsupported-version` | error    | no      | The format version is invalid or newer than this Fennec                                                           |
| `invalid-value`       | error    | no      | A value does not match the format: wrong type, missing or unknown key; or an event argument has the wrong type    |
| `duplicate-id`        | error    | no      | Two entities, or two events of one sheet, share the same ID                                                       |
| `duplicate-name`      | error    | no      | Two objects, folders, scenes, layers or event sheets of one scene have names that clash                           |
| `broken-reference`    | error    | no      | An ID refers to an object, scene or layer that does not exist, or an object uses an image that does not exist     |
| `event-syntax`        | error    | no      | A line of an event sheet does not follow the [event syntax](events.md)                                            |
| `event-reference`     | error    | no      | An event sheet uses an object, condition or action that does not exist, or a built-in name an object also has     |
| `unknown-icon`        | warning  | no      | A section of events has an icon that the editor does not have                                                     |
| `file-name-mismatch`  | error    | yes     | A file's name does not match its entity's name                                                                    |
| `not-canonical`       | error    | yes     | A valid file is not in canonical form, for example after a hand edit, or an image has no settings file            |
| `outdated-version`    | warning  | yes     | The project uses an older format version                                                                          |
| `no-scene`            | warning  | no      | The project has no scene, so the game cannot be played                                                            |
| `generated-file`      | warning  | yes     | The Fennec block in `.gitignore` or `.gitattributes` is missing or old                                            |
| `unknown-file`        | warning  | no      | A file is not part of the format, or a name differs only by case                                                  |
