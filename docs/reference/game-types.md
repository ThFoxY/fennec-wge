# Styles and types of games

A new project asks for two things: the **style** of its first scene, and the **type** of game
([ADR-0088](../adr/0088-scene-styles.md)).

## Styles

The style says how a scene looks. Each scene has its own, chosen when it is created, and it never
changes: for another style, create another scene. It is the `style` key of
[`scene.json`](project-format.md#files).

| Style           | What it is                                | State       |
| --------------- | ----------------------------------------- | ----------- |
| 2D              | Flat worlds seen from the side or above   | Available   |
| Isometric       | A tilted view of a world made of tiles    | Coming soon |
| 2.5D            | Flat characters in a world with depth     | Coming soon |
| Retro 3D        | Low-detail 3D, like early consoles        | Coming soon |
| 3D              | Full 3D worlds, lights and cameras        | Coming soon |
| Virtual reality | Played with a headset                     | Coming soon |

Every [object type](project-format.md#object-types) and [behavior](project-format.md#behaviors) of
today works in 2D scenes. The objects of the other styles will be listed here with them.

## Types of games

A type is a starting kit: folders, objects and events copied once into the first scene. It locks
nothing: every object and behavior can be added later, whatever the type. `gameType` in
`fennec.json` remembers it.

| Type       | Player                                                   | Folders                                        |
| ---------- | -------------------------------------------------------- | ---------------------------------------------- |
| Empty      | None: one empty scene                                    | None                                           |
| Platformer | Runs and jumps, with the behavior `fennec.platform`      | Characters, HUD, Items, Platforms, Scenery     |
| Top-down   | Walks in 8 directions, with `fennec.eight-direction`     | Characters, HUD, Items, Walls                  |

Both kits have gems to collect, a score that stays on the screen, and a camera that follows the
player. Their level is at least as large as the resolution chosen.

These types are shown as "Coming soon". The first three wait for objects created by events, such as
bullets, and for scene changes: shoot'em up, brick breaker, puzzle, point and click, role-playing,
metroidvania, roguelike, tower defense, endless runner, fighting, visual novel, racing, strategy.

## Add a type

A kit is a Fennec project in
[`apps/editor/kits/`](https://github.com/ThFoxY/fennec-wge/tree/main/apps/editor/kits), in a folder
named after its type. Open it with the editor to change it. Then list the type in
`apps/editor/src/kits.ts`. The tests check that each kit has no problems, starts a project and can
be played.
