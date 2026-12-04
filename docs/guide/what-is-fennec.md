# What is Fennec?

Fennec is an open-source 2D game engine built for game jams: fast to start, fast to run,
and safe for teams working together through Git. 3D is planned for later.

It keeps the teaching value of event-based tools: you describe the game with **events**,
each made of **conditions** and **actions**, read from top to bottom. A condition filters
which object instances its actions affect. This is called **implicit picking**.

## Who it is for

- **Game jam teams and solo jammers**, from beginners to experienced developers.
- **Teachers and learners** who want a clear, documented engine.

## What makes it different

| Pillar                       | What it means for you                                                                                                                     |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Team-ready through Git       | Your project is a folder of text files. Two people editing two objects touch two different files, so Git merges their work automatically. |
| Deterministic and replayable | The same inputs always give the same game state. Any play session can be recorded and replayed exactly.                                   |
| Jam-speed                    | The editor runs in the browser. Preview in one click, with hot reload.                                                                    |
| Learnable and documented     | Visual events for beginners, a readable text syntax for advanced users.                                                                   |

## Status

Fennec is in early development. The first release, **v0.1 "First solo jam"**, will let a
solo developer build a small platformer without writing code and export it to the web,
Windows, macOS and Linux.

See the [roadmap](https://github.com/ThFoxY/fennec-wge/blob/main/ROADMAP.md) for details.
