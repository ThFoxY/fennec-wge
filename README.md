# Fennec

**The game engine for game jams. Small, fast, team-ready.**

[![CI](https://github.com/ThFoxY/fennec-wge/actions/workflows/ci.yml/badge.svg)](https://github.com/ThFoxY/fennec-wge/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Fennec is an open-source 2D game engine (3D later) that runs in the browser. It is built
for game jams: fast to start, fast to run, and safe for teams working together through Git.

- **Team-ready through Git.** A project is a folder of text files, one file per entity,
  with stable IDs and deterministic output. Branch, commit, review, merge: no merge pain.
- **Deterministic and replayable.** The same inputs always give the same game state.
  Record any play session and replay it exactly.
- **Jam-speed.** A browser editor with no install, one-click preview with hot reload,
  core features built in.
- **Learnable.** Visual events (conditions and actions) for beginners, with a readable
  text form for advanced users.

> [!WARNING]
> Fennec is in early development (milestone M0). Nothing is usable yet.
> See the [roadmap](ROADMAP.md).

## Contributing

You need [Node.js](https://nodejs.org) 24 or later (26 recommended, see `.nvmrc`) and
[pnpm](https://pnpm.io).

```sh
git clone https://github.com/ThFoxY/fennec-wge.git
cd fennec-wge
pnpm install
pnpm verify      # lint, type check, tests, build, size budget
```

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## Learn more

| Document                           | Content                                  |
| ---------------------------------- | ---------------------------------------- |
| [PRODUCT.md](PRODUCT.md)           | Vision, users, pillars, non-goals        |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Package map, data flow, boundaries       |
| [ROADMAP.md](ROADMAP.md)           | Releases, milestones, acceptance tests   |
| [DESIGN.md](DESIGN.md)             | Editor UX principles and visual identity |
| [docs/adr/](docs/adr/README.md)    | Architecture decision records            |
| [AGENTS.md](AGENTS.md)             | Instructions for AI coding agents        |
| [SECURITY.md](SECURITY.md)         | How to report a vulnerability            |

## License

[MIT](LICENSE) © The Fennec contributors
