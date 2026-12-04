# Product

Fennec is an open-source 2D game engine (3D later) built for game jams: fast to start,
fast to run, and safe for teams working together through Git.

It keeps the teaching value of event-based tools like Clickteam Fusion 2.5. It takes
nothing else from them: no code, no assets, no file format, no branding
([ADR-0005](docs/adr/0005-independence-from-clickteam.md)).

## Why Fennec exists

Big engines add setup time, bloat and complexity a 48-hour jam cannot afford. Event-based
engines are fast to learn but handle team work poorly. Fennec aims to be both quick to
learn and built for teams from day one.

## Users

|           | Who                                                                       | What they need                                                                                      |
| --------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Primary   | Game jam teams and solo jammers, from beginners to experienced developers | Start in minutes, preview instantly, merge teammates' work without pain, export everywhere for free |
| Secondary | Teachers and learners                                                     | A clear, documented engine whose concepts transfer to other tools                                   |

## Pillars

The main differentiator is team work through standard Git, with no merge pain.
Determinism and jam speed come right after.

### 1. Team-ready through Git

- Work happens the usual way: branch, commit, pull request, review, merge, on any Git host.
- Every project file is text, one file per entity, with stable IDs and deterministic output.
- Merge conflicts are rare. When they happen, they are easy to read and resolve.
- Full history is free and unlimited, because it is Git.
- No real-time collaboration. This is a deliberate choice
  ([ADR-0007](docs/adr/0007-collaboration-through-git.md)).

### 2. Deterministic and replayable

- The same inputs always produce the same game state.
- Any play session can be recorded and replayed exactly.
- The "happens once in five runs" bug becomes reproducible every time.

### 3. Jam-speed

- The editor runs in the browser with no install. The desktop app is a small download.
- Preview in one click, with hot reload.
- Core features are built in, not paid extensions.

### 4. Learnable and documented

- Visual events for beginners, with a readable text form for advanced users.
- Every feature is documented for humans and for AI agents.

## How Fennec compares on team work

| Engine               | Team work and history today                                                                                                                                                                                                                                                                            | Fennec's answer                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| GDevelop             | No full built-in collaboration; teams sync with Git in multiple-files mode ([forum](https://forum.gdevelop.io/t/how-can-i-use-gdevelop-with-my-development-team/31700)). Version history and project sharing are paid, with history limited by plan ([pricing](https://gdevelop.io/pricing/business)). | Git-native format, free history              |
| GameMaker            | Adding a resource to the same folder on two branches is a merge conflict by default ([YY-YAML](https://github.com/GameMakerDiscord/YY-YAML)).                                                                                                                                                          | One file per entity, merge-friendly ordering |
| Construct 3          | Proprietary; points teams to GitHub ([tutorial](https://construct.net/en/tutorials/collaborate-construct-2390/page-6)).                                                                                                                                                                                | Open source, Git-first by design             |
| Clickteam Fusion 2.5 | Binary `.mfa` project file.                                                                                                                                                                                                                                                                            | Text files only                              |

## Lessons from event-based engines

Fennec keeps the core idea of Clickteam Fusion 2.5 (conditions, actions, implicit object
picking) and fixes the limits that made it hard to scale.

| Limitation                                         | Fennec's answer                                            |
| -------------------------------------------------- | ---------------------------------------------------------- |
| Binary project file, impossible to diff or merge   | Text files, one per entity, deterministic serialization    |
| Windows-only editor                                | Web editor, runs on any OS                                 |
| Extensions are native DLLs, rewritten per exporter | Extensions are TypeScript modules that run on every target |
| Logic tied to frame rate                           | Fixed timestep, logic decoupled from rendering             |
| Object picking is powerful but opaque              | Picked instances visible in the editor and debugger        |
| Alterable values named by letter, untyped          | Named, typed variables                                     |
| Loops through "fastloop" workarounds               | Native for-each and functions                              |
| Paid exporters                                     | Every export target is free                                |
| No headless mode, no automated tests               | Headless runtime and CLI, built to be tested               |
| Closed source                                      | MIT, open to contributions                                 |

**Kept on purpose:**

- Events as condition plus action lines, read top to bottom.
- Implicit object picking: a condition filters which instances its actions affect.
- Ready-made behaviors (8-direction, platform) that work with zero configuration and can be
  rebuilt with events.

## Built in, not paid add-ons (planned)

Autotiles (v0.2), save and load, gamepad input, scene transitions, particles, a visual
debugger for picked instances, free export to every supported target.

## Success for v0.1

A solo developer builds a small platformer without writing code. They export it to the web
and to Windows, macOS and Linux. Replaying a recorded session gives the same final state
every time.

## Non-goals

- **Real-time collaboration.** Teams use Git.
- **Importing projects from other engines**, including Clickteam `.mfa` files.
- **A textual scripting language in v0.1.** Events only; scripting may grow from the
  event syntax later ([ADR-0017](docs/adr/0017-no-scripting-language-in-v0-1.md)).
- **Paid features or paid exporters.** Everything is MIT.
- **Mobile export, 3D and an AI assistant before v0.3.** See [ROADMAP.md](ROADMAP.md).
