# ADR-0088: Give each scene a style that never changes, and treat types of games as starting kits

- Status: Accepted
- Date: 2026-12-28
- Deciders: @ThFoxY (maintainer)

## Context

Fennec is 2D first and ready for 3D ([ADR-0019](0019-2d-first-3d-ready.md)). A game may mix a 2D
title with a 3D level. Objects, tools and the renderer depend on the style; a "platformer" or a
"roguelike" only differs by its content.

## Decision

- **`style` in `scene.json`**, `"2d"` for now. The user picks it when creating a scene, and it never
  changes: another style is another scene.
- **An object type declares the styles it works in.** The editor offers only the types of the
  style of the scene, and `fennec check` refuses an instance in the wrong one.
- **Styles to come** (isometric, 2.5D, retro 3D, 3D, virtual reality) are shown as "Coming soon".
  Each will have its own ADR. The effect of a flat ground seen in perspective is not a style.
- **The type of game is a kit**: folders, objects and events added once, when the project is
  created. `gameType` in `fennec.json` remembers it, to sort what the editor offers first. It
  limits nothing and can change.
- **Kits are projects** in the project format, kept in the repository and checked by
  `fennec check` like any other.

Rejected alternatives:

- One style for the whole project: a 2D menu before a 3D level would be impossible.
- Changing the style of a scene: its objects would have no meaning in the new one.
- Types that lock tools: a roguelike with platforms is a normal jam idea.

## Consequences

- The docs must list what each style and each kit contains, when they exist.
- Plugins declare their styles: the plugin API of
  [ADR-0050](0050-object-type-plugin-api.md) gains a field.
